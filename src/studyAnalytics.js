import { isTaskOverdue, taskDueDate, taskStatus } from './taskProgress.js';
import { isTopicComplete } from './subjectProgress.js';
import { sessionDurationsByDate } from './sessionClock.js';

export const reportPeriods = [
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'last30', label: 'Last 30 days' },
  { id: 'last90', label: 'Last 90 days' },
  { id: 'custom', label: 'Custom range' },
];

export function analyticsDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function presetDateRange(period, now = new Date(), customStart = '', customEnd = '') {
  const endDate = analyticsDateKey(now);
  if (period === 'custom') {
    const first = customStart || endDate;
    const last = customEnd || first;
    return first <= last ? { startDate: first, endDate: last } : { startDate: last, endDate: first };
  }
  const days = period === 'today' ? 1 : period === 'last30' ? 30 : period === 'last90' ? 90 : 7;
  return { startDate: addCalendarDays(endDate, 1 - days), endDate };
}

export function previousDateRange(range) {
  const length = Math.max(1, calendarDayDifference(range.startDate, range.endDate) + 1);
  const endDate = addCalendarDays(range.startDate, -1);
  return { startDate: addCalendarDays(endDate, 1 - length), endDate };
}

export function currentWeekRange(todayKey) {
  const [year, month, day] = todayKey.split('-').map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return { startDate: addCalendarDays(todayKey, -((weekday + 6) % 7)), endDate: todayKey };
}

export function previousWeekToDateRange(todayKey) {
  const current = currentWeekRange(todayKey);
  return { startDate: addCalendarDays(current.startDate, -7), endDate: addCalendarDays(todayKey, -7) };
}

export function currentMonthRange(todayKey) {
  return { startDate: `${todayKey.slice(0, 7)}-01`, endDate: todayKey };
}

export function previousMonthToDateRange(todayKey) {
  const [year, month, day] = todayKey.split('-').map(Number);
  const previousMonthDate = new Date(year, month - 2, 1);
  const previousLastDay = new Date(previousMonthDate.getFullYear(), previousMonthDate.getMonth() + 1, 0).getDate();
  const cappedDay = Math.min(day, previousLastDay);
  const startDate = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}-01`;
  const endDate = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}-${String(cappedDay).padStart(2, '0')}`;
  return { startDate, endDate };
}

export function dateRangeBounds(range) {
  return { startMs: dateKeyToLocalMs(range.startDate), endMs: dateKeyToLocalMs(addCalendarDays(range.endDate, 1)) };
}

