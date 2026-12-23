import test from 'node:test';
import assert from 'node:assert/strict';
import { revisionConsistency } from '../src/revisionLogic.js';

test('does not count a rescheduled occurrence as another missed revision', () => {
  const result = revisionConsistency([
    { kind: 'topic', status: 'completed', scheduledDate: '2026-05-02' },
    { kind: 'topic', status: 'rescheduled', scheduledDate: '2026-05-04', rescheduledTo: 'new-occurrence' },
    { kind: 'topic', status: 'scheduled', scheduledDate: '2026-05-08' },
  ], 30, '2026-05-10');

  assert.deepEqual(result, { completed: 1, scheduled: 2, percentage: 50 });
});
