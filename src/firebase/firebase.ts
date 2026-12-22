import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
// Data and changes not yet sent are kept in IndexedDB: the app opens and works without network.
export const db = initializeFirestore(
  app,
  { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) },
  firebaseConfig.firestoreDatabaseId
);

const SIGNED_IN_KEY = 'htracker_signed_in';

export function wasSignedIn(): boolean {
  try {
    return window.localStorage.getItem(SIGNED_IN_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberSignedIn(signedIn: boolean) {
  try {
    if (signedIn) window.localStorage.setItem(SIGNED_IN_KEY, '1');
    else window.localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    // Storage blocked: getAuth is used at every start, as for a new device.
  }
}

// On phones and Safari, getAuth loads Google's sign-in frame before restoring the session, which
// holds up the start on a weak network. Someone already signed in doesn't need that frame.
export const auth = wasSignedIn()
  ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  : getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/** Logs a Firestore failure with its context, without throwing. */
export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

/** For writes awaited by the caller. Never use it in a listener: nobody catches the throw there. */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  throw new Error(JSON.stringify(logFirestoreError(error, operationType, path)));
}

/** User-facing explanation of a failed read. */
export function describeReadError(error: unknown): string {
  switch ((error as { code?: string } | null)?.code) {
    case 'resource-exhausted':
      return 'È stata raggiunta la quota giornaliera di lettura del database. Si ripristina automaticamente entro domani.';
    case 'permission-denied':
    case 'unauthenticated':
      return 'Il database ha rifiutato l’accesso ai tuoi dati. Riprova oppure esci e accedi di nuovo col tuo account Google.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Il database non risponde. Controlla la connessione e riprova.';
    default:
      return 'Si è verificato un errore durante la lettura dei dati. Riprova tra poco.';
  }
}
