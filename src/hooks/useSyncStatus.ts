import { useCallback, useEffect, useRef, useState } from 'react';
import { waitForPendingWrites } from 'firebase/firestore';
import { db } from '../firebase/firebase';

/** Online, most changes are confirmed within this time: avoids flashing "Da sincronizzare". */
const SHOW_PENDING_AFTER_MS = 500;

/**
 * Tells whether every change made on this device has reached the server, including changes
 * left over from a previous session. `null` until it is known.
 * Call `refresh` after a write or a snapshot; `onSynced` runs each time nothing is left waiting.
 */
export function useSyncStatus(uid: string | null, onSynced: (uid: string) => void) {
  const [hasPending, setHasPending] = useState<boolean | null>(null);
  const runRef = useRef(0);

  const refresh = useCallback(() => {
    if (!uid) return;
    const run = ++runRef.current;
    const isCurrent = () => run === runRef.current;
    const timer = setTimeout(
      () => isCurrent() && setHasPending(true),
      navigator.onLine ? SHOW_PENDING_AFTER_MS : 0
    );
    waitForPendingWrites(db).then(
      () => {
        clearTimeout(timer);
        if (!isCurrent()) return;
        setHasPending(false);
        onSynced(uid);
      },
      () => {
        // Rejected when Firestore switches account, for example right after sign-in: ask again.
        clearTimeout(timer);
        setTimeout(() => isCurrent() && refresh(), 300);
      }
    );
  }, [uid, onSynced]);

  useEffect(() => {
    setHasPending(null);
    refresh();
    return () => {
      runRef.current += 1;
    };
  }, [refresh]);

  return { hasPending, refresh };
}
