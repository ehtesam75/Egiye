export function advancePomodoroSnapshot(session, nowMs = Date.now()) {
  const next = { ...session, segments: [...(session.segments || [])] };
  if (next.status !== 'active' || next.timerMode !== 'pomodoro') return next;
  let phaseStart = Number(next.phaseStartedAtMs || nowMs);
  let phase = next.phase || 'study';
  let durationSeconds = Number(next.phaseDurationSeconds || 0);
  let phaseTotalSeconds = Number(next.phaseTotalSeconds || durationSeconds);
  let phaseElapsedSeconds = Number(next.phaseElapsedSeconds || 0);
  let completedStudyCycles = Number(next.completedStudyCycles || 0);
  let cycle = Number(next.cycle || 1);
  let breakKind = next.breakKind || '';
  let guard = 0;
  while (durationSeconds > 0 && nowMs >= phaseStart + durationSeconds * 1000 && guard < 10000) {
    const boundary = phaseStart + durationSeconds * 1000;
    next.segments.push({ phase, startMs: phaseStart, endMs: boundary });
    if (phase === 'study') {
      completedStudyCycles += 1;
      const longEvery = Math.max(1, Number(next.timerSettings?.cyclesBeforeLongBreak || 4));
      breakKind = completedStudyCycles % longEvery === 0 ? 'long' : 'short';
      phase = 'break';
      cycle = completedStudyCycles;
      durationSeconds = Number((breakKind === 'long' ? next.timerSettings?.longBreakMinutes : next.timerSettings?.shortBreakMinutes) || 0) * 60;
      phaseTotalSeconds = durationSeconds;
      phaseElapsedSeconds = 0;
    } else {
      breakKind = '';
      if (Number(next.resumePhaseDurationSeconds) > 0) {
        phase = 'study';
        durationSeconds = Number(next.resumePhaseDurationSeconds);
        phaseTotalSeconds = Number(next.resumePhaseTotalSeconds || durationSeconds);
        phaseElapsedSeconds = Number(next.resumePhaseElapsedSeconds || 0);
        next.resumePhaseDurationSeconds = null;
        next.resumePhaseTotalSeconds = null;
        next.resumePhaseElapsedSeconds = null;
      } else {
        phase = 'study';
        cycle = completedStudyCycles + 1;
        durationSeconds = Number(next.timerSettings?.studyMinutes || 25) * 60;
        phaseTotalSeconds = durationSeconds;
        phaseElapsedSeconds = 0;
      }
    }
    phaseStart = boundary;
    guard += 1;
  }
  next.phase = phase;
  next.phaseStartedAtMs = phaseStart;
  next.phaseDurationSeconds = durationSeconds;
  next.phaseTotalSeconds = phaseTotalSeconds;
  next.phaseElapsedSeconds = phaseElapsedSeconds;
  next.completedStudyCycles = completedStudyCycles;
  next.cycle = cycle;
  next.breakKind = breakKind;
  return next;
}

export function sessionSegments(session, nowMs = Date.now()) {
  const clock = advancePomodoroSnapshot(session, nowMs);
  const segments = [...(clock.segments || [])];
  if (clock.status === 'active' && Number(clock.phaseStartedAtMs) > 0 && nowMs > clock.phaseStartedAtMs) {
    segments.push({ phase: clock.phase === 'break' ? 'break' : 'study', startMs: clock.phaseStartedAtMs, endMs: nowMs });
  }
  return segments;
}

export function sessionDurations(session, nowMs = Date.now()) {
  const segments = sessionSegments(session, nowMs);
  const rawStudySeconds = sumSegments(segments, 'study');
  const breakSeconds = sumSegments(segments, 'break');
  const interruptions = Array.isArray(session.interruptions) ? session.interruptions : [];
  const interruptionSeconds = interruptions.reduce((total, item) => total + Math.max(0, Number(item.durationSeconds || 0)), 0);
  const excludedStudySeconds = interruptions.reduce((total, item) => total + Math.max(0, Number(item.excludedStudySeconds || 0)), 0);
  return {
    studySeconds: Math.max(0, rawStudySeconds - excludedStudySeconds),
    breakSeconds,
    interruptionSeconds,
    segments,
  };
}

