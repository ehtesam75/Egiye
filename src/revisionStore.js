import {
  collection, deleteDoc, doc, getDocs, onSnapshot, runTransaction,
  serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { addLocalDays, localDateKey, nextReviewSchedule, recallRatings } from './revisionLogic.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage revision and flashcards.');
  return workspaceDataCollection(db, uid, name);
}
function revisionRef(uid, id) { return doc(userCollection(uid, 'revisionRecords'), id); }
function deckRef(uid, id) { return doc(userCollection(uid, 'flashcardDecks'), id); }
function flashcardRef(uid, id) { return doc(userCollection(uid, 'flashcards'), id); }
function flashcardReviewRef(uid, id) { return doc(userCollection(uid, 'flashcardReviews'), id); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function subscribeRevisionRecords(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'revisionRecords'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(b.scheduledDate || '').localeCompare(String(a.scheduledDate || ''))));
  }, onError);
}
export function subscribeFlashcardDecks(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'flashcardDecks'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
  }, onError);
}
export function subscribeFlashcards(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'flashcards'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.question || '').localeCompare(String(b.question || ''))));
  }, onError);
}
export function subscribeFlashcardReviews(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'flashcardReviews'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => timestampMillis(b.reviewedAt) - timestampMillis(a.reviewedAt)));
  }, onError);
}

export function topicRevisionOccurrenceId(subjectId, topicId, date) {
  return `topic_${safeId(subjectId)}_${safeId(topicId)}_${date}`;
}

export async function scheduleTopicRevision(uid, values) {
  const scheduledDate = values.scheduledDate || addLocalDays(localDateKey(), 1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) throw new Error('Choose a valid revision date.');
  if (!values.subjectId || !values.topicId) throw new Error('Choose a subject topic to revise.');
  const id = topicRevisionOccurrenceId(values.subjectId, values.topicId, scheduledDate);
  const ref = revisionRef(uid, id);
  let created = false;
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists()) return;
    transaction.set(ref, {
      kind: 'topic', status: 'scheduled', subjectId: values.subjectId, subjectName: values.subjectName || '',
      chapterId: values.chapterId || '', chapterName: values.chapterName || '', topicId: values.topicId,
      topicName: values.topicName || '', scheduledDate, stage: Math.max(0, Number(values.stage || 0)),
      intervalDays: Math.max(1, Number(values.intervalDays || 1)), source: values.source || 'manual',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    created = true;
  });
  return { id, created };
}

