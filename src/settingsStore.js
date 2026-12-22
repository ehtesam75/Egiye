import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { cleanNotificationPreferences, defaultNotificationPreferences } from './notificationLogic.js';

function userRef(uid) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to update your settings.');
  return doc(db, 'users', uid);
}

export async function loadNotificationPreferences(uid) {
  const snapshot = await getDoc(userRef(uid));
  const stored = snapshot.exists() ? snapshot.data().settings?.notifications : null;
  if (stored) return cleanNotificationPreferences(stored);
  // Earlier examination reminders only stored the browser's permission. Keep
  // honoring that user opt-in when upgrading an account with no saved settings.
  return {
    ...defaultNotificationPreferences,
    browserNotifications: typeof Notification !== 'undefined' && Notification.permission === 'granted',
  };
}

export async function saveNotificationPreferences(uid, preferences) {
  const notifications = cleanNotificationPreferences(preferences);
  await setDoc(userRef(uid), {
    settings: {
      notifications,
      updatedAt: serverTimestamp(),
    },
  }, { merge: true });
  return notifications;
}
