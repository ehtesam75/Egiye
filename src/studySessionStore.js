import {
  Timestamp, collection, doc, getDocs, onSnapshot, runTransaction,
  query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { taskAchievement } from './taskProgress.js';
import { advancePomodoroSnapshot, sessionDurations } from './sessionClock.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

const modes = ['stopwatch', 'countdown', 'pomodoro'];
const interruptionCategories = ['Phone interruption', 'Social media', 'Conversation', 'Unplanned break', 'Other'];

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to access study sessions.');
  return workspaceDataCollection(db, uid, name);
}

function sessionCollection(uid) { return userCollection(uid, 'studySessions'); }
function sessionRef(uid, id) { return doc(sessionCollection(uid), id); }
function currentRef(uid) { return doc(userCollection(uid, 'studySessionState'), 'current'); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function subscribeCurrentStudySession(uid, onSession, onError) {
  let sessionUnsubscribe = () => {};
  // Use null as the uninitialized value so an initial empty pointer still emits
  // onSession(null) and lets Study Mode finish its loading state.
  let currentId = null;
  const stateUnsubscribe = onSnapshot(currentRef(uid), (snapshot) => {
    const nextId = snapshot.data()?.sessionId || '';
    if (nextId === currentId) return;
    currentId = nextId;
    sessionUnsubscribe();
    sessionUnsubscribe = () => {};
    if (!nextId) { onSession(null); return; }
    sessionUnsubscribe = onSnapshot(sessionRef(uid, nextId), (sessionSnapshot) => {
      if (!sessionSnapshot.exists()) { onSession(null); return; }
      onSession(fromSnapshot(sessionSnapshot));
    }, onError);
  }, onError);
  return () => { stateUnsubscribe(); sessionUnsubscribe(); };
}

export function subscribeStudySessions(uid, onSessions, onError) {
  return onSnapshot(sessionCollection(uid), (snapshot) => {
    onSessions(snapshot.docs.map(fromSnapshot).sort((a, b) => Number(b.startedAtMs || 0) - Number(a.startedAtMs || 0)));
  }, onError);
}

export function subscribeStudySessionsInRange(uid, startMs, endMs, onSessions, onError) {
  const sessions = sessionCollection(uid);
  let startedSessions = new Map();
  let endedSessions = new Map();
  let startedReady = false;
  let endedReady = false;
  const emit = () => {
    if (!startedReady || !endedReady) return;
    const merged = new Map([...endedSessions, ...startedSessions]);
    onSessions([...merged.values()].sort((a, b) => Number(b.startedAtMs || 0) - Number(a.startedAtMs || 0)));
  };
  const startedQuery = query(sessions, where('startedAtMs', '>=', startMs), where('startedAtMs', '<', endMs));
  const endedQuery = query(sessions, where('endedAtMs', '>=', startMs), where('endedAtMs', '<', endMs));
  const stopStarted = onSnapshot(startedQuery, (snapshot) => {
    startedSessions = new Map(snapshot.docs.map((item) => [item.id, fromSnapshot(item)]));
    startedReady = true;
    emit();
  }, onError);
  const stopEnded = onSnapshot(endedQuery, (snapshot) => {
    endedSessions = new Map(snapshot.docs.map((item) => [item.id, fromSnapshot(item)]));
    endedReady = true;
    emit();
  }, onError);
  return () => { stopStarted(); stopEnded(); };
}

export async function getStudySessions(uid) {
  const snapshot = await getDocs(sessionCollection(uid));
  return snapshot.docs.map(fromSnapshot).sort((a, b) => Number(b.startedAtMs || 0) - Number(a.startedAtMs || 0));
}

export async function startStudySession(uid, values) {
  const timerMode = modes.includes(values.timerMode) ? values.timerMode : 'stopwatch';
  const timerSettings = cleanTimerSettings(values.timerSettings || {});
  const nowMs = Date.now();
  const sessions = sessionCollection(uid);
  const createdRef = doc(sessions);
  const activeRef = currentRef(uid);
  const initialPhaseSeconds = timerMode === 'pomodoro' ? timerSettings.studyMinutes * 60 : null;
  const targetStudySeconds = timerMode === 'countdown' ? timerSettings.countdownMinutes * 60 : null;
  const record = {
    status: 'active',
    timerMode,
    phase: 'study',
    phaseStartedAtMs: nowMs,
    phaseDurationSeconds: initialPhaseSeconds,
    phaseTotalSeconds: initialPhaseSeconds,
    phaseElapsedSeconds: 0,
    pausedRemainingSeconds: null,
    targetStudySeconds,
    timerSettings,
    cycle: 1,
    completedStudyCycles: 0,
    breakKind: '',
    startedAt: Timestamp.fromMillis(nowMs),
    startedAtMs: nowMs,
    endedAt: null,
    endedAtMs: null,
    segments: [],
    interruptions: [],
    subjectId: String(values.subjectId || ''),
    subjectName: String(values.subjectName || ''),
    subjectColor: String(values.subjectColor || '#4f8060'),
    chapterId: String(values.chapterId || ''),
    chapterName: String(values.chapterName || ''),
    topicId: String(values.topicId || ''),
    topicName: String(values.topicName || ''),
    studyPlanId: String(values.studyPlanId || ''),
    taskTitle: String(values.taskTitle || ''),
    sessionNotesDraft: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await runTransaction(db, async (transaction) => {
    const pointer = await transaction.get(activeRef);
    const existingId = pointer.data()?.sessionId;
    if (existingId) {
      const existing = await transaction.get(sessionRef(uid, existingId));
      if (existing.exists() && ['active', 'paused'].includes(existing.data().status)) {
        throw new Error('There is already an active or paused study session. Resume or finish it first.');
      }
    }
    transaction.set(createdRef, record);
    transaction.set(activeRef, { sessionId: createdRef.id, updatedAt: serverTimestamp() });
  });
  return createdRef.id;
}

export async function pauseStudySession(uid, id) {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => {
    if (current.status !== 'active') throw new Error('This session is not running.');
    const next = advancePomodoroSnapshot(current, nowMs);
    const elapsed = Math.max(0, (nowMs - Number(next.phaseStartedAtMs || nowMs)) / 1000);
    const hasPhaseCountdown = next.phase === 'break' || next.timerMode === 'pomodoro';
    const remaining = hasPhaseCountdown
      ? Math.max(0, Number(next.phaseDurationSeconds || 0) - elapsed)
      : null;
    if (Number(next.phaseStartedAtMs) > 0 && nowMs > next.phaseStartedAtMs) {
      next.segments.push({ phase: next.phase === 'break' ? 'break' : 'study', startMs: next.phaseStartedAtMs, endMs: nowMs });
    }
    next.status = 'paused';
    next.phaseStartedAtMs = null;
    next.pausedAtMs = nowMs;
    next.pausedRemainingSeconds = remaining;
    if (hasPhaseCountdown) {
      next.phaseElapsedSeconds = Number(next.phaseElapsedSeconds || 0) + elapsed;
      next.phaseDurationSeconds = remaining;
    }
    return next;
  });
}

export async function resumeStudySession(uid, id) {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => {
    if (current.status !== 'paused') throw new Error('This session is not paused.');
    return { ...current, status: 'active', phaseStartedAtMs: nowMs, pausedAtMs: null, pausedRemainingSeconds: null };
  });
}

