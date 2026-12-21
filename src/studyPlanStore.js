import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firestoreClient.js';

function plansPath(uid) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to access your study plans.');
  return collection(db, 'users', uid, 'studyPlans');
}

function planPath(uid, planId) {
  return doc(plansPath(uid), planId);
}

function fromSnapshot(snapshot) {
  return { id: snapshot.id, ...snapshot.data() };
}

export function subscribeStudyPlans(uid, onItems, onError) {
  return onSnapshot(plansPath(uid), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => {
      const left = `${a.scheduledDate || ''}T${a.startTime || ''}`;
      const right = `${b.scheduledDate || ''}T${b.startTime || ''}`;
      return left.localeCompare(right);
    }));
  }, onError);
}

export async function createStudyPlans(uid, values, dates = [values.scheduledDate]) {
  const clean = cleanPlan(values);
  const uniqueDates = [...new Set(dates)].filter(Boolean);
  if (!uniqueDates.length || uniqueDates.length > 90) throw new Error('Choose between 1 and 90 study dates.');
  const batch = writeBatch(db);
  const recurrenceGroupId = uniqueDates.length > 1 ? doc(plansPath(uid)).id : '';
  uniqueDates.forEach((scheduledDate) => {
    const ref = doc(plansPath(uid));
    batch.set(ref, {
      ...clean,
      scheduledDate,
      status: 'pending',
      recurrenceGroupId,
      recurrence: recurrenceGroupId ? values.recurrence : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return uniqueDates.length;
}

export async function updateStudyPlan(uid, planId, values) {
  const clean = cleanPlan(values);
  const { updateDoc } = await import('firebase/firestore');
  await updateDoc(planPath(uid, planId), { ...clean, updatedAt: serverTimestamp() });
}

export async function setStudyPlanStatus(uid, planId, status) {
  if (!['pending', 'completed'].includes(status)) throw new Error('Invalid study activity status.');
  const { updateDoc } = await import('firebase/firestore');
  await updateDoc(planPath(uid, planId), { status, completedAt: status === 'completed' ? serverTimestamp() : null, updatedAt: serverTimestamp() });
}

export async function deleteStudyPlan(uid, planId) {
  await deleteDoc(planPath(uid, planId));
}

function cleanPlan(values) {
  const title = String(values.title || '').trim();
  if (!title) throw new Error('Activity title is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.scheduledDate || '')) throw new Error('Choose a valid study date.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.startTime || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.endTime || '')) throw new Error('Choose valid start and end times.');
  const startMinutes = timeMinutes(values.startTime);
  const endMinutes = timeMinutes(values.endTime);
  if (endMinutes <= startMinutes) throw new Error('End time must be after the start time.');
  const durationMinutes = endMinutes - startMinutes;
  if (durationMinutes > 720) throw new Error('A study activity can be up to 12 hours long.');
  const priorities = ['Low', 'Medium', 'High'];
  return {
    title: title.slice(0, 120),
    description: String(values.description || '').trim().slice(0, 1200),
    subjectId: values.subjectId || '',
    subjectName: values.subjectName || '',
    subjectColor: values.subjectColor || '#4f8060',
    chapterId: values.chapterId || '',
    chapterName: values.chapterName || '',
    topicId: values.topicId || '',
    topicName: values.topicName || '',
    scheduledDate: values.scheduledDate,
    startTime: values.startTime,
    endTime: values.endTime,
    durationMinutes,
    priority: priorities.includes(values.priority) ? values.priority : 'Medium',
    deadline: values.deadline || '',
    notes: String(values.notes || '').trim().slice(0, 2000),
    timeZone: values.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  };
}

function timeMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
