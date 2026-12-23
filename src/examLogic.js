export const examTypes = ['School examination', 'University examination', 'Class test', 'Mock examination', 'Competitive examination', 'Custom'];
export const examStatuses = ['upcoming', 'in-progress', 'completed', 'cancelled'];
export const syllabusStatuses = ['not-started', 'in-progress', 'prepared'];

export const defaultGradeScale = [
  { grade: 'A+', minPercent: 90 },
  { grade: 'A', minPercent: 80 },
  { grade: 'B', minPercent: 70 },
  { grade: 'C', minPercent: 60 },
  { grade: 'D', minPercent: 50 },
  { grade: 'F', minPercent: 0 },
];

export function examDateKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export function examDaysRemaining(date, today = examDateKey()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const target = new Date(`${date}T12:00:00`);
  const current = new Date(`${today}T12:00:00`);
  return Math.round((target - current) / 86400000);
}

export function countUpcomingExams(exams = [], today = examDateKey()) {
  return exams.filter((exam) => !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today).length;
}

export function examSyllabusProgress(items = []) {
  const weighted = items.reduce((sum, item) => sum + (item.status === 'prepared' ? 1 : item.status === 'in-progress' ? 0.5 : 0), 0);
  const prepared = items.filter((item) => item.status === 'prepared').length;
  const inProgress = items.filter((item) => item.status === 'in-progress').length;
  return {
    total: items.length,
    prepared,
    inProgress,
    remaining: Math.max(0, items.length - prepared),
    percentage: items.length ? Math.round(weighted / items.length * 100) : 0,
  };
}

export function resultPercentage(obtainedMarks, totalMarks) {
  const obtained = Number(obtainedMarks);
  const total = Number(totalMarks);
  if (!Number.isFinite(obtained) || !Number.isFinite(total) || total <= 0 || obtained < 0) return null;
  return Math.round((obtained / total) * 10000) / 100;
}

export function gradeForPercentage(percentage, scale = defaultGradeScale) {
  const value = Number(percentage);
  if (!Number.isFinite(value) || !Array.isArray(scale)) return '';
  return [...scale].filter((item) => Number.isFinite(Number(item.minPercent)))
    .sort((a, b) => Number(b.minPercent) - Number(a.minPercent))
    .find((item) => value >= Number(item.minPercent))?.grade || '';
}

export function analyzeExamResults(results = []) {
  const valid = results.filter((item) => item.percentage !== '' && item.percentage != null && Number.isFinite(Number(item.percentage)));
  if (!valid.length) return { count: 0, average: null, highest: null, lowest: null, latestChange: null, subjectStats: [], trend: [] };
  const average = valid.reduce((sum, item) => sum + Number(item.percentage), 0) / valid.length;
  const ordered = [...valid].sort((a, b) => String(a.examDate || '').localeCompare(String(b.examDate || '')) || timestampMillis(a.recordedAt) - timestampMillis(b.recordedAt));
  const subjectMap = new Map();
  for (const item of valid) {
    const key = item.subjectId || item.subjectName || 'unlinked';
    const group = subjectMap.get(key) || { subjectId: item.subjectId || '', subjectName: item.subjectName || 'No subject', count: 0, sum: 0, marksSum: 0, totalMarksSum: 0, targetCount: 0, targets: 0 };
    group.count += 1;
    group.sum += Number(item.percentage);
    group.marksSum += Number(item.marksObtained || 0);
    group.totalMarksSum += Number(item.totalMarks || 0);
    if (Number.isFinite(Number(item.targetPercentage))) { group.targets += 1; group.targetCount += Number(item.percentage) >= Number(item.targetPercentage) ? 1 : 0; }
    subjectMap.set(key, group);
  }
  const trend = ordered.map((item, index) => ({
    ...item,
    change: index ? Number(item.percentage) - Number(ordered[index - 1].percentage) : null,
  }));
  return {
    count: valid.length,
    average,
    highest: [...valid].sort((a, b) => Number(b.percentage) - Number(a.percentage))[0],
    lowest: [...valid].sort((a, b) => Number(a.percentage) - Number(b.percentage))[0],
    latestChange: trend.length > 1 ? trend.at(-1).change : null,
    subjectStats: [...subjectMap.values()].map((item) => ({ ...item, average: item.sum / item.count, averageMarks: item.marksSum / item.count, averageTotalMarks: item.totalMarksSum / item.count })),
    trend,
  };
}