export async function startStudyBreak(uid, id, kind = 'short') {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => {
    if (current.status !== 'active') throw new Error('Resume the session before starting a break.');
    const next = advancePomodoroSnapshot(current, nowMs);
    if (next.phase === 'break') return next;
    const resumePhaseDurationSeconds = next.timerMode === 'pomodoro'
      ? Math.max(0, Number(next.phaseDurationSeconds || 0) - Math.max(0, (nowMs - Number(next.phaseStartedAtMs || nowMs)) / 1000))
      : null;
    const resumePhaseElapsedSeconds = next.timerMode === 'pomodoro'
      ? Number(next.phaseElapsedSeconds || 0) + Math.max(0, (nowMs - Number(next.phaseStartedAtMs || nowMs)) / 1000)
      : null;
    if (Number(next.phaseStartedAtMs) > 0 && nowMs > next.phaseStartedAtMs) {
      next.segments.push({ phase: 'study', startMs: next.phaseStartedAtMs, endMs: nowMs });
    }
    const breakKind = ['short', 'long'].includes(kind) ? kind : 'short';
    const durationMinutes = breakKind === 'long' ? next.timerSettings.longBreakMinutes : next.timerSettings.shortBreakMinutes;
    return {
      ...next,
      phase: 'break', breakKind, phaseStartedAtMs: nowMs,
      phaseDurationSeconds: durationMinutes * 60, phaseTotalSeconds: durationMinutes * 60, phaseElapsedSeconds: 0,
      resumePhaseDurationSeconds, resumePhaseElapsedSeconds,
      resumePhaseTotalSeconds: next.timerMode === 'pomodoro' ? next.phaseTotalSeconds : null,
      pausedRemainingSeconds: null,
    };
  });
}

