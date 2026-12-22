import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  describeReadError,
  googleProvider,
  handleFirestoreError,
  logFirestoreError,
  OperationType,
  rememberSignedIn,
  wasSignedIn,
} from './firebase';
import {
  addPendingDays,
  findDayConflicts,
  forgetPendingDay,
  isSnapshotUsable,
  readPendingDays,
  removePendingDays,
  requestPersistentStorage,
  settleWrite,
  type DayConflict,
  type DayFields,
  type PendingDay,
  type SaveOutcome,
} from './offlineStore';
import { useSyncStatus } from '../hooks/useSyncStatus';
import type {
  Giorno,
  GiornoInput,
  Pagamento,
  PagamentoInput,
  RatePeriod,
  TariffaTrasferta,
  UserSettings,
} from '../types/htracker';
import { RATE_KEYS } from '../types/htracker';
import { DEFAULT_OBIETTIVI, DEFAULT_SETTINGS } from '../utils/calculations';

/** How a rate change applies: to every date, or only from a given day on. */
export type RateChangeScope = { mode: 'retroattivo' } | { mode: 'dal'; dal: string };

/** How long a load may stay silent before the user is told and offered a retry. */
const LOAD_TIMEOUT_MS = 15000;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseStorico(raw: unknown): RatePeriod[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && typeof p === 'object' && ISO_RE.test(String((p as RatePeriod).dal)))
    .map((p) => {
      const out = { dal: String((p as RatePeriod).dal) } as RatePeriod;
      for (const k of RATE_KEYS) out[k] = Number((p as RatePeriod)[k]) || 0;
      return out;
    })
    .sort((a, b) => a.dal.localeCompare(b.dal));
}

function parseObiettiviAnni(raw: unknown): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [year, list] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d{4}$/.test(year) && Array.isArray(list) && list.length === 12) {
      out[year] = list.map((v) => Number(v) || 0);
    }
  }
  return out;
}

