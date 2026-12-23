import test from 'node:test';
import assert from 'node:assert/strict';
import { countUpcomingExams } from '../src/examLogic.js';

test('counts today and future exams unless completed or cancelled', () => {
  const exams = [
    { examDate: '2026-12-23', status: 'upcoming' },
    { examDate: '2026-12-24', status: 'in-progress' },
    { examDate: '2026-12-22', status: 'upcoming' },
    { examDate: '2026-12-24', status: 'completed' },
    { examDate: '2026-12-24', status: 'cancelled' },
  ];

  assert.equal(countUpcomingExams(exams, '2026-12-23'), 2);
});