export function sessionDurationsByDate(session, nowMs = Date.now()) {
  const totals = new Map();
  const add = (dateKey, field, seconds) => {
    const previous = totals.get(dateKey) || { studySeconds: 0, breakSeconds: 0 };
    totals.set(dateKey, { ...previous, [field]: previous[field] + seconds });
  };
  const interruptions = (session.interruptions || [])
    .map((item) => ({ ...item, atMs: Number(item.atMs || nowMs) }))
    .sort((a, b) => a.atMs - b.atMs);
  const interruptionTimes = interruptions.map((item) => item.atMs);
  const studyChunks = [];
  for (const segment of sessionSegments(session, nowMs)) {
    let cursor = Number(segment.startMs || 0);
    const end = Number(segment.endMs || 0);
    while (cursor < end) {
      const date = new Date(cursor);
      const nextDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
      const dayEnd = Math.min(end, nextDay);
      const boundaries = [cursor, dayEnd, ...interruptionTimes.filter((atMs) => atMs > cursor && atMs < dayEnd)].sort((a, b) => a - b);
      for (let index = 0; index < boundaries.length - 1; index += 1) {
        const chunkStart = boundaries[index];
        const chunkEnd = boundaries[index + 1];
        const seconds = (chunkEnd - chunkStart) / 1000;
        if (segment.phase === 'break') add(localDateKey(new Date(chunkStart)), 'breakSeconds', seconds);
        else {
          const chunk = { startMs: chunkStart, endMs: chunkEnd, dateKey: localDateKey(new Date(chunkStart)), remainingSeconds: seconds };
          studyChunks.push(chunk);
          add(chunk.dateKey, 'studySeconds', seconds);
        }
      }
      cursor = dayEnd;
    }
  }
  for (const interruption of interruptions) {
    let secondsLeft = Math.max(0, Number(interruption.excludedStudySeconds || 0));
    for (let index = studyChunks.length - 1; index >= 0 && secondsLeft > 0; index -= 1) {
      const chunk = studyChunks[index];
      if (chunk.endMs > interruption.atMs || chunk.remainingSeconds <= 0) continue;
      const removed = Math.min(chunk.remainingSeconds, secondsLeft);
      chunk.remainingSeconds -= removed;
      secondsLeft -= removed;
      const current = totals.get(chunk.dateKey);
      current.studySeconds = Math.max(0, current.studySeconds - removed);
    }
  }
  return totals;
}

export function sessionTimerValue(session, nowMs = Date.now()) {
  const clock = advancePomodoroSnapshot(session, nowMs);
  const durations = sessionDurations(session, nowMs);
  if (clock.phase === 'break') {
    if (clock.status !== 'active') return Number(clock.pausedRemainingSeconds ?? clock.phaseDurationSeconds ?? 0);
    const elapsed = Math.max(0, (nowMs - Number(clock.phaseStartedAtMs || nowMs)) / 1000);
    return Math.max(0, Number(clock.phaseDurationSeconds || 0) - elapsed);
  }
  if (clock.timerMode === 'countdown') {
    return Math.max(0, Number(clock.targetStudySeconds || 0) - durations.studySeconds);
  }
  if (clock.timerMode === 'pomodoro') {
    if (clock.status !== 'active') return Number(clock.pausedRemainingSeconds ?? clock.phaseDurationSeconds ?? 0);
    const elapsed = Math.max(0, (nowMs - Number(clock.phaseStartedAtMs || nowMs)) / 1000);
    return Math.max(0, Number(clock.phaseDurationSeconds || 0) - elapsed);
  }
  return durations.studySeconds;
}

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function sumSegments(segments, phase) {
  return segments.reduce((total, item) => total + (item.phase === phase ? Math.max(0, Number(item.endMs) - Number(item.startMs)) / 1000 : 0), 0);
}
