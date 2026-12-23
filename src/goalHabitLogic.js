import { examSyllabusProgress } from './examLogic.js';

export const habitDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function dateKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export function nextGoalCompletionTimestamp(previousStatus, nextStatus, previousTimestamp, createTimestamp) {
  if (nextStatus !== 'completed') return null;
  if (previousStatus === 'completed' && previousTimestamp != null) return previousTimestamp;
  return createTimestamp();
}

export function goalAchievement(goal, { sessions = [], tasks = [], subjects = [], topicStatuses = {}, revisionRecords = [], exams = [], examResults = [], examSyllabus = [] } = {}) {
  const target = Math.max(0, Number(goal.targetValue || 0));
  if (goal.measurement === 'manual') return Math.min(target, Math.max(0, Number(goal.manualValue || 0)));
  if (goal.measurement === 'milestones') return (goal.milestones || []).filter((item) => item.completed).length;
  if (goal.measurement === 'studyTime') {
    return sessions.filter((session) => isInGoalRange(session, goal) && (!goal.subjectId || session.subjectId === goal.subjectId))
      .reduce((sum, session) => sum + Number(session.actualStudySeconds || 0), 0) / 3600;
  }
  if (goal.measurement === 'tasks') {
    return tasks.filter((task) => task.kind === 'task' && task.taskStatus === 'Completed'
      && (!goal.subjectId || task.subjectId === goal.subjectId) && isInGoalRange(task, goal)).length;
  }
  if (goal.measurement === 'revision') {
    return revisionRecords.filter((record) => record.kind === 'topic' && record.status === 'completed'
      && (!goal.subjectId || record.subjectId === goal.subjectId)
      && (!goal.topicId || record.topicId === goal.topicId)
      && (!goal.startDate || (record.completedDate || '') >= goal.startDate)
      && (!goal.deadline || (record.completedDate || '') <= goal.deadline)).length;
  }
  if (goal.measurement === 'examPreparation') {
    const exam = exams.find((item) => item.id === goal.examId);
    return exam ? examSyllabusProgress(examSyllabus.filter((item) => item.examId === exam.id)).percentage : Number(goal.lastMeasuredValue || 0);
  }
  if (goal.measurement === 'examResult') {
    const result = examResults.find((item) => item.examId === goal.examId);
    return result ? Math.max(0, Math.min(100, Number(result.percentage || 0))) : 0;
  }
  if (goal.measurement === 'topics') {
    if (goal.topicId) {
      if (topicStatuses[goal.topicId]) return ['Completed', 'Needs Revision', 'Mastered'].includes(topicStatuses[goal.topicId]) ? 1 : 0;
      return Number(goal.lastMeasuredValue || 0);
    }
    const linked = subjects.filter((subject) => subject.status !== 'archived' && (!goal.subjectId || subject.id === goal.subjectId));
    return Math.min(target || Infinity, linked.reduce((sum, subject) => sum + Number(subject.completedTopicCount || 0), 0));
  }
  return 0;
}

function isInGoalRange(item, goal) {
  const stamp = Number(item.startedAtMs || item.completedAtMs || item.updatedAtMs || timestamp(item.completedAt) || timestamp(item.updatedAt) || 0);
  if (!stamp) return true;
  const date = dateKey(new Date(stamp));
  const now = new Date();
  const today = dateKey(now);
  let periodStart = '';
  if (goal.period === 'daily') periodStart = today;
  else if (goal.period === 'weekly') periodStart = weekStartKey(today);
  else if (goal.period === 'monthly') periodStart = `${today.slice(0, 7)}-01`;
  return (!goal.startDate || date >= goal.startDate) && (!goal.deadline || date <= goal.deadline) && (!periodStart || date >= periodStart);
}

function timestamp(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : 0; }

export function goalProgress(goal, data) {
  const target = Math.max(0, Number(goal.measurement === 'milestones' ? (goal.milestones || []).length : goal.targetValue || 0));
  const actual = Math.min(target || Infinity, goalAchievement(goal, data));
  return { actual, target, remaining: Math.max(0, target - actual), percent: target ? Math.min(100, actual / target * 100) : 0 };
}

export function isHabitScheduled(habit, date) {
  const key = typeof date === 'string' ? date : dateKey(date);
  if (key < (habit.startDate || '0000-00-00') || (habit.endDate && key > habit.endDate)) return false;
  const day = new Date(`${key}T12:00:00`).getDay();
  if (habit.frequency === 'daily') return true;
  if (habit.frequency === 'weekly') return true;
  if (habit.frequency === 'weekdays' || habit.frequency === 'custom') return (habit.days || []).includes(day);
  return false;
}

export function weekStartKey(date) {
  const value = typeof date === 'string' ? new Date(`${date}T12:00:00`) : new Date(date);
  value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
  return dateKey(value);
}

export function habitWeekCount(habit, records, date) {
  const weekStart = weekStartKey(date);
  return records.filter((record) => isHabitRecordInRange(habit, record)
    && record.status === 'completed' && weekStartKey(record.date) === weekStart).length;
}

export function habitDueToday(habit, records, today = dateKey()) {
  if (habit.status !== 'active' || !isHabitScheduled(habit, today)) return false;
  if (habit.frequency === 'weekly') return habitWeekCount(habit, records, today) < Math.max(1, Number(habit.targetPerWeek || 1));
  return true;
}

