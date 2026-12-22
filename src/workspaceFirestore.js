import { collection } from 'firebase/firestore';
import { DEFAULT_WORKSPACE_ID, getActiveWorkspaceId } from './workspaceContext.js';

export function workspaceDataCollection(db, uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to access your workspace.');
  const workspaceId = getActiveWorkspaceId(uid);
  return workspaceId === DEFAULT_WORKSPACE_ID
    ? collection(db, 'users', uid, name)
    : collection(db, 'users', uid, 'workspaces', workspaceId, name);
}