export function buildStudyAnalytics({ plans = [], sessions = [], subjects = [], progressHistory = [], range, comparisonRange = null, nowMs = Date.now(), dailyTargetHours = 0, preferredStudyDays = [] }) {
  const previousRange = comparisonRange || previousDateRange(range);
  const current = aggregatePeriod(plans, sessions, progressHistory, range, nowMs);
  const previous = aggregatePeriod(plans, sessions, progressHistory, previousRange, nowMs);
  const allPeriodDays = dateKeysBetween(range.startDate, range.endDate);
  const studyDays = allPeriodDays.filter((key) => (current.daily.get(key)?.actualSeconds || 0) > 0);
  const today = analyticsDateKey(new Date(nowMs));
  const plannedDays = allPeriodDays.filter((key) => key < today && (current.daily.get(key)?.plannedMinutes || 0) > 0);
  const preferred = new Set(preferredStudyDays);
  const targetDays = Number(dailyTargetHours) > 0
    ? allPeriodDays.filter((key) => !preferred.size || preferred.has(weekdayName(key)))
    : [];
  const targetSeconds = targetDays.length * Number(dailyTargetHours || 0) * 3600;
  const topicSubjects = subjects.filter((subject) => subject.status !== 'archived').map((subject) => {
    const chapters = Array.isArray(subject.chapters) ? subject.chapters : [];
    const topics = chapters.flatMap((chapter) => Array.isArray(chapter.topics) ? chapter.topics : []);
    const completedTopics = topics.filter((topic) => isTopicComplete(topic.status)).length;
    const revisionTopics = topics.filter((topic) => topic.status === 'Needs Revision').length;
    const masteredTopics = topics.filter((topic) => topic.status === 'Mastered').length;
    const subjectPlans = current.duePlans.filter((plan) => plan.subjectId === subject.id);
    const actualSeconds = current.sessionRows.filter((row) => row.session.subjectId === subject.id).reduce((sum, row) => sum + row.seconds, 0);
    const plannedMinutes = current.scheduledPlans.filter((plan) => plan.subjectId === subject.id).reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0);
    const completedTasks = subjectPlans.filter((plan) => taskStatus(plan) === 'Completed').length;
    return {
      id: subject.id,
      name: subject.name || 'Subject',
      color: subject.color || '#4f8060',
      priority: subject.priority || 'Medium',
      chapters: chapters.length,
      totalTopics: topics.length,
      completedTopics,
      revisionTopics,
      masteredTopics,
      remainingTopics: Math.max(0, topics.length - completedTopics),
      completionPercent: topics.length ? Math.round(completedTopics / topics.length * 100) : null,
      actualSeconds,
      plannedMinutes,
      completedTasks,
      dueTasks: subjectPlans.length,
      needsAttention: revisionTopics > 0 || (subject.priority === 'High' && completedTopics < topics.length),
    };
  });
  const studiedSubjects = topicSubjects.filter((subject) => subject.actualSeconds > 0);
  const mostStudiedSubject = studiedSubjects.length ? [...studiedSubjects].sort((a, b) => b.actualSeconds - a.actualSeconds)[0] : null;
  const leastStudiedSubject = studiedSubjects.length > 0 && topicSubjects.length > 1 ? [...topicSubjects].sort((a, b) => a.actualSeconds - b.actualSeconds)[0] : null;
  const completionSubjects = topicSubjects.filter((subject) => subject.completionPercent != null);
  const highestCompletionSubject = completionSubjects.length ? [...completionSubjects].sort((a, b) => b.completionPercent - a.completionPercent)[0] : null;
  const revisionByTopic = new Map();
  const lowConfidenceByTopic = new Map();
  for (const session of sessions) {
    if (!session.topicId || !sessionStartedInRange(session, range, nowMs)) continue;
    const details = [session.subjectName, session.topicName].filter(Boolean).join(' · ') || 'Linked topic';
    if (session.needsRevision) revisionByTopic.set(session.topicId, { id: session.topicId, label: details, count: (revisionByTopic.get(session.topicId)?.count || 0) + 1 });
    if (Number(session.understandingRating) > 0 && Number(session.understandingRating) <= 2) {
      lowConfidenceByTopic.set(session.topicId, { id: session.topicId, label: details, count: (lowConfidenceByTopic.get(session.topicId)?.count || 0) + 1 });
    }
  }
  const averageSessionSeconds = current.sessionsWithTime ? current.actualSeconds / current.sessionsWithTime : 0;
  const measurableGroups = buildMeasuredTaskGroups(current.duePlans);
  const plannedTaskDurations = current.duePlans.filter((plan) => Number(plan.durationMinutes || 0) > 0);
  const durationAccuracy = plannedTaskDurations.filter((plan) => Number(plan.actualDurationMinutes || 0) > 0).map((plan) => {
    const planned = Number(plan.durationMinutes || 0);
    const actual = Number(plan.actualDurationMinutes || 0);
    return Math.max(0, 100 - Math.abs(actual - planned) / planned * 100);
  });
  const insightItems = createInsights({ current, previous, topicSubjects, averageSessionSeconds });
  const reportDays = allPeriodDays.map((key) => ({ date: key, ...(current.daily.get(key) || emptyDay(key)) }));
  return {
    range,
    previousRange,
    dayCount: allPeriodDays.length,
    reportDays,
    current,
    previous,
    actualSeconds: current.actualSeconds,
    sessionCount: current.sessionsWithTime,
    plannedMinutes: current.plannedMinutes,
    differenceMinutes: current.actualSeconds / 60 - current.plannedMinutes,
    plannedAchievement: current.plannedMinutes > 0 ? current.actualSeconds / 60 / current.plannedMinutes * 100 : null,
    dailyAverageSeconds: current.actualSeconds / allPeriodDays.length,
    targetSeconds,
    targetAchievement: targetSeconds > 0 ? current.actualSeconds / targetSeconds * 100 : null,
    dueTaskCount: current.duePlans.length,
    completedTasks: current.completedTasks,
    completedInPeriod: current.completedInPeriod,
    progressUpdateCount: current.progressUpdateCount,
    statusChangeCount: current.statusChangeCount,
    progressGroups: current.progressGroups,
    partialTasks: current.partialTasks,
    pendingTasks: current.pendingTasks,
    overdueTasks: current.overdueTasks,
    skippedTasks: current.skippedTasks,
    completionRate: current.duePlans.length ? current.completedTasks / current.duePlans.length * 100 : null,
    measurableGroups,
    studyDays: studyDays.length,
    consistencyRate: studyDays.length / allPeriodDays.length * 100,
    missedPlannedDays: plannedDays.filter((key) => (current.daily.get(key)?.actualSeconds || 0) <= 0),
    averageSessionsPerDay: current.sessionsWithTime / allPeriodDays.length,
    averageSessionsPerStudyDay: studyDays.length ? current.sessionsWithTime / studyDays.length : 0,
    currentStreak: streakEndingAt(studyDays, range.endDate),
    longestStreak: longestStreak(studyDays),
    averageSessionSeconds,
    completedPerStudyHour: current.actualSeconds > 0 ? current.completedInPeriod / (current.actualSeconds / 3600) : null,
    durationAccuracy: durationAccuracy.length ? durationAccuracy.reduce((sum, value) => sum + value, 0) / durationAccuracy.length : null,
    focusAverage: current.focusAverage,
    focusCount: current.focusCount,
    previousFocusAverage: previous.focusAverage,
    interruptionCount: current.interruptionCount,
    interruptionSeconds: current.interruptionSeconds,
    interruptionsPerSession: current.sessionsWithTime ? current.interruptionCount / current.sessionsWithTime : 0,
    subjectStats: topicSubjects.sort((a, b) => b.actualSeconds - a.actualSeconds || (b.completionPercent || 0) - (a.completionPercent || 0)),
    mostStudiedSubject,
    leastStudiedSubject,
    highestCompletionSubject,
    attentionSubjects: topicSubjects.filter((subject) => subject.needsAttention),
    revisionTopics: [...revisionByTopic.values()].sort((a, b) => b.count - a.count),
    lowConfidenceTopics: [...lowConfidenceByTopic.values()].sort((a, b) => b.count - a.count),
    insights: insightItems,
  };
}