export async function endStudyBreak(uid, id) {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => {
    if (current.status !== 'active') throw new Error('Resume the session before ending its break.');
    const next = advancePomodoroSnapshot(current, nowMs);
    if (next.phase !== 'break') return next;
    if (Number(next.phaseStartedAtMs) > 0 && nowMs > next.phaseStartedAtMs) {
      next.segments.push({ phase: 'break', startMs: next.phaseStartedAtMs, endMs: nowMs });
    }
    const resumePomodoroPhase = next.timerMode === 'pomodoro' && Number(next.resumePhaseDurationSeconds) > 0;
    return {
      ...next,
      phase: 'study',
      breakKind: '',
      phaseStartedAtMs: nowMs,
      phaseDurationSeconds: resumePomodoroPhase ? next.resumePhaseDurationSeconds : next.timerMode === 'pomodoro' ? next.timerSettings.studyMinutes * 60 : null,
      phaseTotalSeconds: resumePomodoroPhase ? next.resumePhaseTotalSeconds : next.timerMode === 'pomodoro' ? next.timerSettings.studyMinutes * 60 : null,
      phaseElapsedSeconds: resumePomodoroPhase ? next.resumePhaseElapsedSeconds : 0,
      resumePhaseDurationSeconds: null,
      resumePhaseTotalSeconds: null,
      resumePhaseElapsedSeconds: null,
      pausedRemainingSeconds: null,
    };
  });
}

export async function advanceStudySession(uid, id) {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => advancePomodoroSnapshot(current, nowMs));
}

export async function recordStudyInterruption(uid, id, values) {
  const nowMs = Date.now();
  return changeSession(uid, id, (current) => {
    const next = advancePomodoroSnapshot(current, nowMs);
    const category = interruptionCategories.includes(values.category) ? values.category : 'Other';
    const durationMinutes = Number(values.durationMinutes || 0);
    if (!Number.isFinite(durationMinutes) || durationMinutes < 0 || durationMinutes > 720) throw new Error('Interruption duration must be from 0 to 720 minutes.');
    const durationSeconds = durationMinutes * 60;
    const rawStudySeconds = sessionDurations(next, nowMs).studySeconds + (next.interruptions || []).reduce((sum, item) => sum + Number(item.excludedStudySeconds || 0), 0);
    const wasActiveBeforeLogging = next.status === 'active' || (next.status === 'paused' && values.resumeAfterLogging === true);
    const excludedStudySeconds = wasActiveBeforeLogging && next.phase === 'study'
      ? Math.min(durationSeconds, Math.max(0, rawStudySeconds - (next.interruptions || []).reduce((sum, item) => sum + Number(item.excludedStudySeconds || 0), 0)))
      : 0;
    if (next.status === 'paused' && next.timerMode === 'pomodoro' && next.phase === 'study' && excludedStudySeconds > 0) {
      const phaseDurationSeconds = Number(next.phaseDurationSeconds || 0);
      next.phaseDurationSeconds = phaseDurationSeconds + excludedStudySeconds;
      next.phaseTotalSeconds = Number(next.phaseTotalSeconds || phaseDurationSeconds) + excludedStudySeconds;
      if (next.pausedRemainingSeconds != null) next.pausedRemainingSeconds = Number(next.pausedRemainingSeconds) + excludedStudySeconds;
    }
    const interruption = {
      category,
      notes: String(values.notes || '').trim().slice(0, 500),
      durationSeconds,
      excludedStudySeconds,
      atMs: nowMs,
    };
    return { ...next, interruptions: [...(next.interruptions || []), interruption] };
  });
}

