import { getFirestore, initializeFirestore } from 'firebase/firestore';
import { firebaseApp } from './firebase.js';

function createFirestoreClient() {
  if (!firebaseApp) return null;
  try {
    return initializeFirestore(firebaseApp, {});
  } catch (error) {
    // During development HMR can re-evaluate this module after Firestore started.
    if (error?.code === 'failed-precondition') return getFirestore(firebaseApp);
    throw error;
  }
}

export const db = createFirestoreClient();