function aggregatePeriod(plans, sessions, progressHistory, range, nowMs) {
  const keys = dateKeysBetween(range.startDate, range.endDate);
  const keySet = new Set(keys);
  const daily = new Map(keys.map((key) => [key, emptyDay(key)]));
  const scheduledPlans = plans.filter((plan) => !isCancelled(plan) && keySet.has(plan.scheduledDate));
  for (const plan of scheduledPlans) {
    const day = daily.get(plan.scheduledDate);
    day.plannedMinutes += Math.max(0, Number(plan.durationMinutes || 0));
    day.plannedActivities += 1;
  }
  let actualSeconds = 0;
  let sessionsWithTime = 0;
  let interruptionCount = 0;
  let interruptionSeconds = 0;
  let progressUpdateCount = 0;
  let statusChangeCount = 0;
  const cancelledPlanIds = new Set(plans.filter(isCancelled).map((plan) => plan.id));
  const completedHistoryKeys = new Set();
  const completedTaskIds = new Set();
  const progressGroups = new Map();
  const focusValues = [];
  const sessionRows = [];
  for (const session of sessions) {
    const totals = sessionDurationsByDate(session, nowMs);
    let seconds = 0;
    for (const key of keys) {
      const amount = Number(totals.get(key)?.studySeconds || 0);
      if (amount <= 0) continue;
      seconds += amount;
      daily.get(key).actualSeconds += amount;
      daily.get(key).sessionCount += 1;
    }
    if (seconds > 0) {
      actualSeconds += seconds;
      sessionsWithTime += 1;
      sessionRows.push({ session, seconds });
      const focus = Number(session.focusRating);
      if (focus >= 1 && focus <= 5) focusValues.push(focus);
    }
    for (const item of session.interruptions || []) {
      const key = analyticsDateKey(new Date(Number(item.atMs || nowMs)));
      if (!keySet.has(key)) continue;
      interruptionCount += 1;
      interruptionSeconds += Math.max(0, Number(item.durationSeconds || 0));
    }
  }
  for (const item of progressHistory) {
    if (cancelledPlanIds.has(item.planId)) continue;
    const eventDate = historyDateKey(item.createdAt);
    if (!keySet.has(eventDate)) continue;
    if (item.type === 'progress') {
      progressUpdateCount += 1;
      daily.get(eventDate).progressUpdates += 1;
      const quantityAdded = Math.max(0, Number(item.quantityAdded || 0));
      const durationAdded = Math.max(0, Number(item.durationAdded || 0));
      if (quantityAdded > 0) addProgressGroup(progressGroups, String(item.targetUnit || 'units'), quantityAdded);
      if (durationAdded > 0) addProgressGroup(progressGroups, 'minutes', durationAdded);
    } else if (item.type === 'status') statusChangeCount += 1;
    const completedNow = (item.type === 'status' && item.status === 'Completed' && item.previousStatus !== 'Completed')
      || (item.type === 'progress' && item.statusAfter === 'Completed' && item.statusBefore !== 'Completed');
    if (completedNow && item.planId) {
      completedTaskIds.add(item.planId);
      const uniqueKey = `${item.planId}:${eventDate}`;
      if (!completedHistoryKeys.has(uniqueKey)) {
        completedHistoryKeys.add(uniqueKey);
        daily.get(eventDate).completedTasks += 1;
      }
    }
  }
  for (const plan of plans) {
    if (isCancelled(plan) || taskStatus(plan) !== 'Completed') continue;
    const completedKey = taskCompletedDate(plan);
    const uniqueKey = `${plan.id}:${completedKey}`;
    if (keySet.has(completedKey) && !completedHistoryKeys.has(uniqueKey)) {
      daily.get(completedKey).completedTasks += 1;
      completedTaskIds.add(plan.id);
    }
  }
  const duePlans = plans.filter((plan) => !isCancelled(plan) && (
    keySet.has(plan.scheduledDate) || keySet.has(plan.deadline)
    || (taskStatus(plan) === 'Completed' && keySet.has(taskCompletedDate(plan)))
  ));
  const completedTasks = duePlans.filter((plan) => taskStatus(plan) === 'Completed').length;
  const partialTasks = duePlans.filter((plan) => taskStatus(plan) === 'Partially Completed').length;
  const skippedTasks = duePlans.filter((plan) => taskStatus(plan) === 'Skipped').length;
  const pendingTasks = Math.max(0, duePlans.length - completedTasks - partialTasks - skippedTasks);
  const today = analyticsDateKey(new Date(nowMs));
  const overdueTasks = duePlans.filter((plan) => isTaskOverdue(plan, today)).length;
  const completedInPeriod = completedTaskIds.size;
  return {
    daily,
    scheduledPlans,
    duePlans,
    sessionRows,
    actualSeconds,
    sessionsWithTime,
    plannedMinutes: scheduledPlans.reduce((sum, plan) => sum + Math.max(0, Number(plan.durationMinutes || 0)), 0),
    completedTasks,
    completedInPeriod,
    partialTasks,
    skippedTasks,
    pendingTasks,
    overdueTasks,
    interruptionCount,
    interruptionSeconds,
    progressUpdateCount,
    statusChangeCount,
    progressGroups: [...progressGroups.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
    focusAverage: focusValues.length ? focusValues.reduce((sum, value) => sum + value, 0) / focusValues.length : null,
    focusCount: focusValues.length,
  };
}

function buildMeasuredTaskGroups(plans) {
  const groups = new Map();
  for (const plan of plans) {
    const type = plan.targetType || 'none';
    let unit = '';
    let label = '';
    let target = 0;
    let actual = 0;
    if (type === 'quantity' && Number(plan.targetQuantity) > 0) {
      unit = String(plan.targetUnit || 'units');
      label = unit;
      target = Number(plan.targetQuantity);
      actual = Number(plan.completedQuantity || 0);
    } else if (type === 'duration' && Number(plan.targetQuantity) > 0) {
      unit = 'minutes';
      label = 'minutes';
      target = Number(plan.targetQuantity);
      actual = Number(plan.actualDurationMinutes || 0);
    } else if (type === 'percentage' && Number(plan.targetQuantity || 100) > 0) {
      unit = 'percent';
      label = 'completion points';
      target = Number(plan.targetQuantity || 100);
      actual = Number(plan.completionPercent || 0);
    } else if (type === 'none' && Number(plan.durationMinutes || 0) > 0) {
      unit = 'scheduled minutes';
      label = 'scheduled minutes';
      target = Number(plan.durationMinutes);
      actual = Number(plan.actualDurationMinutes || 0);
    } else continue;
    const key = `${type}:${unit.toLocaleLowerCase()}`;
    const current = groups.get(key) || { label, planned: 0, completed: 0, taskCount: 0 };
    current.planned += target;
    current.completed += actual;
    current.taskCount += 1;
    groups.set(key, current);
  }
  return [...groups.values()].map((group) => ({ ...group, percentage: group.planned > 0 ? Math.min(100, group.completed / group.planned * 100) : null }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function createInsights({ current, previous, topicSubjects, averageSessionSeconds }) {
  const results = [];
  if (current.actualSeconds > 0) results.push(`You studied ${formatHours(current.actualSeconds)} during this period.`);
  if (current.plannedMinutes > 0) results.push(`You recorded ${Math.round(current.actualSeconds / 60 / current.plannedMinutes * 100)}% of the study time scheduled in this period.`);
  if (previous.actualSeconds > 0) {
    const change = (current.actualSeconds - previous.actualSeconds) / previous.actualSeconds * 100;
    results.push(`Actual study time ${change >= 0 ? 'increased' : 'decreased'} by ${Math.round(Math.abs(change))}% compared with the previous period.`);
  }
  if (current.sessionsWithTime > 0) results.push(`Your average session lasted ${formatMinutes(averageSessionSeconds)}.`);
  const subjectTimes = topicSubjects.filter((subject) => subject.actualSeconds > 0).sort((a, b) => a.actualSeconds - b.actualSeconds);
  if (subjectTimes.length > 1) results.push(`${subjectTimes[0].name} received the least recorded study time among your studied subjects.`);
  if (current.completedInPeriod > 0) results.push(`You marked ${current.completedInPeriod} task${current.completedInPeriod === 1 ? '' : 's'} complete during this period.`);
  return results;
}

function isCancelled(plan) {
  return Boolean(plan.cancelled || plan.canceled || plan.cancelledAt || plan.canceledAt || ['cancelled', 'canceled'].includes(String(plan.status || '').toLowerCase()));
}

function taskCompletedDate(plan) {
  if (plan.completedAt) {
    const date = plan.completedAt?.toDate ? plan.completedAt.toDate() : new Date(plan.completedAt);
    if (!Number.isNaN(date.getTime())) return analyticsDateKey(date);
  }
  return taskDueDate(plan) || plan.scheduledDate || '';
}

function sessionStartedInRange(session, range, nowMs) {
  const start = Number(session.startedAtMs || 0);
  if (!start) return false;
  const startDate = analyticsDateKey(new Date(start));
  if (startDate >= range.startDate && startDate <= range.endDate) return true;
  return [...sessionDurationsByDate(session, nowMs).keys()].some((date) => date >= range.startDate && date <= range.endDate);
}

function emptyDay(date) { return { date, plannedMinutes: 0, actualSeconds: 0, completedTasks: 0, sessionCount: 0, plannedActivities: 0, progressUpdates: 0 }; }

function addProgressGroup(groups, unit, amount) {
  const key = unit.trim().toLocaleLowerCase() || 'units';
  const current = groups.get(key) || { unit: unit || 'units', amount: 0 };
  current.amount += amount;
  groups.set(key, current);
}

function historyDateKey(value) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? analyticsDateKey(date) : '';
}

function dateKeysBetween(startDate, endDate) {
  const length = Math.max(1, calendarDayDifference(startDate, endDate) + 1);
  return Array.from({ length }, (_, index) => addCalendarDays(startDate, index));
}

function addCalendarDays(dateKey, amount) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function calendarDayDifference(first, last) {
  const parse = (key) => { const [year, month, day] = key.split('-').map(Number); return Date.UTC(year, month - 1, day); };
  return Math.round((parse(last) - parse(first)) / 86400000);
}

function dateKeyToLocalMs(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function weekdayName(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(year, month - 1, day));
}

function streakEndingAt(days, endDate) {
  const set = new Set(days);
  let current = endDate;
  if (!set.has(current)) current = addCalendarDays(current, -1);
  let count = 0;
  while (set.has(current)) { count += 1; current = addCalendarDays(current, -1); }
  return count;
}

function longestStreak(days) {
  const sorted = [...days].sort();
  let best = 0;
  let current = 0;
  let prior = '';
  for (const date of sorted) {
    current = prior && calendarDayDifference(prior, date) === 1 ? current + 1 : 1;
    best = Math.max(best, current);
    prior = date;
  }
  return best;
}

function formatHours(seconds) {
  const hours = Number(seconds || 0) / 3600;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hours`;
}

function formatMinutes(seconds) {
  const minutes = Number(seconds || 0) / 60;
  return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(0)} minutes`;
}