export async function updateStudySessionNotes(uid, id, notes) {
  await updateDoc(sessionRef(uid, id), { sessionNotesDraft: String(notes || '').slice(0, 3000), updatedAt: serverTimestamp() });
}

export async function finishStudySession(uid, id, summary = {}) {
  const nowMs = Date.now();
  const sessionDocument = sessionRef(uid, id);
  let finished = null;
  let revisionToUpdate = null;
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(sessionDocument);
    if (!snapshot.exists()) throw new Error('This study session no longer exists.');
    const current = fromSnapshot(snapshot);
    if (current.status === 'completed') { finished = { ...current, alreadyFinished: true }; return; }
    if (!['active', 'paused'].includes(current.status)) throw new Error('This session cannot be finished.');
    const pointerRef = currentRef(uid);
    const pointerSnapshot = await transaction.get(pointerRef);

    let next = advancePomodoroSnapshot(current, nowMs);
    if (current.status === 'active' && Number(next.phaseStartedAtMs) > 0 && nowMs > next.phaseStartedAtMs) {
      next.segments.push({ phase: next.phase === 'break' ? 'break' : 'study', startMs: next.phaseStartedAtMs, endMs: nowMs });
    }
    next = { ...next, status: 'completed', phaseStartedAtMs: null };
    const durations = sessionDurations(next, nowMs);
    if (durations.studySeconds <= 0) throw new Error('Study for at least a moment before saving this session.');
    const cleanSummary = cleanSessionSummary(summary, current);
    const taskId = String(current.studyPlanId || '');
    const linkedTaskRef = taskId ? doc(userCollection(uid, 'studyPlans'), taskId) : null;
    const linkedTaskSnapshot = linkedTaskRef ? await transaction.get(linkedTaskRef) : null;
    let linkedProgress = null;

    if (linkedTaskSnapshot?.exists()) {
      const task = linkedTaskSnapshot.data();
      const taskHistoryRef = doc(collection(linkedTaskRef, 'progressHistory'));
      const progress = updateLinkedTask(task, cleanSummary, durations.studySeconds, id, taskHistoryRef.id);
      transaction.update(linkedTaskRef, {
        ...progress.taskUpdate,
        lastProgressHistoryId: taskHistoryRef.id,
        updatedAt: serverTimestamp(),
      });
      transaction.set(taskHistoryRef, { ...progress.historyEntry, createdAt: serverTimestamp() });
      linkedProgress = { historyId: taskHistoryRef.id, ...progress.reversalData };
      if (cleanSummary.needsRevision && task.subjectId && task.chapterId && task.topicId) {
        revisionToUpdate = { subjectId: task.subjectId, chapterId: task.chapterId, topicId: task.topicId };
      }
    }

    finished = {
      ...next,
      endedAt: Timestamp.fromMillis(nowMs),
      endedAtMs: nowMs,
      actualStudySeconds: durations.studySeconds,
      breakDurationSeconds: durations.breakSeconds,
      interruptionDurationSeconds: durations.interruptionSeconds,
      accomplishment: cleanSummary.accomplishment,
      achievementQuantity: cleanSummary.achievementQuantity,
      achievementUnit: cleanSummary.achievementUnit,
      completionPercent: cleanSummary.completionPercent,
      focusRating: cleanSummary.focusRating,
      difficultyRating: cleanSummary.difficultyRating,
      understandingRating: cleanSummary.understandingRating,
      needsRevision: cleanSummary.needsRevision,
      notes: cleanSummary.notes,
      linkedTaskProgress: linkedProgress,
      taskProgressRecorded: Boolean(linkedProgress),
      finishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const sessionUpdate = { ...finished };
    delete sessionUpdate.id;
    transaction.update(sessionDocument, sessionUpdate);
    if (pointerSnapshot.data()?.sessionId === id) transaction.delete(pointerRef);
  });

  if (revisionToUpdate && finished?.needsRevision) {
    try {
      const subjectStore = await import('./subjectStore.js');
      const subject = await subjectStore.getSubjectDetails(uid, revisionToUpdate.subjectId);
      const chapter = subject?.chapters?.find((item) => item.id === revisionToUpdate.chapterId);
      const topic = chapter?.topics?.find((item) => item.id === revisionToUpdate.topicId);
      if (topic && topic.status !== 'Needs Revision') await subjectStore.updateTopic(uid, revisionToUpdate.subjectId, revisionToUpdate.chapterId, revisionToUpdate.topicId, { ...topic, status: 'Needs Revision' });
    } catch (error) {
      finished.revisionUpdateError = error?.message || 'Session saved, but the topic revision flag could not be updated.';
    }
  }
  return finished;
}

