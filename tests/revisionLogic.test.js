import test from 'node:test';
import assert from 'node:assert/strict';
import { countDueRevisionItems, revisionConsistency } from '../src/revisionLogic.js';

test('does not count a rescheduled occurrence as another missed revision', () => {
  const result = revisionConsistency([
    { kind: 'topic', status: 'completed', scheduledDate: '2026-05-02' },
    { kind: 'topic', status: 'rescheduled', scheduledDate: '2026-05-04', rescheduledTo: 'new-occurrence' },
    { kind: 'topic', status: 'scheduled', scheduledDate: '2026-05-08' },
  ], 30, '2026-05-10');

  assert.deepEqual(result, { completed: 1, scheduled: 2, percentage: 50 });
});

test('counts due topic reviews and cards in active decks only', () => {
  const due = countDueRevisionItems({
    records: [
      { kind: 'topic', status: 'scheduled', scheduledDate: '2026-05-09' },
      { kind: 'topic', status: 'scheduled', scheduledDate: '2026-05-10' },
      { kind: 'topic', status: 'scheduled', scheduledDate: '2026-05-11' },
      { kind: 'topic', status: 'completed', scheduledDate: '2026-05-10' },
      { kind: 'other', status: 'scheduled', scheduledDate: '2026-05-10' },
    ],
    cards: [
      { deckId: 'active', dueDate: '2026-05-10' },
      { deckId: 'active' },
      { deckId: 'active', dueDate: '2026-05-11' },
      { deckId: 'active', dueDate: '2026-05-10', status: 'archived' },
      { deckId: 'archived', dueDate: '2026-05-10' },
    ],
    decks: [
      { id: 'active', status: 'active' },
      { id: 'archived', status: 'archived' },
    ],
  }, '2026-05-10');

  assert.equal(due, 4);
});
