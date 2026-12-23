import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WORKSPACE_ID, resolveWorkspaceId } from '../src/workspaceContext.js';

test('workspace list updates keep the currently saved selection when it still exists', () => {
  const workspaces = [{ id: DEFAULT_WORKSPACE_ID }, { id: 'workspace-2' }];
  assert.equal(resolveWorkspaceId(workspaces, 'workspace-2'), 'workspace-2');
  assert.equal(resolveWorkspaceId(workspaces, DEFAULT_WORKSPACE_ID), DEFAULT_WORKSPACE_ID);
});

test('workspace list updates fall back to the default when the saved space was removed', () => {
  assert.equal(resolveWorkspaceId([{ id: DEFAULT_WORKSPACE_ID }], 'deleted-workspace'), DEFAULT_WORKSPACE_ID);
});
