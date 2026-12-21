export const completedTopicStatuses = new Set(['Completed', 'Needs Revision', 'Mastered']);

export function isTopicComplete(status) {
  return completedTopicStatuses.has(status);
}

export function progressForCounts(total, completed) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeCompleted = Math.min(safeTotal, Math.max(0, Number(completed) || 0));
  return {
    total: safeTotal,
    completed: safeCompleted,
    remaining: safeTotal - safeCompleted,
    percentage: safeTotal ? Math.round((safeCompleted / safeTotal) * 100) : null,
  };
}

export function syllabusProgress(subjects = []) {
  const active = subjects.filter((subject) => subject.status !== 'archived');
  const totals = active.reduce((result, subject) => ({
    chapters: result.chapters + (Number(subject.chapterCount) || 0),
    topics: result.topics + (Number(subject.topicCount) || 0),
    completed: result.completed + (Number(subject.completedTopicCount) || 0),
  }), { chapters: 0, topics: 0, completed: 0 });
  return { ...totals, ...progressForCounts(totals.topics, totals.completed) };
}

export function subjectsNeedingAttention(subjects = []) {
  return subjects.filter((subject) => subject.status !== 'archived' && (
    Number(subject.revisionTopicCount) > 0 || (
      subject.priority === 'High' && Number(subject.completedTopicCount || 0) < Number(subject.topicCount || 0)
    )
  ));
}
