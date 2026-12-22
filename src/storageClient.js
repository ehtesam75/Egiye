import { getStorage } from 'firebase/storage';
import { firebaseApp } from './firebase.js';

let storage = null;
if (firebaseApp?.options?.storageBucket) {
  try { storage = getStorage(firebaseApp); } catch { storage = null; }
}

export { storage };
