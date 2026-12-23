import { isTaskOpen } from './taskProgress.js';

export const defaultNotificationPreferences = Object.freeze({
  studyReminders: true,
  deadlineReminders: true,
  examReminders: true,
  browserNotifications: false,
});

export function cleanNotificationPreferences(value = {}) {
  return Object.fromEntries(Object.entries(defaultNotificationPreferences).map(([key, fallback]) => [
    key,
    typeof value?.[key] === 'boolean' ? value[key] : fallback,
  ]));
}

export function createNotificationFeed({ plans = [], exams = [], preferences = defaultNotificationPreferences, now = new Date() } = {}) {
  const settings = cleanNotificationPreferences(preferences);
  const today = localDateKey(now);
  const items = [];

  if (settings.studyReminders) {
    plans.filter((plan) => plan.kind !== 'task' && isTaskOpen(plan) && plan.scheduledDate >= today && daysBetween(today, plan.scheduledDate) <= 7)
      .forEach((plan) => items.push({
        id: `study:${plan.id}:${plan.scheduledDate}`,
        kind: 'study',
        title: plan.title || 'Study activity',
        detail: `${relativeDate(plan.scheduledDate, today)}${plan.startTime ? ` · ${formatTime(plan.startTime)}` : ''}${plan.subjectName ? ` · ${plan.subjectName}` : ''}`,
        date: `${plan.scheduledDate}T${plan.startTime || '23:59'}`,
        href: `#/planner?date=${encodeURIComponent(plan.scheduledDate)}`,
      }));
  }

  if (settings.deadlineReminders) {
    const openTasks = plans.filter((plan) => isTaskOpen(plan) && plan.deadline && plan.deadline <= addDaysKey(today, 7));
    const overdueTasks = openTasks.filter((plan) => plan.deadline < today)
      .sort((a, b) => b.deadline.localeCompare(a.deadline) || String(a.id).localeCompare(String(b.id)))
      .slice(0, 10);
    const upcomingTasks = openTasks.filter((plan) => plan.deadline >= today);
    [...overdueTasks, ...upcomingTasks]
      .forEach((plan) => {
        const overdue = plan.deadline < today;
        items.push({
          id: `deadline:${plan.id}:${plan.deadline}`,
          kind: 'deadline',
          title: plan.title || 'Task deadline',
          detail: `${overdue ? 'Past due' : 'Due'} ${overdue ? formatDate(plan.deadline) : relativeDate(plan.deadline, today)}${plan.subjectName ? ` · ${plan.subjectName}` : ''}`,
          date: `${plan.deadline}T00:00`,
          href: `#/tasks?task=${encodeURIComponent(plan.id)}`,
        });
      });
  }

  if (settings.examReminders) {
    exams.filter((exam) => !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today && daysBetween(today, exam.examDate) <= 30)
      .forEach((exam) => items.push({
        id: `exam:${exam.id}:${exam.examDate}`,
        kind: 'exam',
        title: exam.title || 'Upcoming examination',
        detail: `${relativeDate(exam.examDate, today)}${exam.examTime ? ` · ${formatTime(exam.examTime)}` : ''}${exam.subjectName ? ` · ${exam.subjectName}` : ''}`,
        date: `${exam.examDate}T${exam.examTime || '23:59'}`,
        href: `#/examinations?exam=${encodeURIComponent(exam.id)}`,
      }));
  }

  return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)).slice(0, 30);
}

export function getBrowserNotificationCandidates({ plans = [], exams = [], preferences = defaultNotificationPreferences, now = new Date() } = {}) {
  const settings = cleanNotificationPreferences(preferences);
  if (!settings.browserNotifications) return [];
  const nowMs = now.getTime();
  const today = localDateKey(now);
  const candidates = [];

  if (settings.studyReminders) {
    plans.filter((plan) => plan.kind !== 'task' && isTaskOpen(plan) && plan.scheduledDate === today)
      .forEach((plan) => {
        const start = localDateTime(plan.scheduledDate, plan.startTime || '09:00');
        if (nowMs >= start - 15 * 60_000 && nowMs < start) candidates.push({
          id: `study:${plan.id}:${plan.scheduledDate}:${plan.startTime || '09:00'}`,
          title: 'Study session coming up',
          body: `${plan.title || 'Your study activity'} starts in 15 minutes.`,
        });
      });
  }

  if (settings.deadlineReminders) {
    plans.filter((plan) => isTaskOpen(plan) && plan.deadline === today)
      .forEach((plan) => {
        const reminderAt = localDateTime(today, '09:00');
        if (nowMs >= reminderAt && nowMs < localDateTime(addDaysKey(today, 1), '00:00')) candidates.push({
          id: `deadline:${plan.id}:${plan.deadline}`,
          title: 'Task deadline today',
          body: plan.title || 'You have a task due today.',
        });
      });
  }

  if (settings.examReminders) {
    exams.filter((exam) => exam.reminderEnabled && !['completed', 'cancelled'].includes(exam.status))
      .forEach((exam) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(exam.examDate || '')) return;
        const start = localDateTime(exam.examDate, exam.examTime || '09:00');
        const leadMs = Number(exam.reminderMinutesBefore || 1440) * 60_000;
        if (nowMs >= start - leadMs && nowMs <= start) {
          const remaining = Math.max(0, Math.ceil((start - nowMs) / 86_400_000));
          candidates.push({
            id: `exam:${exam.id}:${exam.examDate}:${exam.examTime || '09:00'}`,
            title: remaining ? `Examination in ${remaining} day${remaining === 1 ? '' : 's'}` : 'Examination coming up',
            body: exam.title || 'An examination is coming up.',
          });
        }
      });
  }

  return candidates;
}

export function loadReadNotificationIds(uid, workspaceId = 'default') {
  try {
    const value = JSON.parse(localStorage.getItem(workspaceNotificationKey(uid, workspaceId)) || '[]');
    return new Set(Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(uid, ids, workspaceId = 'default') {
  try { localStorage.setItem(workspaceNotificationKey(uid, workspaceId), JSON.stringify([...ids])); }
  catch { /* The notification list remains usable for this visit. */ }
}

function workspaceNotificationKey(uid, workspaceId) {
  return workspaceId === 'default'
    ? `egiye-notification-read-${uid}`
    : `egiye-notification-read-${uid}-${workspaceId}`;
}

function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localDateTime(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour || 0, minute || 0).getTime();
}

function addDaysKey(value, amount) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day + amount);
  return localDateKey(date);
}

function daysBetween(first, second) {
  const [yearA, monthA, dayA] = first.split('-').map(Number);
  const [yearB, monthB, dayB] = second.split('-').map(Number);
  return Math.round((Date.UTC(yearB, monthB - 1, dayB) - Date.UTC(yearA, monthA - 1, dayA)) / 86_400_000);
}

function relativeDate(value, today) {
  const difference = daysBetween(today, value);
  if (difference === 0) return 'Today';
  if (difference === 1) return 'Tomorrow';
  if (difference < 0) return `${Math.abs(difference)} day${difference === -1 ? '' : 's'} overdue`;
  return formatDate(value, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatDate(value, options = { month: 'short', day: 'numeric' }) {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en', options).format(new Date(year, month - 1, day));
}

function formatTime(value) {
  const [hour, minute] = value.split(':').map(Number);
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(2020, 0, 1, hour, minute));
}