export function suggestExamPreparation(exam, syllabus = [], allTopics = [], plans = [], profile = {}, today = examDateKey()) {
  if (!exam || exam.status === 'completed' || exam.status === 'cancelled' || examDaysRemaining(exam.examDate, today) <= 0) return [];
  const topicKey = (subjectId, topicId) => `${subjectId}::${topicId}`;
  const topicById = new Map(allTopics.map((item) => [topicKey(item.subjectId, item.topicId || item.id), item]));
  const remaining = syllabus.filter((item) => item.status !== 'prepared' && topicById.has(topicKey(item.subjectId, item.topicId)))
    .map((item) => ({ ...topicById.get(topicKey(item.subjectId, item.topicId)), ...item }))
    .filter((item) => !plans.some((plan) => plan.subjectId === item.subjectId && plan.topicId === item.topicId && plan.scheduledDate >= today && plan.scheduledDate <= exam.examDate && !['completed', 'skipped', 'cancelled', 'canceled'].includes(String(plan.taskStatus || plan.status || '').toLowerCase())))
    .sort((a, b) => priorityWeight(b.priority) - priorityWeight(a.priority) || difficultyWeight(b.difficulty) - difficultyWeight(a.difficulty) || a.name.localeCompare(b.name));
  if (!remaining.length) return [];

  const available = profile.availability || {};
  const preferred = profile.preferences || {};
  const availableDays = Array.isArray(available.days) ? available.days : [];
  const dailyMinutes = Math.max(25, Math.round(Number(available.dailyHours || preferred.dailyTargetHours || preferred.sessionMinutes / 60 || 1) * 60));
  const occupiedMinutes = new Map();
  plans.filter((plan) => plan.scheduledDate >= today && plan.scheduledDate < exam.examDate && !['completed', 'skipped', 'cancelled', 'canceled'].includes(String(plan.taskStatus || plan.status || '').toLowerCase()))
    .forEach((plan) => occupiedMinutes.set(plan.scheduledDate, (occupiedMinutes.get(plan.scheduledDate) || 0) + Number(plan.durationMinutes || 0)));
  const dayKeys = [];
  const lastDay = examDaysRemaining(exam.examDate, today) > 1 ? addExamDays(exam.examDate, -1) : today;
  for (let date = today; date <= lastDay && dayKeys.length < 90; date = addExamDays(date, 1)) {
    const dayName = new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(`${date}T12:00:00`));
    if (!availableDays.length || availableDays.includes(dayName)) dayKeys.push(date);
  }
  if (!dayKeys.length) return [];

  const suggestions = [];
  let topicIndex = 0;
  dayKeys.forEach((date) => {
    let minutes = occupiedMinutes.get(date) || 0;
    while (topicIndex < remaining.length) {
      const topic = remaining[topicIndex];
      const duration = Math.min(dailyMinutes, Math.max(15, Number(topic.estimatedMinutes || preferred.sessionMinutes || 45)));
      if (minutes + duration > dailyMinutes) break;
      suggestions.push({
        examId: exam.id, examTitle: exam.title, title: `Prepare ${topic.name}`,
        subjectId: topic.subjectId, subjectName: topic.subjectName, chapterId: topic.chapterId,
        chapterName: topic.chapterName, topicId: topic.topicId || topic.id, topicName: topic.name,
        scheduledDate: date, durationMinutes: duration, priority: topic.priority || 'Medium',
      });
      minutes += duration;
      topicIndex += 1;
      if (minutes >= dailyMinutes) break;
    }
  });
  return suggestions;
}

export function addExamDays(date, amount) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + Number(amount || 0));
  return examDateKey(value);
}

function priorityWeight(value) { return ({ High: 3, Medium: 2, Low: 1 })[value] || 0; }
function difficultyWeight(value) { return ({ Hard: 3, Medium: 2, Easy: 1 })[value] || 0; }
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
