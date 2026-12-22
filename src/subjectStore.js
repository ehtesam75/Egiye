import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, increment, onSnapshot,
  query, runTransaction, serverTimestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { isTopicComplete } from './subjectProgress.js';
import { addLocalDays, localDateKey } from './revisionLogic.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

export const topicStatuses = ['Not Started', 'In Progress', 'Completed', 'Needs Revision', 'Mastered'];
export const priorities = ['Low', 'Medium', 'High'];
export const difficulties = ['Easy', 'Medium', 'Hard'];

const isComplete = isTopicComplete;

function requireDb() {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  return db;
}

function subjectsPath(uid) {
  return workspaceDataCollection(requireDb(), uid, 'subjects');
}

function subjectPath(uid, subjectId) {
  return doc(subjectsPath(uid), subjectId);
}

function chaptersPath(uid, subjectId) {
  return collection(subjectPath(uid, subjectId), 'chapters');
}

function chapterPath(uid, subjectId, chapterId) {
  return doc(chaptersPath(uid, subjectId), chapterId);
}

function topicsPath(uid, subjectId, chapterId) {
  return collection(chapterPath(uid, subjectId, chapterId), 'topics');
}

function fromSnapshot(snapshot) {
  return { id: snapshot.id, ...snapshot.data() };
}

export function subscribeSubjects(uid, onItems, onError) {
  return onSnapshot(query(subjectsPath(uid)), (snapshot) => {
    const items = snapshot.docs.map(fromSnapshot).sort((a, b) => a.name.localeCompare(b.name));
    onItems(items);
  }, onError);
}

export async function getSubjectDetails(uid, subjectId) {
  const subjectSnapshot = await getDoc(subjectPath(uid, subjectId));
  if (!subjectSnapshot.exists()) return null;
  const subject = fromSnapshot(subjectSnapshot);
  const chapterSnapshot = await getDocs(chaptersPath(uid, subjectId));
  const chapters = chapterSnapshot.docs.map(fromSnapshot).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const topicGroups = await Promise.all(chapters.map(async (chapter) => {
    const snapshot = await getDocs(topicsPath(uid, subjectId, chapter.id));
    return [chapter.id, snapshot.docs.map(fromSnapshot).sort((a, b) => a.name.localeCompare(b.name))];
  }));
  const topicsByChapter = Object.fromEntries(topicGroups);
  return {
    ...subject,
    chapters: chapters.map((chapter) => ({ ...chapter, topics: topicsByChapter[chapter.id] || [] })),
  };
}

