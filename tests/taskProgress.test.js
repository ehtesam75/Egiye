import test from 'node:test';
import assert from 'node:assert/strict';
import { countOpenPlansForDate, nextCompletionTimestamp } from '../src/taskProgress.js';

test('counts only open plans scheduled for the selected date', () => {
  const plans = [
    { scheduledDate: '2026-12-23', taskStatus: 'Not Started' },
    { scheduledDate: '2026-12-23', taskStatus: 'In Progress' },
    { scheduledDate: '2026-12-23', taskStatus: 'Completed' },
    { scheduledDate: '2026-12-23', taskStatus: 'Skipped' },
    { scheduledDate: '2026-12-24', taskStatus: 'Not Started' },
  ];

  assert.equal(countOpenPlansForDate(plans, '2026-12-23'), 2);
});

test('preserves the original completion timestamp while a task stays completed', () => {
  const original = { seconds: 100 };
  let created = false;
  const result = nextCompletionTimestamp('Completed', 'Completed', original, () => {
    created = true;
    return { seconds: 200 };
  });

  assert.equal(result, original);
  assert.equal(created, false);
});

test('sets a completion timestamp only when a task becomes completed', () => {
  const created = { seconds: 200 };
  assert.equal(nextCompletionTimestamp('In Progress', 'Completed', null, () => created), created);
  assert.equal(nextCompletionTimestamp('Completed', 'In Progress', created, () => null), null);
});
