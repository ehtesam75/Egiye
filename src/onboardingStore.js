import { doc, enableNetwork, initializeFirestore, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { firebaseApp } from './firebase.js';

const db = firebaseApp ? initializeFirestore(firebaseApp, { experimentalForceLongPolling: true }) : null;

function userDocument(uid) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  return doc(db, 'users', uid);
}

export async function reconnectFirestore() {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  await enableNetwork(db);
}

export async function loadUserOnboarding(uid) {
  const snapshot = await getDoc(userDocument(uid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (!data.onboarding) return null;
  return { ...data.onboarding, profile: data.profile || {} };
}

export async function saveUserOnboarding(uid, profile, draft, completed = false) {
  const ref = userDocument(uid);
  await setDoc(ref, {
    profile: {
      fullName: profile.displayName || profile.fullName || '',
      email: profile.email || '',
      preferredLanguage: draft.education?.preferredLanguage || 'English',
    },
    onboarding: {
      ...draft,
      completed,
      currentStep: completed ? 'completed' : draft.currentStep || 'education',
      updatedAt: serverTimestamp(),
    },
  }, { merge: true });
  return {
    ...draft,
    completed,
    currentStep: completed ? 'completed' : draft.currentStep || 'education',
    profile: {
      fullName: profile.displayName || profile.fullName || '',
      email: profile.email || '',
      preferredLanguage: draft.education?.preferredLanguage || 'English',
    },
  };
}