export async function deleteStudySession(uid, id) {
  const targetRef = sessionRef(uid, id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(targetRef);
    if (!snapshot.exists()) return;
    const session = snapshot.data();
    if (['active', 'paused'].includes(session.status)) throw new Error('Finish the active session before deleting it.');
    const link = session.linkedTaskProgress;
    const taskRef = session.studyPlanId ? doc(userCollection(uid, 'studyPlans'), session.studyPlanId) : null;
    const taskSnapshot = taskRef && link ? await transaction.get(taskRef) : null;
    const historyRef = taskRef && link?.historyId ? doc(collection(taskRef, 'progressHistory'), link.historyId) : null;
    const historySnapshot = historyRef && taskSnapshot?.exists() ? await transaction.get(historyRef) : null;
    if (taskSnapshot?.exists() && link) {
      const task = taskSnapshot.data();
      const entry = historySnapshot?.exists() ? historySnapshot.data() : {};
      const isLastProgressEntry = task.lastProgressHistoryId === link.historyId;
      const taskUpdate = {
        actualDurationMinutes: Math.max(0, Number(task.actualDurationMinutes || 0) - Number(link.durationAdded || 0)),
        completedQuantity: Math.max(0, Number(task.completedQuantity || 0) - Number(link.quantityAdded || 0)),
        updatedAt: serverTimestamp(),
      };
      if (isLastProgressEntry) {
        taskUpdate.lastProgressHistoryId = link.lastProgressHistoryIdBefore || '';
        if (link.percentRecorded != null) {
          taskUpdate.completionPercent = Number(link.completionPercentBefore || 0);
          taskUpdate.targetType = link.targetTypeBefore || 'none';
          taskUpdate.targetQuantity = link.targetQuantityBefore ?? null;
        }
      }
      transaction.update(taskRef, taskUpdate);
      if (historySnapshot?.exists()) transaction.delete(historyRef);
    }
    transaction.delete(targetRef);
  });
}

async function changeSession(uid, id, change) {
  const ref = sessionRef(uid, id);
  let changed;
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This study session no longer exists.');
    const current = fromSnapshot(snapshot);
    if (!['active', 'paused'].includes(current.status)) throw new Error('This session is already finished.');
    changed = change(current);
    transaction.update(ref, {
      status: changed.status,
      phase: changed.phase,
      phaseStartedAtMs: changed.phaseStartedAtMs,
      phaseDurationSeconds: changed.phaseDurationSeconds,
      phaseTotalSeconds: changed.phaseTotalSeconds,
      phaseElapsedSeconds: changed.phaseElapsedSeconds,
      resumePhaseDurationSeconds: changed.resumePhaseDurationSeconds ?? null,
      resumePhaseTotalSeconds: changed.resumePhaseTotalSeconds ?? null,
      resumePhaseElapsedSeconds: changed.resumePhaseElapsedSeconds ?? null,
      pausedAtMs: changed.pausedAtMs ?? null,
      pausedRemainingSeconds: changed.pausedRemainingSeconds ?? null,
      cycle: changed.cycle,
      completedStudyCycles: changed.completedStudyCycles,
      breakKind: changed.breakKind || '',
      segments: changed.segments || current.segments || [],
      interruptions: changed.interruptions || current.interruptions || [],
      updatedAt: serverTimestamp(),
    });
  });
  return changed;
}