export function habitStreak(habit, records, today = dateKey()) {
  const completed = new Set(records.filter((record) => record.habitId === habit.id && record.status === 'completed').map((record) => record.date));
  const intentional = new Set(records.filter((record) => record.habitId === habit.id && ['rest', 'excused'].includes(record.status)).map((record) => record.date));
  if (habit.frequency === 'weekly') {
    const counts = new Map();
    records.filter((record) => isHabitRecordInRange(habit, record) && record.status === 'completed').forEach((record) => {
      const week = weekStartKey(record.date); counts.set(week, (counts.get(week) || 0) + 1);
    });
    const target = Math.max(1, Number(habit.targetPerWeek || 1));
    let cursor = new Date(`${weekStartKey(today)}T12:00:00`);
    if ((counts.get(dateKey(cursor)) || 0) < target) cursor.setDate(cursor.getDate() - 7);
    let streak = 0;
    while ((counts.get(dateKey(cursor)) || 0) >= target) { streak += 1; cursor.setDate(cursor.getDate() - 7); }
    let longest = 0, run = 0;
    const weeks = [...counts.keys()].sort();
    for (let index = 0; index < weeks.length; index += 1) {
      const consecutive = index > 0 && calendarDaysBetween(weeks[index - 1], weeks[index]) === 7;
      run = (consecutive ? run : 0) + (counts.get(weeks[index]) >= target ? 1 : 0);
      longest = Math.max(longest, run);
    }
    return { current: streak, longest };
  }
  let cursor = new Date(`${today}T12:00:00`);
  if (isHabitScheduled(habit, today) && !completed.has(today)) cursor.setDate(cursor.getDate() - 1);
  let current = 0;
  for (let limit = 0; limit < 370; limit += 1) {
    const key = dateKey(cursor);
    if (isHabitScheduled(habit, key)) {
      if (completed.has(key)) current += 1;
      else if (!intentional.has(key)) break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  const history = records.filter((record) => record.habitId === habit.id && record.status === 'completed').map((record) => record.date).sort();
  let longest = 0, run = 0, previous = null;
  const historySet = new Set(history);
  if (history.length) {
    let scan = new Date(`${history[0]}T12:00:00`);
    const end = new Date(`${history.at(-1)}T12:00:00`);
    while (scan <= end) {
      const key = dateKey(scan);
      if (!isHabitScheduled(habit, key)) { scan.setDate(scan.getDate() + 1); continue; }
      if (historySet.has(key)) run += 1;
      else if (intentional.has(key)) { /* an excused occurrence keeps the run intact */ }
      else run = 0;
      longest = Math.max(longest, run);
      previous = key;
      scan.setDate(scan.getDate() + 1);
    }
  }
  return { current, longest };
}

function calendarDaysBetween(first, last) {
  const toUtcDay = (value) => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return (toUtcDay(last) - toUtcDay(first)) / 86400000;
}

export function habitConsistency(habit, records, days = 30, today = dateKey()) {
  if (habit.frequency === 'weekly') {
    const target = Math.max(1, Number(habit.targetPerWeek || 1));
    const todayDate = new Date(`${today}T12:00:00`);
    let weeks = 0, achieved = 0;
    for (let offset = 0; offset < Math.ceil(days / 7); offset += 1) {
      const date = new Date(todayDate); date.setDate(date.getDate() - offset * 7);
      const start = weekStartKey(date);
      const end = new Date(`${start}T12:00:00`); end.setDate(end.getDate() + 6);
      if (dateKey(end) < (habit.startDate || '0000-00-00') || (habit.endDate && start > habit.endDate)) continue;
      const count = records.filter((item) => isHabitRecordInRange(habit, item)
        && item.status === 'completed' && weekStartKey(item.date) === start).length;
      if (count > 0 || offset > 0) { weeks += 1; if (count >= target) achieved += 1; }
    }
    return weeks ? achieved / weeks * 100 : 0;
  }
  let scheduled = 0, done = 0;
  const end = new Date(`${today}T12:00:00`);
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(end); date.setDate(date.getDate() - offset);
    const key = dateKey(date);
    if (!isHabitScheduled(habit, key) || key > today) continue;
    const record = records.find((item) => item.habitId === habit.id && item.date === key);
    if (['rest', 'excused'].includes(record?.status)) continue;
    scheduled += 1;
    if (record?.status === 'completed') done += 1;
  }
  return scheduled ? done / scheduled * 100 : 0;
}

function isHabitRecordInRange(habit, record) {
  return record.habitId === habit.id && record.date >= (habit.startDate || '0000-00-00')
    && (!habit.endDate || record.date <= habit.endDate);
}

export function isHabitAutoSuggested(habit, sessions, records, date = dateKey(), revisionRecords = []) {
  const isRevisionHabit = String(habit.category || '').toLowerCase() === 'revision';
  if (!isRevisionHabit && habit.targetType === 'quantity') return false;
  if (!isRevisionHabit && !habit.subjectId && String(habit.category || '').toLowerCase() !== 'study') return false;
  if (records.some((record) => record.habitId === habit.id && record.date === date && record.status === 'completed')) return false;
  if (!isHabitScheduled(habit, date)) return false;
  if (habit.frequency === 'weekly' && habitWeekCount(habit, records, date) >= Math.max(1, Number(habit.targetPerWeek || 1))) return false;
  if (isRevisionHabit) {
    const completed = revisionRecords.filter((item) => item.kind === 'topic' && item.status === 'completed'
      && (item.completedDate || dateKey(new Date(Number(item.completedAtMs || 0)))) === date
      && (!habit.subjectId || item.subjectId === habit.subjectId)).length;
    return completed >= Math.max(1, Number(habit.targetType === 'quantity' ? habit.targetQuantity : 1));
  }
  const seconds = sessions.filter((session) => session.status === 'completed' && dateKey(new Date(Number(session.startedAtMs || 0))) === date
    && (!habit.subjectId || session.subjectId === habit.subjectId))
    .reduce((sum, session) => sum + Number(session.actualStudySeconds || 0), 0);
  return seconds >= Math.max(1, Number(habit.targetDurationMinutes || 0)) * 60;
}
