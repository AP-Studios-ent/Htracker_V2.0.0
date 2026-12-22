import {
  collection,
  getDocFromCache,
  getDocsFromServer,
  query,
  waitForPendingWrites,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from './firebase';
import type { TariffaTrasferta } from '../types/htracker';

/** Where a change ended up when the save call returned. */
export type SaveOutcome = 'cloud' | 'locale';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** While online, how long a save waits for the server before counting as "saved on the device". */
const CLOUD_ACK_WAIT_MS = 2500;

/**
 * Firestore write promises settle only when the server answers, so offline they never would.
 * This one also returns once the change is safely in the on-device database.
 * `probe` is any document: a cache read queued after the write completes only after it is stored.
 */
export async function settleWrite(
  write: Promise<void>,
  probe: DocumentReference,
  onLateRejection: (err: unknown) => void
): Promise<SaveOutcome> {
  let returned = false;
  const cloud = write.then(
    (): SaveOutcome => 'cloud',
    (err): SaveOutcome => {
      if (!returned) throw err;
      onLateRejection(err);
      return 'locale';
    }
  );
  const local = getDocFromCache(probe)
    .catch(() => undefined) // not cached: the read still went through the queue
    .then(() => (navigator.onLine ? delay(CLOUD_ACK_WAIT_MS) : undefined))
    .then((): SaveOutcome => 'locale');
  try {
    return await Promise.race([cloud, local]);
  } finally {
    returned = true;
  }
}

/** True if some change made on this device has not reached the server yet. */
export async function hasUnsyncedWrites(): Promise<boolean> {
  return Promise.race([
    waitForPendingWrites(db).then(
      () => false,
      () => true
    ),
    delay(1000).then(() => true),
  ]);
}

/** Asks the browser not to evict this app's data when the device runs low on space. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the data itself is still in the Firestore cache.
  }
}

// ─── Has this collection ever been downloaded on this device? ───
// An empty cache looks the same as "no data": without this, opening offline before the
// first download would show an empty diary as if it were the real one.

type CachedCollection = 'giorni' | 'pagamenti';
const cachedKey = (uid: string, name: CachedCollection) => `htracker_cached_${uid}_${name}`;

export function isSnapshotUsable(
  uid: string,
  name: CachedCollection,
  snap: { size: number; metadata: { fromCache: boolean } }
): boolean {
  if (snap.metadata.fromCache) {
    const knownSize = readJson<number | null>(cachedKey(uid, name), null);
    if (knownSize === null || (snap.size === 0 && knownSize > 0)) return false;
  }
  writeJson(cachedKey(uid, name), snap.size);
  return true;
}

// ─── Days waiting for the server ───
// If the same day was also entered on another device, the server refuses the one created
// offline and Firestore drops it. This copy lets the app notice and ask which one to keep.

export interface DayFields {
  data: string;
  anno: number;
  mese: number;
  giorno: number;
  ore_totali: number;
  is_sabato: boolean;
  note: string;
  is_trasferta: boolean;
  tariffa_trasferta: TariffaTrasferta;
  is_ferie: boolean;
}

export interface PendingDay {
  token: string;
  fields: DayFields;
  /** Date the entry was moved from, if any. */
  movedFrom?: string;
}

type Journal = Record<string, PendingDay>;
const journalKey = (uid: string) => `htracker_pending_days_${uid}`;

export function readPendingDays(uid: string): PendingDay[] {
  return Object.values(readJson<Journal>(journalKey(uid), {}));
}

export function addPendingDays(uid: string, days: PendingDay[]) {
  const journal = readJson<Journal>(journalKey(uid), {});
  for (const d of days) {
    // Moving a day that is itself still waiting: only the new date matters.
    if (d.movedFrom) delete journal[d.movedFrom];
    journal[d.fields.data] = d;
  }
  writeJson(journalKey(uid), journal);
}

/** Removes entries, unless the same day was saved again in the meantime (different token). */
export function removePendingDays(uid: string, days: PendingDay[]) {
  const journal = readJson<Journal>(journalKey(uid), {});
  for (const d of days) {
    if (journal[d.fields.data]?.token === d.token) delete journal[d.fields.data];
  }
  writeJson(journalKey(uid), journal);
}

export function forgetPendingDay(uid: string, dateIso: string) {
  const journal = readJson<Journal>(journalKey(uid), {});
  if (!journal[dateIso]) return;
  delete journal[dateIso];
  writeJson(journalKey(uid), journal);
}

export interface DayConflict {
  pending: PendingDay;
  /** The version on the server, or null if the day is not there. */
  cloud: DayFields | null;
}

/** Compares days saved on this device with the server. Throws if the server can't be reached. */
export async function findDayConflicts(uid: string, days: PendingDay[]): Promise<DayConflict[]> {
  const results = await Promise.all(
    days.map(async (pending) => {
      const snap = await getDocsFromServer(
        query(
          collection(db, 'users', uid, 'giorni'),
          where('userId', '==', uid),
          where('data', '==', pending.fields.data)
        )
      );
      return { pending, cloud: snap.empty ? null : (snap.docs[0].data() as DayFields) };
    })
  );
  const isSame = ({ pending, cloud }: DayConflict) => cloud !== null && sameDay(pending.fields, cloud);
  removePendingDays(uid, results.filter(isSame).map((r) => r.pending));
  return results.filter((r) => !isSame(r));
}

function sameDay(a: DayFields, b: DayFields): boolean {
  return (
    a.ore_totali === Number(b.ore_totali) &&
    a.note === String(b.note ?? '') &&
    a.is_trasferta === Boolean(b.is_trasferta) &&
    a.tariffa_trasferta === String(b.tariffa_trasferta ?? '') &&
    a.is_ferie === Boolean(b.is_ferie)
  );
}