export async function createSubject(uid, values) {
  const clean = cleanSubject(values);
  const ref = await addDoc(subjectsPath(uid), {
    ...clean,
    status: 'active',
    chapterCount: 0,
    topicCount: 0,
    completedTopicCount: 0,
    revisionTopicCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateSubject(uid, subjectId, values) {
  await updateDoc(subjectPath(uid, subjectId), { ...cleanSubject(values), updatedAt: serverTimestamp() });
}

export async function setSubjectArchived(uid, subjectId, archived) {
  await updateDoc(subjectPath(uid, subjectId), {
    status: archived ? 'archived' : 'active',
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSubjectTree(uid, subjectId) {
  const chapterSnapshot = await getDocs(chaptersPath(uid, subjectId));
  const chapterRefs = chapterSnapshot.docs.map((item) => item.ref);
  const topicRefs = [];
  for (const chapter of chapterSnapshot.docs) {
    const topicSnapshot = await getDocs(topicsPath(uid, subjectId, chapter.id));
    topicRefs.push(...topicSnapshot.docs.map((item) => item.ref));
  }
  await deleteRefsInChunks(topicRefs);
  await deleteRefsInChunks(chapterRefs);
  await deleteDoc(subjectPath(uid, subjectId));
}

export async function createChapter(uid, subjectId, values) {
  const ref = doc(chaptersPath(uid, subjectId));
  const parentRef = subjectPath(uid, subjectId);
  await runTransaction(requireDb(), async (transaction) => {
    const parent = await transaction.get(parentRef);
    if (!parent.exists()) throw new Error('This subject no longer exists. Return to My Subjects and try again.');
    transaction.set(ref, {
      name: cleanRequired(values.name, 'Chapter name'),
      description: cleanDescription(values.description),
      order: Number(parent.data().chapterCount || 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.update(parentRef, { chapterCount: increment(1), updatedAt: serverTimestamp() });
  });
  return ref.id;
}

export async function updateChapter(uid, subjectId, chapterId, values) {
  await updateDoc(chapterPath(uid, subjectId, chapterId), {
    name: cleanRequired(values.name, 'Chapter name'),
    description: cleanDescription(values.description),
    updatedAt: serverTimestamp(),
  });
}

export async function reorderChapters(uid, subjectId, chapterIds) {
  for (let start = 0; start < chapterIds.length; start += 450) {
    const batch = writeBatch(requireDb());
    chapterIds.slice(start, start + 450).forEach((chapterId, offset) => {
      batch.update(chapterPath(uid, subjectId, chapterId), { order: start + offset, updatedAt: serverTimestamp() });
    });
    await batch.commit();
  }
}

export async function deleteChapterTree(uid, subjectId, chapterId) {
  const topicSnapshot = await getDocs(topicsPath(uid, subjectId, chapterId));
  const parentRef = subjectPath(uid, subjectId);
  await deleteRefsInChunks(topicSnapshot.docs.map((item) => item.ref));
  await runTransaction(requireDb(), async (transaction) => {
    const parent = await transaction.get(parentRef);
    const chapter = await transaction.get(chapterPath(uid, subjectId, chapterId));
    if (!chapter.exists()) return;
    if (parent.exists()) {
      const completed = topicSnapshot.docs.filter((item) => isComplete(item.data().status)).length;
      const needsRevision = topicSnapshot.docs.filter((item) => item.data().status === 'Needs Revision').length;
      transaction.update(parentRef, {
        chapterCount: increment(-1),
        topicCount: increment(-topicSnapshot.size),
        completedTopicCount: increment(-completed),
        revisionTopicCount: increment(-needsRevision),
        updatedAt: serverTimestamp(),
      });
    }
    transaction.delete(chapterPath(uid, subjectId, chapterId));
  });
  const remaining = (await getDocs(chaptersPath(uid, subjectId))).docs
    .map(fromSnapshot)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (remaining.length) await reorderChapters(uid, subjectId, remaining.map((chapter) => chapter.id));
}

export async function createTopic(uid, subjectId, chapterId, values) {
  const clean = cleanTopic(values);
  const ref = doc(topicsPath(uid, subjectId, chapterId));
  const parentRef = subjectPath(uid, subjectId);
  const chapterRef = chapterPath(uid, subjectId, chapterId);
  await runTransaction(requireDb(), async (transaction) => {
    const parent = await transaction.get(parentRef);
    const chapter = await transaction.get(chapterRef);
    if (!parent.exists() || !chapter.exists()) throw new Error('This chapter is no longer available. Refresh the subject and try again.');
    transaction.set(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    transaction.update(parentRef, {
      topicCount: increment(1),
      completedTopicCount: increment(isComplete(clean.status) ? 1 : 0),
      revisionTopicCount: increment(clean.status === 'Needs Revision' ? 1 : 0),
      updatedAt: serverTimestamp(),
    });
  });
  if (['Completed', 'Mastered', 'Needs Revision'].includes(clean.status)) {
    try {
      const { scheduleTopicRevision } = await import('./revisionStore.js');
      await scheduleTopicRevision(uid, { subjectId, chapterId, topicId: ref.id, topicName: clean.name, scheduledDate: addLocalDays(localDateKey(), 1), source: clean.status === 'Needs Revision' ? 'topic-needs-revision' : 'topic-completion' });
    } catch { /* Topic data stays saved even if the optional first revision cannot be scheduled. */ }
  }
  return ref.id;
}

export async function updateTopic(uid, subjectId, chapterId, topicId, values, options = {}) {
  const topicRef = doc(topicsPath(uid, subjectId, chapterId), topicId);
  const parentRef = subjectPath(uid, subjectId);
  const clean = cleanTopic(values);
  let scheduleRevision = false;
  await runTransaction(requireDb(), async (transaction) => {
    const previous = await transaction.get(topicRef);
    const parent = await transaction.get(parentRef);
    if (!previous.exists()) throw new Error('This topic no longer exists. Refresh the chapter and try again.');
    const previousStatus = previous.data().status || 'Not Started';
    scheduleRevision = (clean.status === 'Needs Revision' && previousStatus !== 'Needs Revision')
      || (['Completed', 'Mastered'].includes(clean.status) && !isComplete(previousStatus));
    const delta = Number(isComplete(clean.status)) - Number(isComplete(previous.data().status));
    const revisionDelta = Number(clean.status === 'Needs Revision') - Number(previous.data().status === 'Needs Revision');
    transaction.update(topicRef, { ...clean, updatedAt: serverTimestamp() });
    if (parent.exists() && (delta !== 0 || revisionDelta !== 0)) {
      transaction.update(parentRef, {
        completedTopicCount: increment(delta),
        revisionTopicCount: increment(revisionDelta),
        updatedAt: serverTimestamp(),
      });
    }
  });
  if (scheduleRevision && options.scheduleRevision !== false) {
    try {
      const { scheduleTopicRevision } = await import('./revisionStore.js');
      await scheduleTopicRevision(uid, { subjectId, chapterId, topicId, topicName: clean.name, scheduledDate: addLocalDays(localDateKey(), 1), source: clean.status === 'Needs Revision' ? 'topic-needs-revision' : 'topic-completion' });
    } catch { /* Topic data stays saved even if the optional first revision cannot be scheduled. */ }
  }
}

export async function deleteTopic(uid, subjectId, chapterId, topicId) {
  const topicRef = doc(topicsPath(uid, subjectId, chapterId), topicId);
  const parentRef = subjectPath(uid, subjectId);
  await runTransaction(requireDb(), async (transaction) => {
    const topic = await transaction.get(topicRef);
    const parent = await transaction.get(parentRef);
    if (!topic.exists()) return;
    transaction.delete(topicRef);
    if (parent.exists()) {
      transaction.update(parentRef, {
        topicCount: increment(-1),
        completedTopicCount: increment(isComplete(topic.data().status) ? -1 : 0),
        revisionTopicCount: increment(topic.data().status === 'Needs Revision' ? -1 : 0),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

function cleanSubject(values) {
  return {
    name: cleanRequired(values.name, 'Subject name'),
    description: cleanDescription(values.description),
    color: values.color || '#4f8060',
    icon: values.icon || 'BookOpen',
    targetCompletionDate: values.targetCompletionDate || '',
    priority: priorities.includes(values.priority) ? values.priority : 'Medium',
  };
}

function cleanTopic(values) {
  const status = topicStatuses.includes(values.status) ? values.status : 'Not Started';
  const minutes = values.estimatedMinutes === '' || values.estimatedMinutes == null ? null : Number(values.estimatedMinutes);
  return {
    name: cleanRequired(values.name, 'Topic name'),
    description: cleanDescription(values.description),
    difficulty: difficulties.includes(values.difficulty) ? values.difficulty : 'Medium',
    priority: priorities.includes(values.priority) ? values.priority : 'Medium',
    estimatedMinutes: Number.isFinite(minutes) ? Math.max(0, Math.min(1440, minutes)) : null,
    targetCompletionDate: values.targetCompletionDate || '',
    status,
  };
}

function cleanRequired(value, label) {
  const clean = String(value || '').trim();
  if (!clean) throw new Error(`${label} is required.`);
  if (clean.length > 120) throw new Error(`${label} must be 120 characters or fewer.`);
  return clean;
}

function cleanDescription(value) {
  return String(value || '').trim().slice(0, 1200);
}

async function deleteRefsInChunks(refs) {
  for (let start = 0; start < refs.length; start += 450) {
    const batch = writeBatch(requireDb());
    refs.slice(start, start + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}
