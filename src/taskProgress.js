export const taskStatuses = ['Not Started', 'In Progress', 'Partially Completed', 'Completed', 'Postponed', 'Skipped'];
export const targetTypes = ['none', 'quantity', 'duration', 'percentage'];

export function taskStatus(plan = {}) {
  plan ||= {};
  if (taskStatuses.includes(plan.taskStatus)) return plan.taskStatus;
  return plan.status === 'completed' ? 'Completed' : 'Not Started';
}

export function taskAchievement(plan = {}) {
  plan ||= {};
  const type = plan.targetType || 'none';
  if (type === 'quantity') {
    const target = Number(plan.targetQuantity || 0);
    return target > 0 ? clampPercent(Number(plan.completedQuantity || 0) / target * 100) : 0;
  }
  if (type === 'duration') {
    const target = Number(plan.targetQuantity || 0);
    return target > 0 ? clampPercent(Number(plan.actualDurationMinutes || 0) / target * 100) : 0;
  }
  if (type === 'percentage') {
    const target = Number(plan.targetQuantity || 100);
    return target > 0 ? clampPercent(Number(plan.completionPercent || 0) / target * 100) : 0;
  }
  const scheduledDuration = Number(plan.durationMinutes || 0);
  if (scheduledDuration > 0) return clampPercent(Number(plan.actualDurationMinutes || 0) / scheduledDuration * 100);
  return 0;
}

export function taskDueDate(plan = {}) {
  return plan.deadline || plan.scheduledDate || '';
}

export function isTaskOverdue(plan = {}, today) {
  const status = taskStatus(plan);
  const dueDate = taskDueDate(plan);
  return Boolean(dueDate && dueDate < today && status !== 'Completed' && status !== 'Skipped');
}

export function isTaskOpen(plan = {}) {
  const status = taskStatus(plan);
  return status !== 'Completed' && status !== 'Skipped';
}

export function countOpenPlansForDate(plans = [], date) {
  return plans.filter((plan) => plan.scheduledDate === date && isTaskOpen(plan)).length;
}

export function isTaskCompleted(plan = {}) {
  return taskStatus(plan) === 'Completed';
}

export function nextCompletionTimestamp(previousStatus, nextStatus, previousTimestamp, createTimestamp) {
  if (nextStatus !== 'Completed') return null;
  if (previousStatus === 'Completed' && previousTimestamp != null) return previousTimestamp;
  return createTimestamp();
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}
