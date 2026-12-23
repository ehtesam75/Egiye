export const recallRatings = [
  { id: 'again', label: 'Again', detail: 'I could not remember.' },
  { id: 'hard', label: 'Hard', detail: 'I remembered with difficulty.' },
  { id: 'good', label: 'Good', detail: 'I remembered correctly.' },
  { id: 'easy', label: 'Easy', detail: 'I remembered easily.' },
];

export const reviewIntervals = [1, 3, 7, 14, 30];

export function nextReviewSchedule(stage = 0, previousInterval = 1, rating = 'again') {
  const safeStage = Math.max(0, Math.min(reviewIntervals.length - 1, Math.round(Number(stage) || 0)));
  const previous = Math.max(1, Number(previousInterval) || 1);
  if (rating === 'again') return { stage: 0, intervalDays: 1 };
  if (rating === 'hard') return { stage: safeStage, intervalDays: Math.min(30, Math.max(2, Math.round(previous * 1.3))) };
  const advance = rating === 'easy' ? 2 : 1;
  const nextStage = Math.min(reviewIntervals.length - 1, safeStage + advance);
  return { stage: nextStage, intervalDays: reviewIntervals[nextStage] };
}

export function localDateKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export function addLocalDays(date, amount) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + Number(amount || 0));
  return localDateKey(value);
}

export function recallScore(rating) {
  return ({ again: 1, hard: 2, good: 3, easy: 4 })[String(rating || '').toLowerCase()] || 0;
}

export function topicRecallSummary(revisionRecords = [], flashcardReviews = []) {
  const grouped = new Map();
  [...revisionRecords, ...flashcardReviews].filter((item) => item.topicId && item.rating).forEach((item) => {
    const values = grouped.get(item.topicId) || [];
    values.push({ rating: String(item.rating).toLowerCase(), score: recallScore(item.rating), at: timestampMillis(item.completedAt || item.reviewedAt || item.createdAt) });
    grouped.set(item.topicId, values);
  });
  return Object.fromEntries([...grouped.entries()].map(([topicId, items]) => {
    const sorted = items.sort((a, b) => a.at - b.at);
    const recent = sorted.slice(-5);
    const recentDifficulty = recent.filter((item) => ['again', 'hard'].includes(item.rating)).length;
    return [topicId, {
      latestRating: sorted.at(-1)?.rating || '',
      reviews: sorted.length,
      averageScore: sorted.length ? sorted.reduce((sum, item) => sum + item.score, 0) / sorted.length : 0,
      recentDifficulty,
      indicator: recentDifficulty >= 2 || sorted.at(-1)?.rating === 'again' ? 'More practice may help' : sorted.length >= 3 && sorted.at(-1)?.score >= 3 ? 'Recall looks steady' : 'Building a recall record',
    }];
  }));
}

export function revisionConsistency(records = [], days = 30, today = localDateKey()) {
  const start = addLocalDays(today, -(Math.max(1, days) - 1));
  const inWindow = records.filter((item) => item.kind === 'topic' && item.status !== 'rescheduled' && item.scheduledDate >= start && item.scheduledDate <= today);
  const completed = inWindow.filter((item) => item.status === 'completed').length;
  return { completed, scheduled: inWindow.length, percentage: inWindow.length ? completed / inWindow.length * 100 : 0 };
}

export function countDueRevisionItems({ records = [], cards = [], decks = [] } = {}, today = localDateKey()) {
  const activeDeckIds = new Set(decks.filter((deck) => deck.status !== 'archived').map((deck) => deck.id));
  const dueTopics = records.filter((item) => item.kind === 'topic' && item.status === 'scheduled' && item.scheduledDate && item.scheduledDate <= today).length;
  const dueCards = cards.filter((card) => card.status !== 'archived' && activeDeckIds.has(card.deckId) && (!card.dueDate || card.dueDate <= today)).length;
  return dueTopics + dueCards;
}

function timestampMillis(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return new Date(value).getTime() || 0;
  return 0;
}
