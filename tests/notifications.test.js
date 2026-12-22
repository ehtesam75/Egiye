import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationFeed, defaultNotificationPreferences, getBrowserNotificationCandidates } from '../src/notificationLogic.js';

test('notification feed combines upcoming study activities, deadlines, and examinations', () => {
  const now = new Date(2026, 4, 5, 8, 0);
  const items = createNotificationFeed({
    now,
    plans: [
      { id: 'study-1', title: 'Read biology', scheduledDate: '2026-05-05', startTime: '10:00', subjectName: 'Biology', taskStatus: 'Not Started' },
      { id: 'task-1', kind: 'task', title: 'Submit essay', deadline: '2026-05-04', taskStatus: 'In Progress' },
      { id: 'task-done', kind: 'task', title: 'Finished task', deadline: '2026-05-05', taskStatus: 'Completed' },
    ],
    exams: [
      { id: 'exam-1', title: 'Chemistry test', examDate: '2026-05-08', examTime: '09:00', status: 'upcoming' },
      { id: 'exam-cancelled', title: 'Cancelled exam', examDate: '2026-05-06', status: 'cancelled' },
    ],
  });

  assert.deepEqual(items.map((item) => item.id), ['deadline:task-1:2026-05-04', 'study:study-1:2026-05-05', 'exam:exam-1:2026-05-08']);
  assert.match(items[0].detail, /Past due/);
  assert.equal(items[1].href, '#/planner?date=2026-05-05');
  assert.equal(items[2].href, '#/examinations?exam=exam-1');
});

test('notification preferences control inbox categories', () => {
  const items = createNotificationFeed({
    now: new Date(2026, 4, 5, 8, 0),
    preferences: { ...defaultNotificationPreferences, studyReminders: false, deadlineReminders: false },
    plans: [{ id: 'study-1', title: 'Read biology', scheduledDate: '2026-05-05', taskStatus: 'Not Started' }],
    exams: [{ id: 'exam-1', title: 'Chemistry test', examDate: '2026-05-06', status: 'upcoming' }],
  });

  assert.deepEqual(items.map((item) => item.kind), ['exam']);
});

test('browser alerts are produced only within enabled reminder windows', () => {
  const now = new Date(2026, 4, 5, 9, 45);
  const plans = [
    { id: 'study-1', title: 'Read biology', kind: 'study', scheduledDate: '2026-05-05', startTime: '10:00', taskStatus: 'Not Started' },
    { id: 'task-1', title: 'Submit essay', kind: 'task', deadline: '2026-05-05', taskStatus: 'In Progress' },
  ];
  const exams = [{ id: 'exam-1', title: 'Chemistry test', examDate: '2026-05-05', examTime: '10:00', reminderEnabled: true, reminderMinutesBefore: 60, status: 'upcoming' }];

  const items = getBrowserNotificationCandidates({
    now,
    plans,
    exams,
    preferences: { ...defaultNotificationPreferences, browserNotifications: true },
  });

  assert.deepEqual(items.map((item) => item.id), [
    'study:study-1:2026-05-05:10:00',
    'deadline:task-1:2026-05-05',
    'exam:exam-1:2026-05-05:10:00',
  ]);
  assert.deepEqual(getBrowserNotificationCandidates({ now, plans, exams, preferences: defaultNotificationPreferences }), []);
});
