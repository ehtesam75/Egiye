import test from 'node:test';
import assert from 'node:assert/strict';
import { habitConsistency, habitStreak, nextGoalCompletionTimestamp } from '../src/goalHabitLogic.js';

test('weekly habit streaks remain consecutive across daylight saving changes', () => {
  const originalTz = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const habit = { id: 'habit-1', frequency: 'weekly', targetPerWeek: 1 };
    const records = [
      { habitId: 'habit-1', status: 'completed', date: '2026-03-03' },
      { habitId: 'habit-1', status: 'completed', date: '2026-03-10' },
    ];

    assert.deepEqual(habitStreak(habit, records, '2026-03-16'), { current: 2, longest: 2 });
  } finally {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  }
});

test('preserves a goal completion timestamp when its status remains completed', () => {
  const original = { seconds: 100 };
  let created = false;
  assert.equal(nextGoalCompletionTimestamp('completed', 'completed', original, () => {
    created = true;
    return { seconds: 200 };
  }), original);
  assert.equal(created, false);
  assert.equal(nextGoalCompletionTimestamp('active', 'completed', null, () => original), original);
  assert.equal(nextGoalCompletionTimestamp('completed', 'active', original, () => null), null);
});

test('weekly habit consistency ignores weeks before the habit starts', () => {
  const habit = { id: 'habit-2', frequency: 'weekly', targetPerWeek: 1, startDate: '2026-05-05' };
  const records = [{ habitId: 'habit-2', status: 'completed', date: '2026-05-05' }];
  assert.equal(habitConsistency(habit, records, 30, '2026-05-10'), 100);
  assert.deepEqual(habitStreak(habit, records, '2026-05-10'), { current: 1, longest: 1 });
});
