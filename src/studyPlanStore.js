import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, runTransaction,
  serverTimestamp, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { nextCompletionTimestamp, taskAchievement, taskStatuses, taskStatus, targetTypes } from './taskProgress.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

function plansPath(uid) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to access your study plans.');
  return workspaceDataCollection(db, uid, 'studyPlans');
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

export async function getStudyPlanProgressHistoryInRange(uid, planIds, startMs, endMs) {
  const uniqueIds = [...new Set(planIds)].filter(Boolean);
  const records = [];
  for (let start = 0; start < uniqueIds.length; start += 10) {
    const batch = uniqueIds.slice(start, start + 10);
    const results = await Promise.all(batch.map(async (planId) => {
      const history = collection(planPath(uid, planId), 'progressHistory');
      const snapshot = await getDocs(query(
        history,
        where('createdAt', '>=', Timestamp.fromMillis(startMs)),
        where('createdAt', '<', Timestamp.fromMillis(endMs)),
      ));
      return snapshot.docs.map((item) => ({ id: item.id, planId, ...item.data() }));
    }));
    records.push(...results.flat());
  }
  return records.sort((a, b) => timestampMillis(a.createdAt) - timestampMillis(b.createdAt));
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
      taskStatus: 'Not Started',
      targetType: clean.targetType || 'none',
      targetQuantity: clean.targetQuantity ?? null,
      targetUnit: clean.targetUnit || '',
      completedQuantity: 0,
      actualDurationMinutes: 0,
      completionPercent: 0,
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
  await updateDoc(planPath(uid, planId), { ...clean, updatedAt: serverTimestamp() });
}

export async function createTask(uid, values) {
  const clean = cleanTask(values);
  const ref = await addDoc(plansPath(uid), {
    ...clean,
    kind: 'task',
    status: 'pending',
    taskStatus: 'Not Started',
    completedQuantity: 0,
    actualDurationMinutes: 0,
    completionPercent: 0,
    recurrenceGroupId: '',
    recurrence: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createRevisionTask(uid, revision) {
  const id = `revision_${String(revision.id || '').replaceAll('/', '_')}`;
  if (id === 'revision_') throw new Error('This revision occurrence has no saved ID.');
  const ref = planPath(uid, id);
  const clean = cleanTask({
    title: `Revise ${revision.topicName || 'topic'}`,
    description: 'Topic revision linked to the Revision workspace.',
    scheduledDate: revision.scheduledDate || '', deadline: revision.scheduledDate || '',
    subjectId: revision.subjectId || '', subjectName: revision.subjectName || '',
    chapterId: revision.chapterId || '', chapterName: revision.chapterName || '',
    topicId: revision.topicId || '', topicName: revision.topicName || '',
    priority: 'Medium', targetType: 'none', taskStatus: 'Not Started',
  });
  let created = false;
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    if (existing.exists()) return;
    transaction.set(ref, {
      ...clean, kind: 'task', status: 'pending', completedQuantity: 0, actualDurationMinutes: 0,
      completionPercent: 0, recurrenceGroupId: '', recurrence: null, revisionRecordId: revision.id,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    created = true;
  });
  return { id, created };
}

export async function updateTask(uid, planId, values) {
  const clean = cleanTask(values);
  const ref = planPath(uid, planId);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This task no longer exists. Refresh the list and try again.');
    const current = snapshot.data();
    const previousStatus = taskStatus(current);
    const hasMeasuredProgress = (current.targetType === 'quantity' && Number(current.completedQuantity || 0) > 0)
      || (current.targetType === 'duration' && Number(current.actualDurationMinutes || 0) > 0)
      || (current.targetType === 'percentage' && Number(current.completionPercent || 0) > 0);
    const targetChanged = (current.targetType || 'none') !== clean.targetType
      || (current.targetUnit || '') !== clean.targetUnit;
    if (hasMeasuredProgress && targetChanged) {
      throw new Error('This task already has progress. Keep the same target type and unit so its history remains comparable. You can still reduce the target.');
    }
    transaction.update(ref, {
      ...clean,
      status: clean.taskStatus === 'Completed' ? 'completed' : 'pending',
      completedAt: nextCompletionTimestamp(previousStatus, clean.taskStatus, current.completedAt, serverTimestamp),
      updatedAt: serverTimestamp(),
    });
    if (previousStatus !== clean.taskStatus) transaction.set(historyRef, {
      type: 'status', previousStatus, status: clean.taskStatus, createdAt: serverTimestamp(),
    });
  });
}

export async function setStudyPlanStatus(uid, planId, requestedStatus) {
  const status = requestedStatus === 'completed' ? 'Completed' : requestedStatus === 'pending' ? 'Not Started' : requestedStatus;
  if (!taskStatuses.includes(status)) throw new Error('Choose a valid task status.');
  const ref = planPath(uid, planId);
  const historyRef = doc(collection(ref, 'progressHistory'));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This activity no longer exists. Refresh and try again.');
    const previousStatus = taskStatus(snapshot.data());
    transaction.update(ref, {
      taskStatus: status,
      status: status === 'Completed' ? 'completed' : 'pending',
      completedAt: nextCompletionTimestamp(previousStatus, status, snapshot.data().completedAt, serverTimestamp),
      updatedAt: serverTimestamp(),
    });
    if (previousStatus !== status) transaction.set(historyRef, {
      type: 'status', previousStatus, status, createdAt: serverTimestamp(),
    });
  });
}

