import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDi4ZZf42oi1g5IFGpG5cYdic_KxPCEon4',
  authDomain: 'gen-lang-client-0074458312.firebaseapp.com',
  projectId: 'gen-lang-client-0074458312',
  storageBucket: 'gen-lang-client-0074458312.firebasestorage.app',
  messagingSenderId: '973417659319',
  appId: '1:973417659319:web:0e25ad394a476e84a18632',
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionOfflineDetected = false;
const offlineListeners = new Set<(offline: boolean) => void>();

export function subscribeFirestoreOffline(
  cb: (offline: boolean) => void
): () => void {
  offlineListeners.add(cb);
  cb(connectionOfflineDetected);
  return () => {
    offlineListeners.delete(cb);
  };
}

function setConnectionOffline(offline: boolean) {
  connectionOfflineDetected = offline;
  offlineListeners.forEach((cb) => cb(offline));
}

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    setConnectionOffline(false);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      setConnectionOffline(true);
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();
