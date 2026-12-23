import {
  collection, deleteDoc, doc, getDocs, onSnapshot, runTransaction,
  serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { workspaceDataCollection } from './workspaceFirestore.js';
import { dateKey, nextGoalCompletionTimestamp } from './goalHabitLogic.js';

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage goals and habits.');
  return workspaceDataCollection(db, uid, name);
}
function goalRef(uid, id) { return doc(userCollection(uid, 'goals'), id); }
function habitRef(uid, id) { return doc(userCollection(uid, 'habits'), id); }
function recordRef(uid, id) { return doc(userCollection(uid, 'habitRecords'), id); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function subscribeGoals(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'goals'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))));
  }, onError);
}
export function subscribeHabits(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'habits'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
  }, onError);
}
export function subscribeHabitRecords(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'habitRecords'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))));
  }, onError);
}
export function subscribeGoalProgressHistory(uid, goalId, onItems, onError) {
  return onSnapshot(collection(goalRef(uid, goalId), 'progressHistory'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt)));
  }, onError);
}

export async function syncAutomaticGoalProgress(uid, goal, measuredValue) {
  const value = Math.max(0, Number(measuredValue || 0));
  const ref = goalRef(uid, goal.id);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const current = snapshot.data();
    if (['manual', 'milestones'].includes(current.measurement)) return;
    const previous = Number(current.lastMeasuredValue);
    if (Number.isFinite(previous) && Math.abs(previous - value) < 0.0001) return;
    transaction.update(ref, { lastMeasuredValue: value, updatedAt: serverTimestamp() });
    transaction.set(historyRef, { type: 'automatic-progress', title: current.title, previousValue: Number.isFinite(previous) ? previous : 0, progressValue: value, unit: current.unit || 'items', status: current.status || 'active', createdAt: serverTimestamp() });
  });
}

export async function saveGoal(uid, id, values) {
  const clean = cleanGoal(values);
  const ref = id ? goalRef(uid, id) : doc(userCollection(uid, 'goals'));
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const previous = id ? await transaction.get(ref) : null;
    const current = previous?.exists() ? previous.data() : null;
    const goal = {
      ...(current || {}),
      ...clean,
      status: current?.status || 'active',
      manualValue: Number(current?.manualValue || 0),
      milestones: Array.isArray(current?.milestones) ? current.milestones : [],
      createdAt: current?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (current && current.measurement !== clean.measurement) delete goal.lastMeasuredValue;
    if (id) transaction.set(ref, goal); else transaction.set(ref, goal);
    transaction.set(historyRef, {
      type: current ? 'updated' : 'created',
      title: clean.title,
      progressValue: Number(current?.manualValue || 0),
      status: goal.status,
      createdAt: serverTimestamp(),
    });
  });
  return ref.id;
}

export async function setGoalStatus(uid, goal, status) {
  if (!['active', 'paused', 'completed', 'archived'].includes(status)) throw new Error('Choose a valid goal status.');
  const ref = goalRef(uid, goal.id);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This goal no longer exists. Refresh and try again.');
    transaction.update(ref, {
      status,
      completedAt: nextGoalCompletionTimestamp(snapshot.data().status, status, snapshot.data().completedAt, serverTimestamp),
      updatedAt: serverTimestamp(),
    });
    transaction.set(historyRef, { type: 'status', title: goal.title, status, progressValue: Number(goal.manualValue || 0), createdAt: serverTimestamp() });
  });
}

export async function setManualGoalProgress(uid, goal, value) {
  const number = finite(value, 'Progress');
  if (number < 0 || number > Number(goal.targetValue || 0)) throw new Error('Progress must be between zero and the target.');
  const ref = goalRef(uid, goal.id);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This goal no longer exists. Refresh and try again.');
    const current = snapshot.data();
    transaction.update(ref, { manualValue: number, updatedAt: serverTimestamp() });
    transaction.set(historyRef, { type: 'progress', title: current.title, previousValue: Number(current.manualValue || 0), progressValue: number, unit: current.unit || 'items', status: current.status || 'active', createdAt: serverTimestamp() });
  });
}

