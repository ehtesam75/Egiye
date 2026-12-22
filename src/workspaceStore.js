import { collection, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { DEFAULT_WORKSPACE } from './workspaceContext.js';

function workspacesPath(uid) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage your workspaces.');
  return collection(db, 'users', uid, 'workspaces');
}

export function subscribeWorkspaces(uid, onItems, onError) {
  return onSnapshot(workspacesPath(uid), (snapshot) => {
    const saved = snapshot.docs
      .filter((item) => item.id !== DEFAULT_WORKSPACE.id)
      .map((item) => ({ id: item.id, ...item.data(), isDefault: false }))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    onItems([DEFAULT_WORKSPACE, ...saved]);
  }, onError);
}

export async function createWorkspace(uid, value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 48);
  if (!name) throw new Error('Enter a name for this workspace.');
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to create a workspace.');

  const ref = doc(workspacesPath(uid));
  const workspace = {
    name,
    type: 'personal',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(ref, workspace);
  return { id: ref.id, ...workspace, isDefault: false };
}