export async function recordTaskProgress(uid, planId, values) {
  const ref = planPath(uid, planId);
  const historyRef = doc(collection(ref, 'progressHistory'));
  const quantityAdded = finiteNonNegative(values.quantityAdded ?? 0, 'Completed quantity');
  const durationAdded = finiteNonNegative(values.durationAdded ?? 0, 'Actual study duration');
  const percentInput = values.percentComplete === '' || values.percentComplete == null ? null : Number(values.percentComplete);
  if (percentInput != null && (!Number.isFinite(percentInput) || percentInput < 0 || percentInput > 100)) {
    throw new Error('Completion percentage must be between 0 and 100.');
  }
  const status = values.status && taskStatuses.includes(values.status) ? values.status : null;
  let savedRecord;
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This task no longer exists. Refresh and try again.');
    const current = { id: snapshot.id, ...snapshot.data() };
    const type = current.targetType || 'none';
    if (type === 'quantity' && quantityAdded <= 0) throw new Error('Enter a quantity greater than zero.');
    if (type === 'duration' && durationAdded <= 0) throw new Error('Enter the actual minutes studied.');
    if (type === 'percentage' && percentInput == null) throw new Error('Enter a completion percentage.');
    if (type === 'none' && percentInput != null) current.targetType = 'percentage';
    if (type === 'none' && percentInput == null && !String(values.accomplished || '').trim()) {
      throw new Error('Describe what you accomplished or enter a completion percentage.');
    }

    const completedQuantity = Number(current.completedQuantity || 0) + quantityAdded;
    const actualDurationMinutes = Number(current.actualDurationMinutes || 0) + durationAdded;
    const targetType = current.targetType || type;
    const targetQuantity = targetType === 'percentage' && !Number(current.targetQuantity) ? 100 : current.targetQuantity;
    const completionPercent = targetType === 'percentage'
      ? percentInput == null ? Number(current.completionPercent || 0) : percentInput
      : Number(current.completionPercent || 0);
    const previousStatus = taskStatus(current);
    const nextStatus = status || previousStatus;
    const next = {
      ...current,
      targetType,
      targetQuantity,
      completedQuantity,
      actualDurationMinutes,
      completionPercent,
      taskStatus: nextStatus,
      status: nextStatus === 'Completed' ? 'completed' : 'pending',
    };
    const achievement = taskAchievement(next);
    const entry = {
      type: 'progress',
      accomplished: String(values.accomplished || '').trim().slice(0, 1200),
      quantityAdded,
      quantityAfter: completedQuantity,
      targetUnit: current.targetUnit || '',
      durationAdded,
      durationAfter: actualDurationMinutes,
      percentRecorded: targetType === 'percentage' ? percentInput : null,
      achievementAfter: achievement,
      difficulty: normalizeRating(values.difficulty),
      focus: normalizeRating(values.focus),
      needsRevision: Boolean(values.needsRevision),
      notes: String(values.notes || '').trim().slice(0, 1600),
      statusBefore: taskStatus(current),
      statusAfter: nextStatus,
      createdAt: serverTimestamp(),
    };
    transaction.update(ref, {
      targetType,
      targetQuantity,
      completedQuantity,
      actualDurationMinutes,
      completionPercent,
      taskStatus: nextStatus,
      status: nextStatus === 'Completed' ? 'completed' : 'pending',
      completedAt: nextCompletionTimestamp(previousStatus, nextStatus, current.completedAt, serverTimestamp),
      lastProgressHistoryId: historyRef.id,
      updatedAt: serverTimestamp(),
    });
    transaction.set(historyRef, entry);
    savedRecord = { ...next, achievement, historyEntry: entry };
  });

  if (values.needsRevision && savedRecord.subjectId && savedRecord.chapterId && savedRecord.topicId) {
    try {
      const subjectStore = await import('./subjectStore.js');
      const subject = await subjectStore.getSubjectDetails(uid, savedRecord.subjectId);
      const chapter = subject?.chapters?.find((item) => item.id === savedRecord.chapterId);
      const topic = chapter?.topics?.find((item) => item.id === savedRecord.topicId);
      if (topic && topic.status !== 'Needs Revision') {
        await subjectStore.updateTopic(uid, savedRecord.subjectId, savedRecord.chapterId, savedRecord.topicId, { ...topic, status: 'Needs Revision' });
      }
    } catch (error) {
      savedRecord.revisionUpdateError = error?.message || 'The topic revision status could not be updated.';
    }
  }
  return savedRecord;
}

