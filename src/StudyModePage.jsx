import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowRight, BookOpen, Check, ChevronRight, Clock3, Coffee,
  FileText, Flag, LoaderCircle, Pause, Play, RotateCcw, SkipForward, Sparkles, Target, Timer,
  Trash2, X,
} from 'lucide-react';
import { sessionDurations, sessionTimerValue, localDateKey } from './sessionClock.js';
import './studyMode.css';

const timerModes = [
  { id: 'stopwatch', title: 'Stopwatch', detail: 'Count study time as you go.', icon: Clock3 },
  { id: 'countdown', title: 'Countdown', detail: 'Set a study duration.', icon: Timer },
  { id: 'pomodoro', title: 'Pomodoro', detail: 'Alternate study and breaks.', icon: RotateCcw },
];
const interruptionCategories = ['Phone interruption', 'Social media', 'Conversation', 'Unplanned break', 'Other'];

export default function StudyModePage({ user, selectedTaskId = '' }) {
  const [session, setSession] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [plans, setPlans] = useState([]);
  const [plansReady, setPlansReady] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [notesDraft, setNotesDraft] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [interruptionOpen, setInterruptionOpen] = useState(false);
  const [historyDate, setHistoryDate] = useState('');
  const [historySubject, setHistorySubject] = useState('all');
  const advancing = useRef(false);
  const notifiedCountdown = useRef('');
  const resumeAfterInterruption = useRef(false);
  const [setup, setSetup] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      timerMode: 'stopwatch', subjectId: params.get('subject') || '', chapterId: params.get('chapter') || '', topicId: params.get('topic') || '', studyPlanId: '',
      countdownMinutes: 25, studyMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4,
    };
  });

  useEffect(() => {
    let active = true;
    let stopCurrent = () => {};
    let stopSessions = () => {};
    let stopSubjects = () => {};
    let stopPlans = () => {};
    import('./studySessionStore.js').then((store) => {
      if (!active) return;
      stopCurrent = store.subscribeCurrentStudySession(user.uid, (item) => {
        if (!active) return;
        setSession(item);
        if (item?.id) setNotesDraft(item.sessionNotesDraft || '');
        if (!item) setSummaryOpen(false);
        setReady(true);
        setError('');
      }, (loadError) => { if (active) { setError(describeLoadError(loadError)); setReady(true); } });
      stopSessions = store.subscribeStudySessions(user.uid, (items) => { if (active) setSessions(items); }, (loadError) => { if (active) setError(describeLoadError(loadError)); });
    }).catch((loadError) => { if (active) { setError(loadError?.message || 'Study sessions could not be loaded.'); setReady(true); } });
    import('./subjectStore.js').then(({ subscribeSubjects, getSubjectDetails }) => {
      if (!active) return;
      stopSubjects = subscribeSubjects(user.uid, async (items) => {
        const available = items.filter((item) => item.status !== 'archived');
        setSubjects(available);
        try {
          const records = await Promise.all(available.map((subject) => getSubjectDetails(user.uid, subject.id)));
          if (active) setSubjectDetails(Object.fromEntries(records.filter(Boolean).map((item) => [item.id, item])));
        } catch { /* The timer remains available for independent sessions. */ }
      }, () => { if (active) setSubjects([]); });
    }).catch(() => { if (active) setSubjects([]); });
    import('./studyPlanStore.js').then(({ subscribeStudyPlans }) => {
      if (!active) return;
      stopPlans = subscribeStudyPlans(user.uid, (items) => { if (active) { setPlans(items); setPlansReady(true); } }, (loadError) => {
        if (active) {
          setPlansReady(true);
          setFeedback(loadError?.message || 'Scheduled tasks could not be loaded. You can still start an independent session.');
        }
      });
    }).catch((loadError) => {
      if (active) {
        setPlansReady(true);
        setFeedback(loadError?.message || 'Scheduled tasks could not be loaded. You can still start an independent session.');
      }
    });
    return () => { active = false; stopCurrent(); stopSessions(); stopSubjects(); stopPlans(); };
  }, [user.uid]);

  useEffect(() => {
    if (!session || session.status !== 'active') return undefined;
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [session?.id, session?.status]);

  useEffect(() => {
    if (!session || session.status !== 'active' || session.timerMode !== 'pomodoro' || !session.phaseDurationSeconds) return;
    if (nowMs < Number(session.phaseStartedAtMs || 0) + Number(session.phaseDurationSeconds) * 1000 || advancing.current) return;
    advancing.current = true;
    import('./studySessionStore.js').then(({ advanceStudySession }) => advanceStudySession(user.uid, session.id))
      .catch((advanceError) => setFeedback(advanceError?.message || 'The Pomodoro phase could not advance.'))
      .finally(() => { advancing.current = false; });
  }, [nowMs, session, user.uid]);

  useEffect(() => {
    if (!session || session.status !== 'active' || session.timerMode !== 'countdown' || !session.targetStudySeconds) return;
    const remaining = sessionTimerValue(session, nowMs);
    if (remaining > 0 || notifiedCountdown.current === session.id) return;
    notifiedCountdown.current = session.id;
    setFeedback('Countdown finished. You can keep studying or finish and save the session.');
  }, [nowMs, session]);

  useEffect(() => {
    if (!session || !['active', 'paused'].includes(session.status) || notesDraft === (session.sessionNotesDraft || '')) return undefined;
    const timeout = window.setTimeout(() => {
      import('./studySessionStore.js').then(({ updateStudySessionNotes }) => updateStudySessionNotes(user.uid, session.id, notesDraft))
        .catch((saveError) => setFeedback(saveError?.message || 'Quick notes could not be saved.'));
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [notesDraft, session?.id, session?.sessionNotesDraft, session?.status, user.uid]);

  const taskOptions = plans;
  const selectedSetupTask = taskOptions.find((item) => item.id === setup.studyPlanId);
  const chapters = subjectDetails[setup.subjectId]?.chapters || [];
  const selectedChapter = chapters.find((item) => item.id === setup.chapterId);
  const topics = selectedChapter?.topics || [];
  const history = useMemo(() => sessions.filter((item) => item.status === 'completed'
    && (!historyDate || localDateKey(new Date(Number(item.startedAtMs || 0))) === historyDate)
    && (historySubject === 'all' || item.subjectId === historySubject)), [sessions, historyDate, historySubject]);
  const currentDurations = session ? sessionDurations(session, nowMs) : { studySeconds: 0, breakSeconds: 0, interruptionSeconds: 0 };
  const timerValue = session ? sessionTimerValue(session, nowMs) : 0;
  const countdownFinished = session?.timerMode === 'countdown' && session.status === 'active' && timerValue <= 0;
  const phaseTitle = !session ? '' : session.phase === 'break'
    ? `${session.breakKind === 'long' ? 'Long' : 'Short'} break`
    : session.timerMode === 'pomodoro' ? `Study cycle ${session.cycle || 1}` : 'Study session';

  useEffect(() => {
    if (!selectedTaskId) return;
    const task = taskOptions.find((item) => item.id === selectedTaskId);
    if (!task) return;
    setSetup((current) => current.studyPlanId === task.id ? current : {
      ...current, studyPlanId: task.id, subjectId: task.subjectId || '',
      chapterId: task.chapterId || '', topicId: task.topicId || '',
    });
  }, [selectedTaskId, taskOptions]);

  const updateSetup = (field, value) => setSetup((current) => ({ ...current, [field]: value }));
  const chooseTask = (id) => {
    const task = taskOptions.find((item) => item.id === id);
    setSetup((current) => ({
      ...current,
      studyPlanId: id,
      subjectId: task?.subjectId || current.subjectId,
      chapterId: task?.chapterId || '',
      topicId: task?.topicId || '',
    }));
  };
  const chooseSubject = (id) => setSetup((current) => ({ ...current, subjectId: id, chapterId: '', topicId: '', studyPlanId: '' }));

  const startSession = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      const { startStudySession } = await import('./studySessionStore.js');
      await startStudySession(user.uid, {
        timerMode: setup.timerMode,
        timerSettings: setup,
        subjectId: selectedSetupTask?.subjectId || setup.subjectId,
        subjectName: selectedSetupTask?.subjectName || subjects.find((item) => item.id === setup.subjectId)?.name || '',
        subjectColor: selectedSetupTask?.subjectColor || subjects.find((item) => item.id === setup.subjectId)?.color || '#4f8060',
        chapterId: selectedSetupTask?.chapterId || setup.chapterId,
        chapterName: selectedSetupTask?.chapterName || selectedChapter?.name || '',
        topicId: selectedSetupTask?.topicId || setup.topicId,
        topicName: selectedSetupTask?.topicName || topics.find((item) => item.id === setup.topicId)?.name || '',
        studyPlanId: selectedSetupTask?.id || '',
        taskTitle: selectedSetupTask?.title || '',
      });
      setFeedback('Study session started. Your time is saved as it runs.');
    } catch (startError) { setFeedback(startError?.message || 'The study session could not be started.'); }
    finally { setBusy(false); }
  };

  const performSessionAction = async (action) => {
    if (!session) return;
    setBusy(true);
    setFeedback('');
    try { await action(user.uid, session.id); }
    catch (actionError) { setFeedback(actionError?.message || 'The session could not be updated.'); }
    finally { setBusy(false); }
  };

  const openInterruptionDialog = async () => {
    if (!session || busy) return;
    const shouldResume = session.status === 'active';
    setBusy(true);
    setFeedback('');
    try {
      if (shouldResume) {
        const { pauseStudySession } = await import('./studySessionStore.js');
        setSession(await pauseStudySession(user.uid, session.id));
      }
      resumeAfterInterruption.current = shouldResume;
      setInterruptionOpen(true);
    } catch (pauseError) {
      setFeedback(pauseError?.message || 'Pause the session before logging the interruption.');
    } finally { setBusy(false); }
  };

  const closeInterruptionDialog = async () => {
    setInterruptionOpen(false);
    const shouldResume = resumeAfterInterruption.current;
    resumeAfterInterruption.current = false;
    if (!shouldResume || !session) return;
    await performSessionAction(async (uid, id) => {
      const { resumeStudySession } = await import('./studySessionStore.js');
      const resumed = await resumeStudySession(uid, id);
      setSession(resumed);
    });
  };

  const saveInterruption = async (values) => {
    if (!session) return;
    setBusy(true);
    setFeedback('');
    const shouldResume = resumeAfterInterruption.current;
    try {
      const { recordStudyInterruption, resumeStudySession } = await import('./studySessionStore.js');
      await recordStudyInterruption(user.uid, session.id, { ...values, resumeAfterLogging: shouldResume });
      setInterruptionOpen(false);
      resumeAfterInterruption.current = false;
      if (shouldResume) {
        try {
          setSession(await resumeStudySession(user.uid, session.id));
          setFeedback('Interruption recorded. Its duration was deducted from focused time, and the timer resumed.');
        } catch (resumeError) {
          setFeedback(`Interruption recorded, but the session is still paused: ${resumeError?.message || 'resume it to continue studying.'}`);
        }
      } else {
        setFeedback('Interruption recorded. Its time is excluded from study time when applicable.');
      }
    } catch (interruptionError) { setFeedback(interruptionError?.message || 'The interruption could not be saved.'); }
    finally { setBusy(false); }
  };

  const finishSession = async (summary) => {
    if (!session) return;
    setBusy(true);
    setFeedback('');
    try {
      const { finishStudySession } = await import('./studySessionStore.js');
      const result = await finishStudySession(user.uid, session.id, {
        ...summary,
        taskUnit: selectedActiveTask?.targetUnit || '',
      });
      setSummaryOpen(false);
      setFeedback(result.revisionUpdateError || 'Session saved with its study and break time.');
    } catch (finishError) { setFeedback(finishError?.message || 'The study session could not be saved.'); }
    finally { setBusy(false); }
  };

  const selectedActiveTask = plans.find((item) => item.id === session?.studyPlanId);
  const saveAndCloseSummary = (event) => { event.preventDefault(); finishSession(summaryValues); };
  const [summaryValues, setSummaryValues] = useState(null);

  const openSummary = async () => {
    if (session?.status === 'active') {
      setBusy(true);
      try {
        const { pauseStudySession } = await import('./studySessionStore.js');
        const paused = await pauseStudySession(user.uid, session.id);
        setSession(paused);
      } catch (pauseError) {
        setFeedback(pauseError?.message || 'Pause the session before opening its summary.');
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setSummaryValues({ accomplishment: '', achievementQuantity: '', achievementUnit: selectedActiveTask?.targetUnit || '', completionPercent: '', focusRating: '', difficultyRating: '', understandingRating: '', needsRevision: false, notes: session?.sessionNotesDraft || '' });
    setSummaryOpen(true);
  };

  const resumeFromSummary = async () => {
    setSummaryOpen(false);
    if (session?.status === 'paused') await performSessionAction((uid, id) => import('./studySessionStore.js').then(({ resumeStudySession }) => resumeStudySession(uid, id)));
  };

  const deleteSession = async (item) => {
    const message = item.taskProgressRecorded
      ? `Delete this session and reverse its linked task progress? Other task history will remain.`
      : 'Delete this study session? This cannot be undone.';
    if (!window.confirm(message)) return;
    setBusy(true);
    try {
      const { deleteStudySession } = await import('./studySessionStore.js');
      await deleteStudySession(user.uid, item.id);
      setFeedback('Study session deleted.');
    } catch (deleteError) { setFeedback(deleteError?.message || 'The session could not be deleted.'); }
    finally { setBusy(false); }
  };

  const summaryTask = selectedActiveTask;

  return <div className="study-mode-page">
    <div className="study-mode-heading"><div><span className="study-mode-eyebrow">MAKE TIME FOR LEARNING</span><h1>Study Mode</h1><p>Start a focused session, take breaks, and save what you accomplished.</p></div>{session && <span className={`study-live-pill ${session.status}`}><i />{session.status === 'active' ? 'Session running' : 'Session paused'}</span>}</div>
    {feedback && <div className="study-feedback" role="status"><Check size={16} />{feedback}<button onClick={() => setFeedback('')} aria-label="Dismiss message"><X size={15} /></button></div>}
    {error && <div className="study-load-error"><AlertTriangle size={17} />{error}</div>}

    {!session ? <section className="study-setup panel">
      <div className="study-panel-heading"><div><h2>Start a study session</h2><p>Connect your time to a subject or an existing activity.</p></div><span><Sparkles size={17} /></span></div>
      <form onSubmit={startSession}>
        <label className="study-form-field"><span className="form-field-heading">Scheduled task <span className="optional-label">(optional)</span></span><select value={setup.studyPlanId} onChange={(event) => chooseTask(event.target.value)}><option value="">Independent study session</option>{taskOptions.map((task) => <option key={task.id} value={task.id}>{task.title}{task.subjectName ? ` · ${task.subjectName}` : ''}{task.scheduledDate ? ` · ${task.scheduledDate}` : ''}</option>)}</select></label>
        <div className="study-context-fields"><label className="study-form-field">Subject<select value={setup.subjectId} onChange={(event) => chooseSubject(event.target.value)} disabled={Boolean(selectedSetupTask?.subjectId)}><option value="">No subject selected</option>{selectedSetupTask?.subjectId && !subjects.some((item) => item.id === selectedSetupTask.subjectId) && <option value={selectedSetupTask.subjectId}>{selectedSetupTask.subjectName || 'Linked subject'}</option>}{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label className="study-form-field">Chapter<select value={setup.chapterId} onChange={(event) => { updateSetup('chapterId', event.target.value); updateSetup('topicId', ''); }} disabled={!setup.subjectId || Boolean(selectedSetupTask?.chapterId)}><option value="">No chapter selected</option>{selectedSetupTask?.chapterId && <option value={selectedSetupTask.chapterId}>{selectedSetupTask.chapterName || 'Linked chapter'}</option>}{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select></label><label className="study-form-field">Topic<select value={setup.topicId} onChange={(event) => updateSetup('topicId', event.target.value)} disabled={!setup.chapterId || Boolean(selectedSetupTask?.topicId)}><option value="">No topic selected</option>{selectedSetupTask?.topicId && <option value={selectedSetupTask.topicId}>{selectedSetupTask.topicName || 'Linked topic'}</option>}{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label></div>
        <div className="study-mode-picker" role="radiogroup" aria-label="Timer mode">{timerModes.map((item) => { const Icon = item.icon; return <button type="button" role="radio" aria-checked={setup.timerMode === item.id} className={setup.timerMode === item.id ? 'selected' : ''} key={item.id} onClick={() => updateSetup('timerMode', item.id)}><Icon size={18} /><span><strong>{item.title}</strong><small>{item.detail}</small></span>{setup.timerMode === item.id && <Check size={15} />}</button>; })}</div>
        {setup.timerMode === 'countdown' && <label className="study-form-field study-duration-control">Study duration <span>minutes</span><input type="number" min="1" max="720" value={setup.countdownMinutes} onChange={(event) => updateSetup('countdownMinutes', event.target.value)} /></label>}
        {setup.timerMode === 'pomodoro' && <fieldset className="study-timer-settings"><legend>Pomodoro settings</legend><label>Study minutes<input type="number" min="1" max="180" value={setup.studyMinutes} onChange={(event) => updateSetup('studyMinutes', event.target.value)} /></label><label>Short break<input type="number" min="1" max="60" value={setup.shortBreakMinutes} onChange={(event) => updateSetup('shortBreakMinutes', event.target.value)} /></label><label>Long break<input type="number" min="1" max="120" value={setup.longBreakMinutes} onChange={(event) => updateSetup('longBreakMinutes', event.target.value)} /></label><label>Long break after<input type="number" min="1" max="12" value={setup.cyclesBeforeLongBreak} onChange={(event) => updateSetup('cyclesBeforeLongBreak', event.target.value)} /></label></fieldset>}
        <div className="study-start-row"><p>{selectedTaskId && !plansReady ? 'Loading the linked task…' : 'Timer progress is based on saved timestamps, so refresh and page changes won’t reset it.'}</p><button className="study-primary" type="submit" disabled={busy || !ready || Boolean(selectedTaskId && !plansReady)}>{busy ? <><LoaderCircle size={16} className="auth-spinner" /> Starting…</> : <><Play size={16} fill="currentColor" /> Start studying</>}</button></div>
      </form>
    </section> : <section className={`study-live-session panel ${session.phase === 'break' ? 'on-break' : ''}`}>
      <div className="study-session-context"><span className="study-context-icon">{session.phase === 'break' ? <Coffee size={19} /> : <BookOpen size={19} />}</span><div><span>{phaseTitle}</span><h2>{session.topicName || session.chapterName || session.subjectName || 'Independent study'}</h2><p>{[session.subjectName, session.chapterName, session.topicName].filter(Boolean).join(' · ') || 'No subject selected'}{session.taskTitle ? ` · ${session.taskTitle}` : ''}</p></div><span className="study-mode-tag">{timerModes.find((item) => item.id === session.timerMode)?.title}</span></div>
      {countdownFinished && <div className="study-countdown-finished"><Timer size={16} /><span>Countdown complete. Keep studying or save this session.</span></div>}
      <div className="study-timer-face"><span className="study-timer-caption">{session.phase === 'break' ? `${session.breakKind || 'short'} break` : session.timerMode === 'countdown' ? 'TIME REMAINING' : 'STUDY TIME'}</span><strong>{formatTimer(timerValue)}</strong><span className="study-timer-subline">{session.status === 'paused' ? 'Paused' : session.phase === 'break' ? 'Break time is tracked separately' : `${formatDuration(currentDurations.studySeconds)} focused · ${formatDuration(currentDurations.breakSeconds)} break`}</span></div>
      <SessionProgress session={session} nowMs={nowMs} durations={currentDurations} />
      {session.timerMode === 'pomodoro' && <div className="study-cycle-readout"><span>Cycle <strong>{session.cycle || 1}</strong></span><span>Long break every <strong>{session.timerSettings?.cyclesBeforeLongBreak || 4}</strong> cycles</span></div>}
      <div className="study-controls">{session.status === 'active' ? <button className="study-control-button" onClick={() => performSessionAction((uid, id) => import('./studySessionStore.js').then(({ pauseStudySession }) => pauseStudySession(uid, id)))} disabled={busy}><Pause size={16} fill="currentColor" /> Pause</button> : <button className="study-control-button study-resume-button" onClick={() => performSessionAction((uid, id) => import('./studySessionStore.js').then(({ resumeStudySession }) => resumeStudySession(uid, id)))} disabled={busy}><Play size={16} fill="currentColor" /> Resume</button>}
        {session.status === 'active' && session.phase !== 'break' && <><button className="study-control-button study-secondary-control" onClick={() => performSessionAction((uid, id) => import('./studySessionStore.js').then(({ startStudyBreak }) => startStudyBreak(uid, id, 'short')))} disabled={busy}><Coffee size={16} /> Short break</button><button className="study-control-button study-secondary-control" onClick={() => performSessionAction((uid, id) => import('./studySessionStore.js').then(({ startStudyBreak }) => startStudyBreak(uid, id, 'long')))} disabled={busy}><Coffee size={16} /> Long break</button></>}
        {session.status === 'active' && session.phase === 'break' && <button className="study-control-button study-secondary-control" onClick={() => performSessionAction((uid, id) => import('./studySessionStore.js').then(({ endStudyBreak }) => endStudyBreak(uid, id)))} disabled={busy}><SkipForward size={16} /> End or skip break</button>}
        <button className="study-control-button study-interruption-control" onClick={openInterruptionDialog} disabled={busy}><Flag size={15} /> Log interruption <span>{session.interruptions?.length || 0}</span></button><button className="study-finish-button" onClick={openSummary} disabled={busy}><Check size={16} /> Finish and save</button></div>
      <div className="study-session-tools"><label><span><FileText size={15} /> Quick notes</span><textarea rows="2" maxLength="3000" value={notesDraft} onChange={(event) => setNotesDraft(event.target.value)} onBlur={() => { import('./studySessionStore.js').then(({ updateStudySessionNotes }) => updateStudySessionNotes(user.uid, session.id, notesDraft)).catch(() => {}); }} placeholder="Capture a thought without leaving the timer" /></label><div className="study-distraction-summary"><span><AlertTriangle size={15} /> Interruptions</span><strong>{session.interruptions?.length || 0}</strong><small>{formatDuration(currentDurations.interruptionSeconds)} recorded{currentDurations.interruptionSeconds ? ' · excluded from study time' : ''}</small>{Boolean(session.interruptions?.length) && <ul>{session.interruptions.slice(-3).reverse().map((item, index) => <li key={`${item.atMs}-${index}`}>{item.category}{item.notes ? ` · ${item.notes}` : ''}</li>)}</ul>}</div></div>
      {selectedActiveTask && <a className="study-linked-task" href={`/tasks?task=${encodeURIComponent(selectedActiveTask.id)}`}><Target size={15} /> Linked task: {selectedActiveTask.title} <ChevronRight size={14} /></a>}
    </section>}

    <section className="study-history panel"><div className="study-history-heading"><div><h2>Study session history</h2><p>Actual study time excludes recorded breaks and interruptions.</p></div><span><Clock3 size={17} /></span></div><div className="study-history-filters"><label>Date<input type="date" value={historyDate} onChange={(event) => setHistoryDate(event.target.value)} /></label><label>Subject<select value={historySubject} onChange={(event) => setHistorySubject(event.target.value)}><option value="all">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><button onClick={() => { setHistoryDate(''); setHistorySubject('all'); }}>Clear filters</button></div>
      {history.length ? <div className="study-history-list">{history.map((item) => <SessionHistoryItem key={item.id} session={item} busy={busy} onDelete={() => deleteSession(item)} />)}</div> : <div className="study-history-empty"><span><Clock3 size={18} /></span><strong>No sessions match these filters</strong><p>Completed sessions will be saved here.</p></div>}
    </section>

    {summaryOpen && session && summaryValues && <SessionSummaryDialog session={session} task={summaryTask} values={summaryValues} setValues={setSummaryValues} saving={busy} onClose={resumeFromSummary} onSubmit={saveAndCloseSummary} />}
    {interruptionOpen && session && <InterruptionDialog saving={busy} onClose={closeInterruptionDialog} onSave={saveInterruption} />}
  </div>;
}

function SessionProgress({ session, nowMs, durations }) {
  let percent = 0;
  let label = `${formatDuration(durations.studySeconds)} total study time`;
  if (session.timerMode === 'countdown') {
    percent = Number(session.targetStudySeconds) ? Math.min(100, durations.studySeconds / Number(session.targetStudySeconds) * 100) : 0;
    label = `${formatDuration(durations.studySeconds)} of ${formatDuration(session.targetStudySeconds)} study target`;
  } else if (session.timerMode === 'pomodoro') {
    const length = Math.max(1, Number(session.phaseTotalSeconds || session.phaseDurationSeconds || 1));
    const elapsed = Number(session.phaseElapsedSeconds || 0) + (session.status === 'active' ? Math.max(0, (nowMs - Number(session.phaseStartedAtMs || nowMs)) / 1000) : 0);
    percent = Math.min(100, elapsed / length * 100);
    label = `${session.phase === 'break' ? 'Break' : 'Cycle'} progress`;
  }
  return <div className="study-progress"><div><span>Session progress</span><small>{label}</small></div><i><em style={{ width: `${percent}%` }} /></i></div>;
}

function SessionHistoryItem({ session, busy, onDelete }) {
  const durations = sessionDurations(session, Number(session.endedAtMs || session.startedAtMs));
  const start = new Date(Number(session.startedAtMs || 0));
  return <article className="study-history-item"><div className="study-history-item-main"><span className="study-history-mark"><BookOpen size={16} /></span><div className="study-history-item-copy"><strong>{session.topicName || session.subjectName || 'Independent study'}</strong><small>{[session.subjectName, session.chapterName, session.topicName].filter(Boolean).join(' · ') || 'No subject selected'}{session.taskTitle ? ` · ${session.taskTitle}` : ''}</small></div><span className="study-history-mode">{session.timerMode}</span><button className="study-delete-session" onClick={onDelete} disabled={busy} aria-label="Delete session"><Trash2 size={15} /></button></div><div className="study-history-metrics"><span><Clock3 size={14} />{formatDuration(session.actualStudySeconds ?? durations.studySeconds)} study</span><span><Coffee size={14} />{formatDuration(session.breakDurationSeconds ?? durations.breakSeconds)} break</span><span>{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(start)}</span>{session.interruptions?.length > 0 && <><span>{session.interruptions.length} interruption{session.interruptions.length === 1 ? '' : 's'}</span><span>{formatDuration(session.interruptionDurationSeconds || 0)} interruption time</span></>}</div><details className="study-history-details"><summary>View session details <ChevronRight size={14} /></summary><div className="study-history-detail-copy">{session.accomplishment && <p><strong>Accomplished:</strong> {session.accomplishment}</p>}{session.achievementQuantity != null && <p><strong>Work completed:</strong> {session.achievementQuantity} {session.achievementUnit}</p>}{session.completionPercent != null && <p><strong>Completion:</strong> {session.completionPercent}%</p>}{session.focusRating != null && <p><strong>Focus:</strong> {session.focusRating}/5</p>}{session.difficultyRating != null && <p><strong>Difficulty:</strong> {session.difficultyRating}/5</p>}{session.understandingRating != null && <p><strong>Understanding:</strong> {session.understandingRating}/5</p>}{session.needsRevision && <p><strong>Revision:</strong> this topic needs revision</p>}{session.interruptions?.map((item, index) => <p key={`${item.atMs}-${index}`}><strong>Interruption:</strong> {item.category}{item.durationSeconds ? ` · ${formatDuration(item.durationSeconds)}` : ''}{item.notes ? ` · ${item.notes}` : ''}</p>)}{session.notes && <p><strong>Notes:</strong> {session.notes}</p>}{session.studyPlanId && <a href={`/tasks?task=${encodeURIComponent(session.studyPlanId)}`}>Open linked task <ArrowRight size={14} /></a>}</div></details></article>;
}

function SessionSummaryDialog({ session, task, values, setValues, saving, onClose, onSubmit }) {
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value }));
  const durations = sessionDurations(session);
  const hasTaskQuantity = task?.targetType === 'quantity';
  const showGenericMeasure = !task;
  return <StudyDialog title="Finish study session" onClose={saving ? () => {} : onClose}>
    <form className="study-form" onSubmit={onSubmit}>
      <div className="study-summary-duration"><div><span>Actual study time</span><strong>{formatDuration(durations.studySeconds)}</strong></div><div><span>Break time</span><strong>{formatDuration(durations.breakSeconds)}</strong></div></div>
      <div className="study-summary-context"><BookOpen size={16} /><span>{session.subjectName || 'Independent study'}{session.topicName ? ` · ${session.topicName}` : ''}{session.taskTitle ? ` · ${session.taskTitle}` : ''}</span></div>
      <label>What did you accomplish?<textarea rows="3" maxLength="1200" value={values.accomplishment} onChange={(event) => update('accomplishment', event.target.value)} placeholder="A few words about what you studied" /></label>
      {(hasTaskQuantity || showGenericMeasure) && <div className="study-form-row"><label><span className="form-field-heading">{hasTaskQuantity ? `Additional ${task.targetUnit} completed` : 'Work completed'} <span className="optional-label">(optional)</span></span><input type="number" min="0" step="any" value={values.achievementQuantity} onChange={(event) => update('achievementQuantity', event.target.value)} /></label>{showGenericMeasure && <label><span className="form-field-heading">Unit <span className="optional-label">(optional)</span></span><input maxLength="40" value={values.achievementUnit} onChange={(event) => update('achievementUnit', event.target.value)} placeholder="Pages, exercises…" /></label>}</div>}
      {(!task || ['none', 'percentage'].includes(task.targetType || 'none')) && <label><span className="form-field-heading">Completion percentage <span className="optional-label">(optional · total progress snapshot)</span></span><input type="number" min="0" max="100" step="1" value={values.completionPercent} onChange={(event) => update('completionPercent', event.target.value)} placeholder="0–100" /></label>}
      <div className="study-form-row"><RatingField title="Focus" value={values.focusRating} onChange={(value) => update('focusRating', value)} /><RatingField title="Difficulty" value={values.difficultyRating} onChange={(value) => update('difficultyRating', value)} /><RatingField title="Understanding" value={values.understandingRating} onChange={(value) => update('understandingRating', value)} /></div>
      {session.topicId && <label className="study-check-field"><input type="checkbox" checked={values.needsRevision} onChange={(event) => update('needsRevision', event.target.checked)} />Flag this topic for revision</label>}
      <label><span className="form-field-heading">Session notes <span className="optional-label">(optional)</span></span><textarea rows="3" maxLength="2000" value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Optional notes" /></label>
      <p className="study-no-auto-complete">Saving this session records actual time. It does not automatically complete the linked task.</p>
      <div className="study-dialog-actions"><button type="button" onClick={onClose} disabled={saving}>Resume session</button><button className="study-primary" disabled={saving}>{saving ? 'Saving…' : 'Save session'}</button></div>
    </form>
  </StudyDialog>;
}

function RatingField({ title, value, onChange }) {
  return <label><span className="form-field-heading">{title} <span className="optional-label">(optional)</span></span><select value={value} onChange={(event) => onChange(event.target.value)}><option value="">Not rated</option><option value="1">1 · Low</option><option value="2">2</option><option value="3">3 · Average</option><option value="4">4</option><option value="5">5 · High</option></select></label>;
}

function InterruptionDialog({ saving, onClose, onSave }) {
  const [values, setValues] = useState({ category: 'Phone interruption', durationMinutes: '', notes: '' });
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value }));
  const submit = (event) => { event.preventDefault(); onSave(values); };
  return <StudyDialog title="Log an interruption" onClose={saving ? () => {} : onClose}>
    <form className="study-form" onSubmit={submit}><p className="study-modal-description">If you know how long it took, add the time. Interruptions recorded during active study are deducted from actual study time.</p><label>Category<select value={values.category} onChange={(event) => update('category', event.target.value)}>{interruptionCategories.map((item) => <option key={item}>{item}</option>)}</select></label><label><span className="form-field-heading">Interruption duration <span className="optional-label">(optional · minutes)</span></span><input type="number" min="0" max="720" step="1" value={values.durationMinutes} onChange={(event) => update('durationMinutes', event.target.value)} placeholder="Minutes" /></label><label><span className="form-field-heading">Note <span className="optional-label">(optional)</span></span><input maxLength="500" value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="What pulled your attention?" /></label><div className="study-dialog-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="study-primary" disabled={saving}>{saving ? 'Saving…' : 'Save interruption'}</button></div></form>
  </StudyDialog>;
}

function StudyDialog({ title, onClose, children }) {
  useEffect(() => { const handler = (event) => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler); }, [onClose]);
  return <div className="study-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="study-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><span className="study-mode-eyebrow">STUDY MODE</span><h2>{title}</h2></div><button onClick={onClose} aria-label="Close dialog"><X size={18} /></button></header>{children}</section></div>;
}

function describeLoadError(error) { return error?.code === 'permission-denied' ? 'Publish the owner-only study session Firestore rules before using Study Mode.' : 'Study session data could not be loaded. Check your connection and try again.'; }
function formatDuration(seconds) { const total = Math.max(0, Math.floor(Number(seconds || 0))); const hours = Math.floor(total / 3600); const minutes = Math.floor((total % 3600) / 60); const remainder = total % 60; if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`; if (minutes) return `${minutes}m ${String(remainder).padStart(2, '0')}s`; return `${remainder}s`; }
function formatTimer(seconds) { const total = Math.max(0, Math.ceil(Number(seconds || 0))); return `${String(Math.floor(total / 3600)).padStart(2, '0')}:${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; }
