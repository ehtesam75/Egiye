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

export function resolveWorkspaceId(workspaces, preferredId) {
  return workspaces.some((workspace) => workspace.id === preferredId)
    ? preferredId
    : DEFAULT_WORKSPACE_ID;
}

export function readSavedWorkspaceId(uid) {
  if (!uid) return DEFAULT_WORKSPACE_ID;
  try { return localStorage.getItem(activeWorkspaceStorageKey(uid)) || DEFAULT_WORKSPACE_ID; }
  catch { return DEFAULT_WORKSPACE_ID; }
}

function activeWorkspaceStorageKey(uid) {
  return `egiye-active-workspace-${uid}`;
}