function clampNumber(val: number, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeTariffa(raw: string, isTrasferta: boolean): TariffaTrasferta {
  if (!isTrasferta) return '';
  if (raw === 'europa' || raw === 'extra_ue' || raw === 'italia') return raw;
  return 'italia';
}

function sanitizeGiornoFields(input: GiornoInput, defaultOrdHours: number): DayFields {
  const iso = input.data.slice(0, 10);
  const [yStr, mStr, dStr] = iso.split('-');
  const anno = parseInt(yStr, 10);
  const mese = parseInt(mStr, 10);
  const giorno = parseInt(dStr, 10);
  const dt = new Date(`${iso}T12:00:00`);
  const isSabato = dt.getDay() === 6;
  const isFerie = Boolean(input.is_ferie);
  const isTrasferta = isFerie ? false : Boolean(input.is_trasferta);
  const oreTotali = clampNumber(
    isFerie ? (input.ore_totali > 0 ? input.ore_totali : defaultOrdHours) : input.ore_totali,
    0,
    24,
    0
  );
  const note = String(input.note || '').trim().slice(0, 500);
  const tariffaTrasferta = sanitizeTariffa(input.tariffa_trasferta, isTrasferta);

  return {
    data: iso,
    anno,
    mese,
    giorno,
    ore_totali: oreTotali,
    is_sabato: isSabato,
    note,
    is_trasferta: isTrasferta,
    tariffa_trasferta: tariffaTrasferta,
    is_ferie: isFerie,
  };
}

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

/** The fields that may change on a day already registered (the rest is its identity). */
function editableDayFields(f: DayFields) {
  return {
    ore_totali: f.ore_totali,
    is_sabato: f.is_sabato,
    note: f.note,
    is_trasferta: f.is_trasferta,
    tariffa_trasferta: f.tariffa_trasferta,
    is_ferie: f.is_ferie,
    updatedAt: serverTimestamp(),
  };
}

function newDayDocument(uid: string, f: DayFields) {
  return { userId: uid, ...f, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
}

function pendingDay(fields: DayFields, movedFrom?: string): PendingDay {
  return { token: generateSafeId('day'), fields, ...(movedFrom ? { movedFrom } : {}) };
}

export function useHTrackerData() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  /** True until the first complete load, from the server or this device; a later failed read leaves it false. */
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [obiettivi, setObiettivi] = useState<number[]>(DEFAULT_OBIETTIVI);
  const [obiettiviAnni, setObiettiviAnni] = useState<Record<string, number[]>>({});
  const [giorni, setGiorni] = useState<Giorno[]>([]);
  const [pagamenti, setPagamenti] = useState<Pagamento[]>([]);

  const giorniMapRef = useRef<Map<string, Giorno>>(new Map());
  const pagamentiRef = useRef<Pagamento[]>([]);

  useEffect(() => {
    const map = new Map<string, Giorno>();
    giorni.forEach((g) => map.set(g.data, g));
    giorniMapRef.current = map;
  }, [giorni]);

  useEffect(() => {
    pagamentiRef.current = pagamenti;
  }, [pagamenti]);

  // Sync state: what is still only on this device, and what the server refused
  const [dayConflicts, setDayConflicts] = useState<DayConflict[]>([]);
  const [lateRejections, setLateRejections] = useState(0);
  const [storageProtected, setStorageProtected] = useState<boolean | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());

  const checkPendingDays = useCallback(async (uid: string) => {
    const settled = readPendingDays(uid).filter((d) => !inFlightRef.current.has(d.token));
    if (settled.length === 0) return;
    try {
      const conflicts = await findDayConflicts(uid, settled);
      if (auth.currentUser?.uid === uid) setDayConflicts(conflicts);
    } catch {
      // Server not reachable: the days stay listed and are checked at the next sync.
    }
  }, []);

  const { hasPending, refresh: refreshSync } = useSyncStatus(user?.uid ?? null, checkPendingDays);

  /** Every write goes through here: returns as soon as the change is safe on the device. */
  const save = useCallback(
    async (uid: string, write: Promise<void>, days: PendingDay[] = []): Promise<SaveOutcome> => {
      addPendingDays(uid, days);
      days.forEach((d) => inFlightRef.current.add(d.token));
      const tracked = write
        .then(() => removePendingDays(uid, days))
        .finally(() => days.forEach((d) => inFlightRef.current.delete(d.token)));
      refreshSync();
      try {
        return await settleWrite(tracked, doc(db, 'users', uid), (err) => {
          console.error('Modifica rifiutata dal server dopo il salvataggio locale', err);
          if (days.length > 0) void checkPendingDays(uid);
          else setLateRejections((n) => n + 1);
        });
      } catch (err) {
        removePendingDays(uid, days);
        throw err;
      }
    },
    [refreshSync, checkPendingDays]
  );

  useEffect(() => {
    if (!user) return;
    void requestPersistentStorage().then(setStorageProtected);
  }, [user]);

  // 1. Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      setAuthError(null);
      setLoadError(null);
      setDataLoading(Boolean(u));

      if (u) {
        rememberSignedIn(true);
      } else {
        if (wasSignedIn()) {
          // Signed out, here or in another tab: the login screen needs Google's frame (firebase.ts)
          rememberSignedIn(false);
          window.location.reload();
        }
        setDayConflicts([]);
        setGiorni([]);
        setPagamenti([]);
        setSettings(DEFAULT_SETTINGS);
        setObiettivi(DEFAULT_OBIETTIVI);
        setObiettiviAnni({});
      }
    });
    return () => unsub();
  }, []);

  // 2. Load the user's data and keep it live. Retrying re-runs this effect from scratch.
  useEffect(() => {
    if (!user) return;

    const uid = user.uid;
    const userPath = `users/${uid}`;
    let cancelled = false;
    let failed = false;
    let unsubscribe = () => {};
    const synced = { profile: false, giorni: false, pagamenti: false };

    // Errors go to state instead of being thrown: no ErrorBoundary can catch a throw from here.
    const fail = (err: unknown, op: OperationType, path: string) => {
      if (cancelled) return;
      failed = true;
      clearTimeout(timer);
      logFirestoreError(err, op, path);
      setLoadError(describeReadError(err));
    };

    // Offline, Firestore may neither answer nor fail. The listeners stay attached, so a late
    // answer still completes the load and clears the message.
    const timer = setTimeout(() => {
      if (!cancelled) setLoadError(describeReadError({ code: 'unavailable' }));
    }, LOAD_TIMEOUT_MS);

    const markSynced = (key: keyof typeof synced) => {
      if (synced[key]) return;
      synced[key] = true;
      if (!failed && synced.profile && synced.giorni && synced.pagamenti) {
        clearTimeout(timer);
        setLoadError(null);
        setDataLoading(false);
      }
    };

    // Ensure the parent user document exists before attaching the listeners
    const ensureProfile = async () => {
      const userRef = doc(db, 'users', uid);
      // Cache first: a known user gets in at once, with or without network
      const cached = await getDocFromCache(userRef).catch(() => null);
      const snap = cached?.exists() ? cached : await getDoc(userRef);
      if (cancelled || snap.exists()) return;
      const displayName = (user.displayName || '').trim();
      const nameParts = displayName.split(/\s+/);
      const firstName = (nameParts[0] || 'Utente').slice(0, 80);
      const lastName = nameParts.slice(1).join(' ').slice(0, 80);

      await setDoc(userRef, {
        userId: uid,
        nome_utente: firstName,
        full_nome: firstName,
        cognome_utente: lastName,
        email_report: (user.email || '').slice(0, 160),
        ore_ordinarie: DEFAULT_SETTINGS.ore_ordinarie,
        ore_ordinarie_sabato: DEFAULT_SETTINGS.ore_ordinarie_sabato,
        tariffa_straordinario: DEFAULT_SETTINGS.tariffa_straordinario,
        trasferta_italia: DEFAULT_SETTINGS.trasferta_italia,
        trasferta_europa: DEFAULT_SETTINGS.trasferta_europa,
        trasferta_extra_ue: DEFAULT_SETTINGS.trasferta_extra_ue,
        obiettivi: [...DEFAULT_OBIETTIVI],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    };

    // The cache counts only if this device has already downloaded the data: otherwise it is simply
    // empty, and showing it would look like every record was lost. Metadata changes are included
    // because the server confirming a change or an empty list changes nothing but the metadata.
    const withMetadata = { includeMetadataChanges: true };

    const attachListeners = () => {
      let lastProfile = '';
      const unsubProfile = onSnapshot(
        doc(db, 'users', uid),
        withMetadata,
        (snap) => {
          refreshSync();
          if (!synced.profile && snap.metadata.fromCache && !snap.exists()) return;
          // Skip metadata-only events, which would reset a settings form being edited
          const serialized = JSON.stringify(snap.data() ?? null);
          if (serialized === lastProfile) return;
          lastProfile = serialized;
          if (snap.exists()) {
            const d = snap.data();
            setSettings({
              nome_utente: String(d.nome_utente ?? DEFAULT_SETTINGS.nome_utente),
              full_nome: String(d.full_nome ?? ''),
              cognome_utente: String(d.cognome_utente ?? ''),
              email_report: String(d.email_report ?? user.email ?? ''),
              ore_ordinarie: Number(d.ore_ordinarie ?? DEFAULT_SETTINGS.ore_ordinarie),
              ore_ordinarie_sabato: Number(
                d.ore_ordinarie_sabato ?? DEFAULT_SETTINGS.ore_ordinarie_sabato
              ),
              tariffa_straordinario: Number(
                d.tariffa_straordinario ?? DEFAULT_SETTINGS.tariffa_straordinario
              ),
              trasferta_italia: Number(d.trasferta_italia ?? DEFAULT_SETTINGS.trasferta_italia),
              trasferta_europa: Number(d.trasferta_europa ?? DEFAULT_SETTINGS.trasferta_europa),
              trasferta_extra_ue: Number(
                d.trasferta_extra_ue ?? DEFAULT_SETTINGS.trasferta_extra_ue
              ),
              tariffe_storico: parseStorico(d.tariffe_storico),
            });
            if (Array.isArray(d.obiettivi) && d.obiettivi.length === 12) {
              setObiettivi(d.obiettivi.map((v: unknown) => Number(v) || 0));
            }
            setObiettiviAnni(parseObiettiviAnni(d.obiettivi_anni));
          }
          markSynced('profile');
        },
        (err) => fail(err, OperationType.GET, userPath)
      );

      const giorniPath = `users/${uid}/giorni`;
      const giorniQ = query(collection(db, 'users', uid, 'giorni'), where('userId', '==', uid));
      const unsubGiorni = onSnapshot(
        giorniQ,
        withMetadata,
        (snap) => {
          refreshSync();
          if (!isSnapshotUsable(uid, 'giorni', snap)) return;
          if (synced.giorni && snap.docChanges().length === 0) return;
          const items: Giorno[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              data: String(d.data || docSnap.id),
              anno: Number(d.anno),
              mese: Number(d.mese),
              giorno: Number(d.giorno),
              ore_totali: Number(d.ore_totali) || 0,
              is_sabato: Boolean(d.is_sabato),
              note: String(d.note || ''),
              is_trasferta: Boolean(d.is_trasferta),
              tariffa_trasferta: (d.tariffa_trasferta || '') as TariffaTrasferta,
              is_ferie: Boolean(d.is_ferie),
            };
          });
          setGiorni(items);
          markSynced('giorni');
        },
        (err) => fail(err, OperationType.LIST, giorniPath)
      );

      const pagamentiPath = `users/${uid}/pagamenti`;
      const pagamentiQ = query(collection(db, 'users', uid, 'pagamenti'), where('userId', '==', uid));
      const unsubPagamenti = onSnapshot(
        pagamentiQ,
        withMetadata,
        (snap) => {
          refreshSync();
          if (!isSnapshotUsable(uid, 'pagamenti', snap)) return;
          if (synced.pagamenti && snap.docChanges().length === 0) return;
          const items: Pagamento[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              data: String(d.data || ''),
              importo: Number(d.importo) || 0,
              note: String(d.note || ''),
            };
          });
          setPagamenti(items);
          markSynced('pagamenti');
        },
        (err) => fail(err, OperationType.LIST, pagamentiPath)
      );

      unsubscribe = () => {
        unsubProfile();
        unsubGiorni();
        unsubPagamenti();
      };
    };

    ensureProfile().then(
      () => {
        if (!cancelled) attachListeners();
      },
      (err) => fail(err, OperationType.GET, userPath)
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [user, loadAttempt, refreshSync]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setLoadAttempt((n) => n + 1);
  }, []);

  // Retry on its own as soon as the network is back
  useEffect(() => {
    if (!loadError) return;
    window.addEventListener('online', retryLoad);
    return () => window.removeEventListener('online', retryLoad);
  }, [loadError, retryLoad]);

  // 3. Auth Actions
  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') return;
      if (code === 'auth/popup-blocked') {
        setAuthError('Il browser ha bloccato il popup di accesso Google. Consenti i popup e riprova.');
      } else {
        setAuthError('Impossibile completare l’accesso con Google. Riprova tra poco.');
      }
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  // 4. CRUD Mutations
  const upsertGiorno = useCallback(
    async (input: GiornoInput, previousDateIso?: string) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const fields = sanitizeGiornoFields(input, settings.ore_ordinarie);
      const targetPath = `users/${uid}/giorni/${fields.data}`;
      const targetRef = doc(db, 'users', uid, 'giorni', fields.data);
      const existsAtTarget = giorniMapRef.current.has(fields.data);

      try {
        if (previousDateIso && previousDateIso !== fields.data) {
          // Date changed: atomically move record via writeBatch
          const batch = writeBatch(db);
          batch.delete(doc(db, 'users', uid, 'giorni', previousDateIso));
          if (existsAtTarget) {
            batch.update(targetRef, editableDayFields(fields));
          } else {
            batch.set(targetRef, newDayDocument(uid, fields));
          }
          return await save(uid, batch.commit(), [pendingDay(fields, previousDateIso)]);
        }

        const write = existsAtTarget
          ? updateDoc(targetRef, editableDayFields(fields))
          : setDoc(targetRef, newDayDocument(uid, fields));
        return await save(uid, write, [pendingDay(fields)]);
      } catch (err) {
        handleFirestoreError(
          err,
          existsAtTarget ? OperationType.UPDATE : OperationType.CREATE,
          targetPath
        );
      }
    },
    [user, settings.ore_ordinarie, save]
  );

  const upsertGiorniBatch = useCallback(
    async (inputs: GiornoInput[], onProgress?: (done: number, total: number) => void) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const basePath = `users/${uid}/giorni`;

      // Deduplicate incoming batch by date before writing
      const dedup = new Map<string, GiornoInput>();
      for (const item of inputs) {
        dedup.set(item.data.slice(0, 10), item);
      }
      const uniqueList = Array.from(dedup.values());
      const CHUNK_SIZE = 400;

      try {
        let processed = 0;
        let outcome: SaveOutcome = 'cloud';
        for (let i = 0; i < uniqueList.length; i += CHUNK_SIZE) {
          const chunk = uniqueList.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          const days: PendingDay[] = [];

          for (const item of chunk) {
            const fields = sanitizeGiornoFields(item, settings.ore_ordinarie);
            const ref = doc(db, 'users', uid, 'giorni', fields.data);
            if (giorniMapRef.current.has(fields.data)) {
              batch.update(ref, editableDayFields(fields));
            } else {
              batch.set(ref, newDayDocument(uid, fields));
            }
            days.push(pendingDay(fields));
          }

          if ((await save(uid, batch.commit(), days)) === 'locale') outcome = 'locale';
          processed += chunk.length;
          onProgress?.(processed, uniqueList.length);
        }
        return outcome;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, basePath);
      }
    },
    [user, settings.ore_ordinarie, save]
  );

  const deleteGiorno = useCallback(
    async (dateIso: string) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const path = `users/${uid}/giorni/${dateIso}`;
      try {
        const write = deleteDoc(doc(db, 'users', uid, 'giorni', dateIso));
        forgetPendingDay(uid, dateIso);
        return await save(uid, write);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, save]
  );

  const addPagamento = useCallback(
    async (input: PagamentoInput) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const id = generateSafeId('pay');
      const path = `users/${uid}/pagamenti/${id}`;
      try {
        return await save(
          uid,
          setDoc(doc(db, 'users', uid, 'pagamenti', id), {
            userId: uid,
            data: input.data.slice(0, 10),
            importo: clampNumber(input.importo, 0.01, 1000000, 0.01),
            note: String(input.note || '').trim().slice(0, 300),
            createdAt: serverTimestamp(),
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, save]
  );

  const addPagamentiBatch = useCallback(
    async (inputs: PagamentoInput[]) => {
      if (!user || inputs.length === 0) return 0;
      const uid = user.uid;
      const basePath = `users/${uid}/pagamenti`;

      // Skip payments that already exist (idempotent re-import of hTracker_migrazione.csv)
      const existingKeys = new Set(
        pagamentiRef.current.map(
          (p) => `${p.data.slice(0, 10)}|${Number(p.importo).toFixed(2)}|${(p.note || '').trim().toLowerCase()}`
        )
      );
      const freshInputs = inputs.filter((p) => {
        const key = `${p.data.slice(0, 10)}|${clampNumber(p.importo, 0.01, 1000000, 0.01).toFixed(2)}|${String(p.note || '').trim().toLowerCase()}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      if (freshInputs.length === 0) return 0;

      const CHUNK_SIZE = 400;
      try {
        for (let i = 0; i < freshInputs.length; i += CHUNK_SIZE) {
          const chunk = freshInputs.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((p, idx) => {
            const id = `${generateSafeId('pay')}_${idx}`;
            const ref = doc(db, 'users', uid, 'pagamenti', id);
            batch.set(ref, {
              userId: uid,
              data: p.data.slice(0, 10),
              importo: clampNumber(p.importo, 0.01, 1000000, 0.01),
              note: String(p.note || '').trim().slice(0, 300),
              createdAt: serverTimestamp(),
            });
          });
          await save(uid, batch.commit());
        }
        return freshInputs.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, basePath);
        return 0;
      }
    },
    [user, save]
  );

  const updatePagamento = useCallback(
    async (id: string, input: PagamentoInput) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const path = `users/${uid}/pagamenti/${id}`;
      try {
        return await save(
          uid,
          updateDoc(doc(db, 'users', uid, 'pagamenti', id), {
            data: input.data.slice(0, 10),
            importo: clampNumber(input.importo, 0.01, 1000000, 0.01),
            note: String(input.note || '').trim().slice(0, 300),
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, save]
  );

  const deletePagamento = useCallback(
    async (id: string) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const path = `users/${uid}/pagamenti/${id}`;
      try {
        return await save(uid, deleteDoc(doc(db, 'users', uid, 'pagamenti', id)));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, save]
  );

  const saveSettings = useCallback(
    async (next: UserSettings, scope?: RateChangeScope) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const path = `users/${uid}`;
      const rates = {
        ore_ordinarie: clampNumber(next.ore_ordinarie, 0, 24, 8),
        ore_ordinarie_sabato: clampNumber(next.ore_ordinarie_sabato, 0, 24, 0),
        tariffa_straordinario: clampNumber(next.tariffa_straordinario, 0, 10000, 12),
        trasferta_italia: clampNumber(next.trasferta_italia, 0, 10000, 15),
        trasferta_europa: clampNumber(next.trasferta_europa, 0, 10000, 25),
        trasferta_extra_ue: clampNumber(next.trasferta_extra_ue, 0, 10000, 35),
      };
      const ratesChanged = RATE_KEYS.some((k) => rates[k] !== Number(settings[k]));

      // Rate history: a change "from a date" keeps the old rates for earlier days,
      // a retroactive change wipes the history so the new rates apply to every day.
      let storico: RatePeriod[] | undefined;
      if (ratesChanged && scope?.mode === 'dal' && ISO_RE.test(scope.dal)) {
        const prev = settings.tariffe_storico?.length
          ? settings.tariffe_storico
          : [
              {
                dal: '2000-01-01',
                ...(Object.fromEntries(RATE_KEYS.map((k) => [k, Number(settings[k])])) as Omit<
                  RatePeriod,
                  'dal'
                >),
              },
            ];
        storico = [...prev.filter((p) => p.dal < scope.dal), { dal: scope.dal, ...rates }].slice(-100);
      } else if (ratesChanged && scope?.mode === 'retroattivo') {
        storico = [];
      }

      try {
        return await save(
          uid,
          updateDoc(doc(db, 'users', uid), {
            nome_utente: String(next.nome_utente || 'Utente').trim().slice(0, 80),
            full_nome: String(next.full_nome || '').trim().slice(0, 80),
            cognome_utente: String(next.cognome_utente || '').trim().slice(0, 80),
            email_report: String(next.email_report || '').trim().slice(0, 160),
            ...rates,
            ...(storico ? { tariffe_storico: storico } : {}),
            updatedAt: serverTimestamp(),
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, settings, save]
  );

  const getObiettiviAnno = useCallback(
    (year: number): number[] => obiettiviAnni[String(year)] ?? obiettivi,
    [obiettiviAnni, obiettivi]
  );

  const saveObiettivoMese = useCallback(
    async (year: number, monthIndex1Based: number, val: number) => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const path = `users/${uid}`;
      // Goals are stored per year; a year never edited falls back to the legacy shared list.
      const next = [...getObiettiviAnno(year)];
      next[monthIndex1Based - 1] = clampNumber(val, 0, 100000, 0);
      const nextAnni = { ...obiettiviAnni, [String(year)]: next };
      setObiettiviAnni(nextAnni);
      try {
        return await save(
          uid,
          updateDoc(doc(db, 'users', uid), {
            // Only this year: another device may have changed the others in the meantime
            [`obiettivi_anni.${year}`]: next,
            updatedAt: serverTimestamp(),
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, obiettiviAnni, getObiettiviAnno, save]
  );

  const restoreSettingsAndGoals = useCallback(
    async (partialSettings?: Partial<UserSettings>, nextObiettivi?: number[]) => {
      if (!user) return;
      const uid = user.uid;
      const path = `users/${uid}`;
      const merged = { ...settings, ...(partialSettings || {}) };
      const finalGoals =
        nextObiettivi && nextObiettivi.length === 12
          ? nextObiettivi.map((v) => clampNumber(v, 0, 100000, 120))
          : obiettivi;
      try {
        return await save(
          uid,
          updateDoc(doc(db, 'users', uid), {
            nome_utente: String(merged.nome_utente || 'Utente').trim().slice(0, 80),
            full_nome: String(merged.full_nome || '').trim().slice(0, 80),
            cognome_utente: String(merged.cognome_utente || '').trim().slice(0, 80),
            email_report: String(merged.email_report || '').trim().slice(0, 160),
            ore_ordinarie: clampNumber(merged.ore_ordinarie, 0, 24, 8),
            ore_ordinarie_sabato: clampNumber(merged.ore_ordinarie_sabato, 0, 24, 0),
            tariffa_straordinario: clampNumber(merged.tariffa_straordinario, 0, 10000, 12),
            trasferta_italia: clampNumber(merged.trasferta_italia, 0, 10000, 15),
            trasferta_europa: clampNumber(merged.trasferta_europa, 0, 10000, 25),
            trasferta_extra_ue: clampNumber(merged.trasferta_extra_ue, 0, 10000, 35),
            obiettivi: finalGoals,
            updatedAt: serverTimestamp(),
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, settings, obiettivi, save]
  );

  /** Keeps one of the two versions of the days that differ from the cloud. */
  const resolveDayConflicts = useCallback(
    async (keep: 'dispositivo' | 'cloud') => {
      if (!user) throw new Error('Utente non autenticato');
      const uid = user.uid;
      const conflicts = dayConflicts;
      setDayConflicts([]);
      if (keep === 'cloud') {
        removePendingDays(uid, conflicts.map((c) => c.pending));
        return;
      }
      const CHUNK_SIZE = 200;
      try {
        for (let i = 0; i < conflicts.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          const days: PendingDay[] = [];
          for (const { pending, cloud } of conflicts.slice(i, i + CHUNK_SIZE)) {
            const { fields, movedFrom } = pending;
            const ref = doc(db, 'users', uid, 'giorni', fields.data);
            if (cloud) batch.update(ref, editableDayFields(fields));
            else batch.set(ref, newDayDocument(uid, fields));
            if (movedFrom && giorniMapRef.current.has(movedFrom)) {
              batch.delete(doc(db, 'users', uid, 'giorni', movedFrom));
            }
            days.push(pendingDay(fields, movedFrom));
          }
          await save(uid, batch.commit(), days);
        }
      } catch (err) {
        // Nothing was written: put the days back on the list, so the choice is asked again
        addPendingDays(uid, conflicts.map((c) => c.pending));
        setDayConflicts(conflicts);
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/giorni`);
      }
    },
    [user, dayConflicts, save]
  );

  const giorniByDate = useMemo(() => {
    const map = new Map<string, Giorno>();
    for (const g of giorni) map.set(g.data, g);
    return map;
  }, [giorni]);

  return {
    user,
    authReady,
    dataLoading,
    loadError,
    retryLoad,
    authError,
    settings,
    obiettivi,
    getObiettiviAnno,
    giorni,
    giorniByDate,
    pagamenti,
    loginWithGoogle,
    logout,
    upsertGiorno,
    upsertGiorniBatch,
    deleteGiorno,
    addPagamento,
    addPagamentiBatch,
    updatePagamento,
    deletePagamento,
    saveSettings,
    saveObiettivoMese,
    restoreSettingsAndGoals,
    hasPending,
    storageProtected,
    lateRejections,
    dayConflicts,
    resolveDayConflicts,
  };
}