export async function getTaskProgressHistory(uid, planId) {
  const snapshot = await getDocs(collection(planPath(uid, planId), 'progressHistory'));
  return snapshot.docs.map(fromSnapshot).sort((a, b) => timestampMillis(a.createdAt) - timestampMillis(b.createdAt));
}

export async function splitTask(uid, plan, values) {
  const childId = await createTask(uid, {
    ...plan,
    ...values,
    subjectId: plan.subjectId || '',
    subjectName: plan.subjectName || '',
    subjectColor: plan.subjectColor || '#4f8060',
    chapterId: plan.chapterId || '',
    chapterName: plan.chapterName || '',
    topicId: plan.topicId || '',
    topicName: plan.topicName || '',
    parentPlanId: plan.id,
  });
  return childId;
}

export async function deleteStudyPlan(uid, planId) {
  const ref = planPath(uid, planId);
  const history = await getDocs(collection(ref, 'progressHistory'));
  for (let start = 0; start < history.docs.length; start += 450) {
    const batch = writeBatch(db);
    history.docs.slice(start, start + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
  await deleteDoc(ref);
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
    examId: String(values.examId || ''),
    examTitle: String(values.examTitle || '').slice(0, 140),
    scheduledDate: values.scheduledDate,
    startTime: values.startTime,
    endTime: values.endTime,
    durationMinutes,
    priority: priorities.includes(values.priority) ? values.priority : 'Medium',
    deadline: values.deadline || '',
    notes: String(values.notes || '').trim().slice(0, 2000),
    timeZone: values.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    ...(targetTypes.includes(values.targetType) ? {
      targetType: values.targetType,
      targetQuantity: values.targetQuantity === '' || values.targetQuantity == null ? null : finiteNonNegative(values.targetQuantity, 'Planned target'),
      targetUnit: String(values.targetUnit || '').trim().slice(0, 40),
    } : {}),
  };
}

function cleanTask(values) {
  const title = String(values.title || '').trim();
  if (!title) throw new Error('Task title is required.');
  const targetType = targetTypes.includes(values.targetType) ? values.targetType : 'none';
  const targetQuantity = values.targetQuantity === '' || values.targetQuantity == null ? null : finiteNonNegative(values.targetQuantity, 'Planned target');
  if (targetType !== 'none' && (!targetQuantity || targetQuantity <= 0)) throw new Error('Enter a planned target greater than zero.');
  if (targetType === 'percentage' && targetQuantity > 100) throw new Error('A completion target cannot exceed 100%.');
  const targetUnit = targetType === 'duration' ? 'minutes' : targetType === 'quantity' ? String(values.targetUnit || '').trim().slice(0, 40) : '';
  if (targetType === 'quantity' && !targetUnit) throw new Error('Choose a unit for the planned quantity.');
  const scheduledDate = values.scheduledDate || '';
  if (scheduledDate && !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) throw new Error('Choose a valid scheduled date.');
  const deadline = values.deadline || '';
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new Error('Choose a valid deadline.');
  let startTime = values.startTime || '';
  let endTime = values.endTime || '';
  let durationMinutes = Number(values.durationMinutes || 0);
  if (startTime || endTime) {
    if (!scheduledDate) throw new Error('Choose a date before adding a scheduled time.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) throw new Error('Choose valid start and end times.');
    durationMinutes = timeMinutes(endTime) - timeMinutes(startTime);
    if (durationMinutes <= 0 || durationMinutes > 720) throw new Error('End time must be after start time and no more than 12 hours later.');
  } else {
    startTime = '';
    endTime = '';
    durationMinutes = 0;
  }
  const priority = ['Low', 'Medium', 'High'].includes(values.priority) ? values.priority : 'Medium';
  return {
    title: title.slice(0, 120),
    description: String(values.description || '').trim().slice(0, 1200),
    subjectId: values.subjectId || '', subjectName: values.subjectName || '', subjectColor: values.subjectColor || '#4f8060',
    chapterId: values.chapterId || '', chapterName: values.chapterName || '', topicId: values.topicId || '', topicName: values.topicName || '',
    scheduledDate, startTime, endTime, durationMinutes,
    priority, deadline,
    notes: String(values.notes || '').trim().slice(0, 2000),
    timeZone: values.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    targetType, targetQuantity, targetUnit,
    taskStatus: taskStatuses.includes(values.taskStatus) ? values.taskStatus : 'Not Started',
    parentPlanId: values.parentPlanId || '',
  };
}

function timeMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function finiteNonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a non-negative number.`);
  return number;
}

function normalizeRating(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.round(number))) : null;
}

function timestampMillis(value) {
  return typeof value?.toMillis === 'function' ? value.toMillis() : Number(value || 0);
}
