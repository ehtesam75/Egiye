import { collection } from 'firebase/firestore';

export const DEFAULT_WORKSPACE_ID = 'default';
export const DEFAULT_WORKSPACE = Object.freeze({
  id: DEFAULT_WORKSPACE_ID,
  name: 'Study space',
  isDefault: true,
});

const activeWorkspaceIds = new Map();

export function getActiveWorkspaceId(uid) {
  return uid ? activeWorkspaceIds.get(uid) || DEFAULT_WORKSPACE_ID : DEFAULT_WORKSPACE_ID;
}

export function activateWorkspace(uid, workspaceId) {
  if (!uid) return;
  const id = workspaceId || DEFAULT_WORKSPACE_ID;
  activeWorkspaceIds.set(uid, id);
  try { localStorage.setItem(activeWorkspaceStorageKey(uid), id); }
  catch { /* The current workspace remains active for this visit. */ }
}

export function readSavedWorkspaceId(uid) {
  if (!uid) return DEFAULT_WORKSPACE_ID;
  try { return localStorage.getItem(activeWorkspaceStorageKey(uid)) || DEFAULT_WORKSPACE_ID; }
  catch { return DEFAULT_WORKSPACE_ID; }
}

export function workspaceDataCollection(db, uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to access your workspace.');
  const workspaceId = getActiveWorkspaceId(uid);
  return workspaceId === DEFAULT_WORKSPACE_ID
    ? collection(db, 'users', uid, name)
    : collection(db, 'users', uid, 'workspaces', workspaceId, name);
}

function activeWorkspaceStorageKey(uid) {
  return `egiye-active-workspace-${uid}`;
}