export async function saveMilestone(uid, goalId, milestone) {
  const ref = goalRef(uid, goalId);
  const historyRef = doc(collection(ref, 'progressHistory'));
  const clean = {
    id: milestone.id || doc(collection(ref, 'milestones')).id,
    title: String(milestone.title || '').trim().slice(0, 120),
    deadline: milestone.deadline || '',
    completed: Boolean(milestone.completed),
    remindersEnabled: Boolean(milestone.remindersEnabled),
    reminderTime: validTime(milestone.reminderTime) ? milestone.reminderTime : '09:00',
  };
  if (!clean.title) throw new Error('Milestone title is required.');
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This goal no longer exists. Refresh and try again.');
    const current = snapshot.data();
    const milestones = Array.isArray(current.milestones) ? current.milestones : [];
    const index = milestones.findIndex((item) => item.id === clean.id);
    const previous = index >= 0 ? milestones[index] : null;
    const nextMilestone = { ...clean, completedAtMs: clean.completed ? previous?.completedAtMs || Date.now() : null };
    const next = [...milestones];
    if (index < 0) next.push(nextMilestone); else next[index] = nextMilestone;
    transaction.update(ref, { milestones: next, updatedAt: serverTimestamp() });
    transaction.set(historyRef, { type: clean.completed && !previous?.completed ? 'milestone-completed' : index < 0 ? 'milestone-created' : 'milestone-updated', title: current.title, milestoneTitle: clean.title, createdAt: serverTimestamp() });
  });
}

export async function deleteMilestone(uid, goalId, milestoneId) {
  const ref = goalRef(uid, goalId);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const current = snapshot.data();
    const removed = (current.milestones || []).find((item) => item.id === milestoneId);
    transaction.update(ref, { milestones: (current.milestones || []).filter((item) => item.id !== milestoneId), updatedAt: serverTimestamp() });
    transaction.set(historyRef, { type: 'milestone-deleted', title: current.title, milestoneTitle: removed?.title || '', milestoneWasCompleted: Boolean(removed?.completed), createdAt: serverTimestamp() });
  });
}