function cleanTimerSettings(settings) {
  const number = (value, fallback, max) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(1, Math.round(parsed))) : fallback;
  };
  return {
    countdownMinutes: number(settings.countdownMinutes, 25, 720),
    studyMinutes: number(settings.studyMinutes, 25, 180),
    shortBreakMinutes: number(settings.shortBreakMinutes, 5, 60),
    longBreakMinutes: number(settings.longBreakMinutes, 15, 120),
    cyclesBeforeLongBreak: number(settings.cyclesBeforeLongBreak, 4, 12),
  };
}

function cleanSessionSummary(summary, session) {
  const quantity = summary.achievementQuantity === '' || summary.achievementQuantity == null ? null : Number(summary.achievementQuantity);
  if (quantity != null && (!Number.isFinite(quantity) || quantity < 0)) throw new Error('Achievement quantity must be a non-negative number.');
  const percent = summary.completionPercent === '' || summary.completionPercent == null ? null : Number(summary.completionPercent);
  if (percent != null && (!Number.isFinite(percent) || percent < 0 || percent > 100)) throw new Error('Completion percentage must be from 0 to 100.');
  const rating = (value) => { const number = Number(value); return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.round(number))) : null; };
  const linkedUnit = String(summary.achievementUnit || '').trim().slice(0, 40);
  const taskUnit = String(summary.taskUnit || '').trim();
  if (session.studyPlanId && quantity != null && taskUnit && linkedUnit !== taskUnit) throw new Error(`Use the task's saved unit: ${taskUnit}.`);
  return {
    accomplishment: String(summary.accomplishment || '').trim().slice(0, 1200),
    achievementQuantity: quantity,
    achievementUnit: linkedUnit,
    completionPercent: percent,
    focusRating: rating(summary.focusRating),
    difficultyRating: rating(summary.difficultyRating),
    understandingRating: rating(summary.understandingRating),
    needsRevision: Boolean(summary.needsRevision),
    notes: String(summary.notes || '').trim().slice(0, 2000),
  };
}

function updateLinkedTask(task, summary, studySeconds, sessionId, historyId) {
  const durationAdded = Math.round(studySeconds / 60 * 100) / 100;
  const quantityAdded = task.targetType === 'quantity' ? Number(summary.achievementQuantity || 0) : 0;
  const targetTypeBefore = task.targetType || 'none';
  const targetQuantityBefore = task.targetQuantity ?? null;
  let targetType = targetTypeBefore;
  let targetQuantity = task.targetQuantity ?? null;
  let completionPercent = Number(task.completionPercent || 0);
  if (targetType === 'percentage' && summary.completionPercent != null) completionPercent = summary.completionPercent;
  if (targetType === 'none' && summary.completionPercent != null) {
    targetType = 'percentage';
    targetQuantity = 100;
    completionPercent = summary.completionPercent;
  }
  const completedQuantity = Number(task.completedQuantity || 0) + quantityAdded;
  const actualDurationMinutes = Number(task.actualDurationMinutes || 0) + durationAdded;
  const next = { ...task, targetType, targetQuantity, completionPercent, completedQuantity, actualDurationMinutes };
  return {
    taskUpdate: { targetType, targetQuantity, completionPercent, completedQuantity, actualDurationMinutes },
    historyEntry: {
      type: 'progress', source: 'studySession', studySessionId: sessionId,
      accomplished: summary.accomplishment, quantityAdded, quantityAfter: completedQuantity,
      targetUnit: task.targetUnit || '', durationAdded, durationAfter: actualDurationMinutes,
      percentRecorded: summary.completionPercent,
      completionPercentBefore: Number(task.completionPercent || 0), completionPercentAfter: completionPercent,
      targetTypeBefore, targetQuantityBefore,
      achievementAfter: taskAchievement(next),
      difficulty: summary.difficultyRating, focus: summary.focusRating,
      understanding: summary.understandingRating, needsRevision: summary.needsRevision,
      notes: summary.notes, statusBefore: task.taskStatus || 'Not Started', statusAfter: task.taskStatus || 'Not Started',
      lastProgressHistoryIdBefore: task.lastProgressHistoryId || '',
    },
    reversalData: {
      durationAdded, quantityAdded, targetTypeBefore, targetQuantityBefore,
      completionPercentBefore: Number(task.completionPercent || 0),
      percentRecorded: summary.completionPercent,
      lastProgressHistoryIdBefore: task.lastProgressHistoryId || '',
    },
  };
}