export async function rescheduleTopicRevision(uid, record, scheduledDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate || '')) throw new Error('Choose a valid revision date.');
  if (record.status !== 'scheduled') throw new Error('Only a scheduled revision can be moved.');
  const oldRef = revisionRef(uid, record.id);
  const newId = topicRevisionOccurrenceId(record.subjectId, record.topicId, scheduledDate);
  const nextRef = revisionRef(uid, newId);
  if (nextRef.id === oldRef.id) return { id: record.id, moved: false };
  await runTransaction(db, async (transaction) => {
    const oldSnapshot = await transaction.get(oldRef);
    const nextSnapshot = await transaction.get(nextRef);
    if (!oldSnapshot.exists() || oldSnapshot.data().status !== 'scheduled') throw new Error('This revision has already changed. Refresh and try again.');
    if (nextSnapshot.exists()) throw new Error('A revision for this topic is already scheduled on that date.');
    transaction.update(oldRef, { status: 'rescheduled', rescheduledTo: newId, updatedAt: serverTimestamp() });
    transaction.set(nextRef, { ...oldSnapshot.data(), scheduledDate, source: 'rescheduled', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  return { id: newId, moved: true };
}

export async function completeTopicRevision(uid, record, rating, notes = '') {
  const cleanRating = normalizeRating(rating);
  if (!cleanRating) throw new Error('Choose a recall rating.');
  const ref = revisionRef(uid, record.id);
  let result = null;
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This revision no longer exists. Refresh and try again.');
    const current = snapshot.data();
    if (current.status === 'completed') { result = { alreadyCompleted: true, topicId: current.topicId, subjectId: current.subjectId, rating: current.rating }; return; }
    if (current.status !== 'scheduled') throw new Error('Only a scheduled revision can be completed.');
    const completedDate = localDateKey();
    const next = nextReviewSchedule(current.stage, current.intervalDays, cleanRating);
    const nextDate = addLocalDays(completedDate, next.intervalDays);
    const nextId = topicRevisionOccurrenceId(current.subjectId, current.topicId, nextDate);
    const nextRef = revisionRef(uid, nextId);
    const nextSnapshot = await transaction.get(nextRef);
    transaction.update(ref, {
      status: 'completed', rating: cleanRating, notes: String(notes || '').trim().slice(0, 1200),
      completedDate, completedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      nextDueDate: nextDate, nextStage: next.stage, nextIntervalDays: next.intervalDays,
    });
    if (!nextSnapshot.exists()) transaction.set(nextRef, {
      kind: 'topic', status: 'scheduled', subjectId: current.subjectId, subjectName: current.subjectName || '',
      chapterId: current.chapterId || '', chapterName: current.chapterName || '', topicId: current.topicId,
      topicName: current.topicName || '', scheduledDate: nextDate, stage: next.stage, intervalDays: next.intervalDays,
      source: 'spaced-repetition', previousRevisionId: record.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    else if (nextSnapshot.data().status === 'scheduled') transaction.update(nextRef, {
      stage: next.stage, intervalDays: next.intervalDays, source: 'spaced-repetition',
      previousRevisionId: record.id, updatedAt: serverTimestamp(),
    });
    result = { topicId: current.topicId, subjectId: current.subjectId, chapterId: current.chapterId, rating: cleanRating, nextDate, nextStage: next.stage, nextIntervalDays: next.intervalDays };
  });
  if (result?.topicId && result.rating) {
    try {
      const { getSubjectDetails, updateTopic } = await import('./subjectStore.js');
      const subject = await getSubjectDetails(uid, result.subjectId);
      const chapter = subject?.chapters?.find((item) => item.id === result.chapterId);
      const topic = chapter?.topics?.find((item) => item.id === result.topicId);
      if (topic && ['again', 'hard'].includes(result.rating) && topic.status !== 'Needs Revision') {
        await updateTopic(uid, result.subjectId, result.chapterId, result.topicId, { ...topic, status: 'Needs Revision' }, { scheduleRevision: false });
      } else if (topic && ['good', 'easy'].includes(result.rating) && topic.status === 'Needs Revision') {
        await updateTopic(uid, result.subjectId, result.chapterId, result.topicId, { ...topic, status: 'Completed' });
      }
    } catch { /* The revision record remains saved even if the topic status cannot be refreshed. */ }
  }
  return result;
}

export async function skipTopicRevision(uid, record, note = '') {
  await updateDoc(revisionRef(uid, record.id), { status: 'skipped', notes: String(note || '').trim().slice(0, 1200), updatedAt: serverTimestamp() });
}

export async function saveFlashcardDeck(uid, id, values) {
  const name = String(values.name || '').trim();
  if (!name) throw new Error('Deck name is required.');
  const clean = {
    name: name.slice(0, 100), description: String(values.description || '').trim().slice(0, 800),
    subjectId: values.subjectId || '', subjectName: values.subjectName || '', chapterId: values.chapterId || '', chapterName: values.chapterName || '',
    topicId: values.topicId || '', topicName: values.topicName || '',
    status: values.status === 'archived' ? 'archived' : 'active', updatedAt: serverTimestamp(),
  };
  const ref = id ? deckRef(uid, id) : doc(userCollection(uid, 'flashcardDecks'));
  if (id) await updateDoc(ref, clean); else await setDoc(ref, { ...clean, createdAt: serverTimestamp() });
  return ref.id;
}

export async function archiveFlashcardDeck(uid, id) {
  await updateDoc(deckRef(uid, id), { status: 'archived', updatedAt: serverTimestamp() });
}

export async function saveFlashcard(uid, id, values) {
  const question = String(values.question || '').trim();
  const answer = String(values.answer || '').trim();
  if (!question || !answer) throw new Error('Enter both a question and an answer.');
  if (!values.deckId) throw new Error('Choose a deck for this card.');
  const ref = id ? flashcardRef(uid, id) : doc(userCollection(uid, 'flashcards'));
  await runTransaction(db, async (transaction) => {
    const previous = id ? await transaction.get(ref) : null;
    const current = previous?.exists() ? previous.data() : {};
    transaction.set(ref, {
      question: question.slice(0, 1200), answer: answer.slice(0, 2400),
      explanation: String(values.explanation || '').trim().slice(0, 1600), hint: String(values.hint || '').trim().slice(0, 500),
      deckId: values.deckId, deckName: values.deckName || '', subjectId: values.subjectId || '', subjectName: values.subjectName || '',
      chapterId: values.chapterId || '', chapterName: values.chapterName || '', topicId: values.topicId || '', topicName: values.topicName || '',
      status: values.status === 'archived' ? 'archived' : 'active', dueDate: current.dueDate || values.dueDate || localDateKey(),
      stage: Number(current.stage || 0), intervalDays: Number(current.intervalDays || 1), attempts: Number(current.attempts || 0),
      correctCount: Number(current.correctCount || 0), againCount: Number(current.againCount || 0), lastRating: current.lastRating || '',
      lastReviewedAt: current.lastReviewedAt || null, createdAt: current.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
    });
  });
  return ref.id;
}

export async function deleteFlashcard(uid, id) {
  // Review records are kept after a card is removed.
  await deleteDoc(flashcardRef(uid, id));
}

export async function recordFlashcardReview(uid, card, rating, sessionId) {
  const cleanRating = normalizeRating(rating);
  if (!cleanRating) throw new Error('Choose a recall rating.');
  const reviewId = `${safeId(sessionId)}_${safeId(card.id)}`;
  const reviewRef = flashcardReviewRef(uid, reviewId);
  const cardDoc = flashcardRef(uid, card.id);
  let result = null;
  await runTransaction(db, async (transaction) => {
    const existingReview = await transaction.get(reviewRef);
    if (existingReview.exists()) { result = { duplicate: true, ...existingReview.data() }; return; }
    const cardSnapshot = await transaction.get(cardDoc);
    if (!cardSnapshot.exists()) throw new Error('This flashcard no longer exists. Refresh your deck.');
    const current = cardSnapshot.data();
    const next = nextReviewSchedule(current.stage, current.intervalDays, cleanRating);
    const reviewedAtMs = Date.now();
    const dueDate = addLocalDays(localDateKey(), next.intervalDays);
    const review = {
      cardId: card.id, question: current.question, deckId: current.deckId, deckName: current.deckName || '',
      subjectId: current.subjectId || '', subjectName: current.subjectName || '', chapterId: current.chapterId || '',
      topicId: current.topicId || '', topicName: current.topicName || '', rating: cleanRating,
      correct: cleanRating !== 'again', reviewedAtMs, reviewedAt: serverTimestamp(), dueDate, sessionId,
    };
    transaction.set(reviewRef, review);
    transaction.update(cardDoc, {
      stage: next.stage, intervalDays: next.intervalDays, dueDate,
      attempts: Number(current.attempts || 0) + 1,
      correctCount: Number(current.correctCount || 0) + Number(cleanRating !== 'again'),
      againCount: Number(current.againCount || 0) + Number(cleanRating === 'again'),
      lastRating: cleanRating, lastReviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    result = { duplicate: false, ...review, dueDate };
  });
  if (result?.topicId && cleanRating === 'again') {
    await scheduleTopicRevision(uid, {
      subjectId: result.subjectId, subjectName: result.subjectName, chapterId: result.chapterId,
      topicId: result.topicId, topicName: result.topicName, scheduledDate: addLocalDays(localDateKey(), 1), source: 'flashcard-recall',
    }).catch(() => {});
  }
  return result;
}

export async function importFlashcards(uid, deck, rows) {
  const valid = rows.filter((row) => String(row.question || '').trim() && String(row.answer || '').trim());
  if (!valid.length) throw new Error('The file has no valid question and answer pairs.');
  if (valid.length > 500) throw new Error('Import up to 500 cards at a time.');
  for (let start = 0; start < valid.length; start += 400) {
    const batch = writeBatch(db);
    valid.slice(start, start + 400).forEach((row) => {
      const ref = doc(userCollection(uid, 'flashcards'));
      batch.set(ref, {
        question: String(row.question).trim().slice(0, 1200), answer: String(row.answer).trim().slice(0, 2400),
        explanation: String(row.explanation || '').trim().slice(0, 1600), hint: String(row.hint || '').trim().slice(0, 500),
        deckId: deck.id, deckName: deck.name, subjectId: deck.subjectId || '', subjectName: deck.subjectName || '',
        chapterId: deck.chapterId || '', chapterName: deck.chapterName || '', topicId: row.topicId || deck.topicId || '', topicName: row.topicName || deck.topicName || '',
        status: 'active', dueDate: localDateKey(), stage: 0, intervalDays: 1, attempts: 0, correctCount: 0, againCount: 0,
        lastRating: '', lastReviewedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
  return valid.length;
}

export async function removeArchivedDeckCards(uid, deckId) {
  const snapshot = await getDocs(userCollection(uid, 'flashcards'));
  const refs = snapshot.docs.filter((item) => item.data().deckId === deckId).map((item) => item.ref);
  for (let start = 0; start < refs.length; start += 450) {
    const batch = writeBatch(db);
    refs.slice(start, start + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

function normalizeRating(value) {
  const rating = String(value || '').toLowerCase();
  return recallRatings.some((item) => item.id === rating) ? rating : '';
}
function safeId(value) { return String(value || '').replaceAll('/', '_').replaceAll(' ', '_'); }
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