export async function deleteGoal(uid, id) {
  const ref = goalRef(uid, id);
  const history = await getDocs(collection(ref, 'progressHistory'));
  for (let start = 0; start < history.docs.length; start += 450) {
    const batch = writeBatch(db);
    history.docs.slice(start, start + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
  await deleteDoc(ref);
}

export async function saveHabit(uid, id, values) {
  const clean = cleanHabit(values);
  const ref = id ? habitRef(uid, id) : doc(userCollection(uid, 'habits'));
  if (id) await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
  else await setDoc(ref, { ...clean, status: 'active', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}

export async function setHabitStatus(uid, id, status) {
  if (!['active', 'paused', 'completed'].includes(status)) throw new Error('Choose a valid habit status.');
  await updateDoc(habitRef(uid, id), { status, updatedAt: serverTimestamp() });
}

export async function deleteHabit(uid, id) {
  // Occurrence documents are intentionally retained as achievement history.
  await deleteDoc(habitRef(uid, id));
}

export async function recordHabitOccurrence(uid, habit, date, status, notes = '', achievement = {}) {
  if (!['completed', 'rest', 'excused'].includes(status)) throw new Error('Choose a valid habit record status.');
  const id = `${habit.id}__${date}`;
  const ref = recordRef(uid, id);
  const cleanNotes = String(notes || '').trim().slice(0, 500);
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    if (existing.exists() && existing.data().status === 'completed' && status === 'completed') return;
    const current = existing.exists() ? existing.data() : null;
    const history = Array.isArray(current?.history) ? current.history : [];
    if (current?.status !== status || current?.notes !== cleanNotes) history.push({ status, notes: cleanNotes, recordedAtMs: Date.now() });
    transaction.set(ref, {
      ...(current || {}), habitId: habit.id, habitName: habit.name, category: habit.category || '', date, status, notes: cleanNotes,
      frequency: habit.frequency || 'daily', days: Array.isArray(habit.days) ? habit.days : [], targetPerWeek: Number(habit.targetPerWeek || 1), startDate: habit.startDate || '', endDate: habit.endDate || '',
      currentStreak: Number(achievement.current || 0),
      longestStreak: Math.max(Number(current?.longestStreak || 0), Number(achievement.longest || 0)),
      history, createdAt: current?.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
    });
  });
}

function cleanGoal(values) {
  const title = String(values.title || '').trim();
  if (!title) throw new Error('Goal title is required.');
  const targetValue = finite(values.targetValue, 'Target');
  if (targetValue <= 0) throw new Error('Enter a target greater than zero.');
  const categories = ['Study time', 'Subject and topic completion', 'Examination preparation', 'Task completion', 'Revision', 'Learning consistency', 'Personal learning goals'];
  const measures = ['studyTime', 'topics', 'tasks', 'revision', 'examPreparation', 'examResult', 'manual', 'milestones'];
  if (['examPreparation', 'examResult'].includes(values.measurement) && !values.examId) throw new Error('Choose an examination for this goal.');
  if (['examPreparation', 'examResult'].includes(values.measurement) && targetValue > 100) throw new Error('An examination percentage target cannot exceed 100.');
  return {
    title: title.slice(0, 120), description: String(values.description || '').trim().slice(0, 1200),
    category: categories.includes(values.category) ? values.category : 'Personal learning goals',
    priority: ['Low', 'Medium', 'High'].includes(values.priority) ? values.priority : 'Medium',
    deadline: dateOrEmpty(values.deadline, 'Deadline'), startDate: dateOrEmpty(values.startDate, 'Start date') || dateKey(),
    measurement: measures.includes(values.measurement) ? values.measurement : 'manual',
    period: ['daily', 'weekly', 'monthly', 'total'].includes(values.period) ? values.period : 'total',
    revisionBaseline: Math.max(0, Number(values.revisionBaseline || 0)),
    targetValue, unit: String(values.unit || '').trim().slice(0, 30) || 'items',
    subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || ''),
    topicId: String(values.topicId || ''), topicName: String(values.topicName || ''),
    examId: String(values.examId || ''), examName: String(values.examName || ''),
    remindersEnabled: Boolean(values.remindersEnabled), reminderTime: validTime(values.reminderTime) ? values.reminderTime : '09:00',
  };
}
function cleanHabit(values) {
  const name = String(values.name || '').trim();
  if (!name) throw new Error('Habit name is required.');
  const frequency = ['daily', 'weekdays', 'weekly', 'custom'].includes(values.frequency) ? values.frequency : 'daily';
  const targetType = values.targetType === 'quantity' ? 'quantity' : 'duration';
  const days = [...new Set((Array.isArray(values.days) ? values.days : []).filter((day) => Number.isInteger(day) && day >= 0 && day < 7))];
  if ((frequency === 'weekdays' || frequency === 'custom') && !days.length) throw new Error('Choose at least one preferred weekday.');
  const startDate = dateOrEmpty(values.startDate, 'Start date') || dateKey();
  const endDate = dateOrEmpty(values.endDate, 'End date');
  if (endDate && endDate < startDate) throw new Error('The end date cannot be before the start date.');
  return {
    name: name.slice(0, 100), description: String(values.description || '').trim().slice(0, 800),
    category: String(values.category || 'Study').trim().slice(0, 50), frequency, days,
    targetPerWeek: Math.max(1, Math.min(7, Math.round(Number(values.targetPerWeek || 1)))),
    targetType,
    targetDurationMinutes: targetType === 'duration' ? finite(values.targetDurationMinutes || 0, 'Target duration') : 0,
    targetQuantity: targetType === 'quantity' ? Math.max(1, finite(values.targetQuantity || 1, 'Target quantity')) : 0,
    targetUnit: String(values.targetUnit || '').trim().slice(0, 40),
    startDate,
    endDate, reminderTime: validTime(values.reminderTime) ? values.reminderTime : '18:00',
    remindersEnabled: Boolean(values.remindersEnabled), subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || ''),
  };
}
function finite(value, label) { const number = Number(value); if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a non-negative number.`); return number; }
function dateOrEmpty(value, label) { if (!value) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Choose a valid ${label.toLowerCase()}.`); return value; }
function validTime(value) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || ''); }
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
