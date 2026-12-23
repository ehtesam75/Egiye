import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, BookOpen, CalendarDays,
  BookMarked, Check, Clock3, Download, FileBarChart2, Flag, Flame, GraduationCap, Layers3, LoaderCircle, Printer,
  Target, TrendingUp,
} from 'lucide-react';
import { buildStudyAnalytics, currentMonthRange, currentWeekRange, dateRangeBounds, previousDateRange, previousMonthToDateRange, previousWeekToDateRange, presetDateRange, reportPeriods, analyticsDateKey } from './studyAnalytics.js';
import { goalProgress, habitConsistency, habitDueToday, habitStreak } from './goalHabitLogic.js';
import { subscribeGoals, subscribeHabits, subscribeHabitRecords } from './goalsHabitsStore.js';
import { subscribeSubjects } from './subjectStore.js';
import { subscribeStudyPlans } from './studyPlanStore.js';
import { subscribeStudySessions } from './studySessionStore.js';
import { subscribeFlashcardDecks, subscribeFlashcardReviews, subscribeFlashcards, subscribeRevisionRecords } from './revisionStore.js';
import { examDaysRemaining, examSyllabusProgress, analyzeExamResults } from './examLogic.js';
import { subscribeExamResults, subscribeExams, subscribeExamSyllabus } from './examStore.js';
import { localDateKey, revisionConsistency } from './revisionLogic.js';
import './analytics.css';

export default function AnalyticsPage({ user, profile }) {
  const [period, setPeriod] = useState('last7');
  const [calendarReport, setCalendarReport] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [plans, setPlans] = useState([]);
  const [taskProgressHistory, setTaskProgressHistory] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [rangedSessions, setRangedSessions] = useState([]);
  const [currentSession, setCurrentSession] = useState(null);
  const [plansReady, setPlansReady] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [subjectsReady, setSubjectsReady] = useState(false);
  const [sessionsReady, setSessionsReady] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const todayKey = analyticsDateKey(new Date(nowMs));
  const range = useMemo(() => calendarReport === 'week'
    ? currentWeekRange(todayKey)
    : calendarReport === 'month' ? currentMonthRange(todayKey) : presetDateRange(period, new Date(`${todayKey}T12:00:00`), customStart, customEnd), [period, calendarReport, todayKey, customStart, customEnd]);
  const priorRange = useMemo(() => calendarReport === 'week'
    ? previousWeekToDateRange(todayKey)
    : calendarReport === 'month' ? previousMonthToDateRange(todayKey) : previousDateRange(range), [calendarReport, todayKey, range]);
  const combinedBounds = useMemo(() => dateRangeBounds({ startDate: priorRange.startDate, endDate: range.endDate }), [priorRange.startDate, range.endDate]);
  const historyPlanIds = useMemo(() => plans.filter((plan) => !planIsCancelled(plan) && (planHasProgress(plan)
    || dateInRange(plan.scheduledDate, priorRange, range)
    || dateInRange(plan.deadline, priorRange, range)
    || dateInRange(plan.completedAt, priorRange, range))).map((plan) => plan.id), [plans, priorRange, range]);
  const historyPlanIdsKey = historyPlanIds.join('|');

  useEffect(() => {
    let active = true;
    let stopPlans = () => {};
    let stopSubjects = () => {};
    import('./studyPlanStore.js').then(({ subscribeStudyPlans }) => {
      if (!active) return;
      stopPlans = subscribeStudyPlans(user.uid, (items) => { if (active) { setPlans(items); setPlansReady(true); } }, (error) => {
        if (active) { setLoadError(loadMessage(error, 'Study plans')); setPlansReady(true); }
      });
    }).catch((error) => { if (active) { setLoadError(loadMessage(error, 'Study plans')); setPlansReady(true); } });
    import('./subjectStore.js').then(({ subscribeSubjects, getSubjectDetails }) => {
      if (!active) return;
      stopSubjects = subscribeSubjects(user.uid, async (items) => {
        try {
          const activeSubjects = items.filter((item) => item.status !== 'archived');
          const details = await Promise.all(activeSubjects.map((item) => getSubjectDetails(user.uid, item.id)));
          if (active) { setSubjects(details.filter(Boolean)); setSubjectsReady(true); }
        } catch (error) {
          if (active) { setLoadError(loadMessage(error, 'Subjects and topics')); setSubjectsReady(true); }
        }
      }, (error) => { if (active) { setLoadError(loadMessage(error, 'Subjects and topics')); setSubjectsReady(true); } });
    }).catch((error) => { if (active) { setLoadError(loadMessage(error, 'Subjects and topics')); setSubjectsReady(true); } });
    return () => { active = false; stopPlans(); stopSubjects(); };
  }, [user.uid]);
  useEffect(() => {
    if (!plansReady) return undefined;
    let active = true;
    setHistoryReady(false);
    if (!historyPlanIds.length) {
      setTaskProgressHistory([]);
      setHistoryReady(true);
      return undefined;
    }
    import('./studyPlanStore.js').then(({ getStudyPlanProgressHistoryInRange }) => getStudyPlanProgressHistoryInRange(
      user.uid, historyPlanIds, combinedBounds.startMs, combinedBounds.endMs,
    )).then((records) => {
      if (active) { setTaskProgressHistory(records); setHistoryReady(true); }
    }).catch((error) => {
      if (active) { setLoadError(loadMessage(error, 'Task progress history')); setHistoryReady(true); }
    });
    return () => { active = false; };
  }, [user.uid, plansReady, historyPlanIdsKey, plans, combinedBounds.startMs, combinedBounds.endMs]);

  useEffect(() => {
    let active = true;
    let stopRange = () => {};
    let stopCurrent = () => {};
    setSessionsReady(false);
    import('./studySessionStore.js').then(({ subscribeStudySessionsInRange, subscribeCurrentStudySession }) => {
      if (!active) return;
      stopRange = subscribeStudySessionsInRange(user.uid, combinedBounds.startMs, combinedBounds.endMs, (items) => {
        if (active) { setRangedSessions(items); setSessionsReady(true); }
      }, (error) => { if (active) { setLoadError(loadMessage(error, 'Study sessions')); setSessionsReady(true); } });
      stopCurrent = subscribeCurrentStudySession(user.uid, (item) => { if (active) setCurrentSession(item); }, (error) => {
        if (active) setLoadError(loadMessage(error, 'Current study session'));
      });
    }).catch((error) => { if (active) { setLoadError(loadMessage(error, 'Study sessions')); setSessionsReady(true); } });
    return () => { active = false; stopRange(); stopCurrent(); };
  }, [user.uid, combinedBounds.startMs, combinedBounds.endMs]);

  const sessions = useMemo(() => {
    const records = new Map(rangedSessions.map((item) => [item.id, item]));
    if (currentSession?.id) records.set(currentSession.id, currentSession);
    return [...records.values()];
  }, [rangedSessions, currentSession]);
  const preferences = profile?.preferences || {};
  const dailyTargetHours = Number(preferences.dailyTargetHours || 0);
  const preferredStudyDays = Array.isArray(preferences.studyDays) ? preferences.studyDays : [];
  const analytics = useMemo(() => buildStudyAnalytics({
    plans, sessions, subjects, progressHistory: taskProgressHistory, range, comparisonRange: priorRange, nowMs,
    dailyTargetHours,
    preferredStudyDays,
  }), [plans, sessions, subjects, taskProgressHistory, range, priorRange, nowMs, dailyTargetHours, preferredStudyDays]);
  const loading = !plansReady || !historyReady || !subjectsReady || !sessionsReady;
  const charts = useMemo(() => makeChartBuckets(analytics.reportDays, dailyTargetHours, preferredStudyDays), [analytics.reportDays, dailyTargetHours, preferredStudyDays]);

  const choosePreset = (value) => {
    setCalendarReport('');
    if (value === 'custom' && period !== 'custom') {
      const initial = presetDateRange('last7', new Date(`${todayKey}T12:00:00`));
      setCustomStart(initial.startDate);
      setCustomEnd(initial.endDate);
    }
    setPeriod(value);
  };
  const chooseCalendarReport = (value) => {
    const reportRange = value === 'week' ? currentWeekRange(todayKey) : currentMonthRange(todayKey);
    setCalendarReport(value);
    setCustomStart(reportRange.startDate);
    setCustomEnd(reportRange.endDate);
    setPeriod('custom');
  };
  const changeCustomStart = (value) => { setCalendarReport(''); setCustomStart(value); };
  const changeCustomEnd = (value) => { setCalendarReport(''); setCustomEnd(value); };

  if (loading) return <div className="workspace-page-loading" role="status" aria-live="polite">
    <span className="workspace-page-loading-icon"><LoaderCircle size={22} className="auth-spinner" /></span>
    <span>Loading your saved study and progress records…</span>
  </div>;
  if (loadError) return <div className="analytics-page"><AnalyticsHeading /><div className="analytics-load-error panel"><FileBarChart2 size={20} /><div><strong>Analytics could not load your saved records</strong><p>{loadError}</p><a href="#/dashboard">Return to the dashboard <ArrowRight size={14} /></a></div></div></div>;

  return <div className="analytics-page">
    <AnalyticsHeading />
    <section className="analytics-controls panel">
      <div className="analytics-period-control"><span>Report period</span><div className="analytics-period-tabs" role="tablist" aria-label="Analytics reporting period">{reportPeriods.map((item) => <button type="button" role="tab" aria-selected={period === item.id} className={period === item.id ? 'selected' : ''} key={item.id} onClick={() => choosePreset(item.id)}>{item.label}</button>)}</div></div>
      {period === 'custom' && <div className="analytics-custom-dates"><label>From<input type="date" value={range.startDate} max={range.endDate || undefined} onChange={(event) => changeCustomStart(event.target.value)} /></label><span>to</span><label>Through<input type="date" value={range.endDate} min={range.startDate || undefined} onChange={(event) => changeCustomEnd(event.target.value)} /></label></div>}
      <div className="analytics-control-actions"><span>{formatRange(range.startDate, range.endDate)}</span><button type="button" onClick={() => exportCsv(analytics)}><Download size={15} /> Export CSV</button><button type="button" onClick={() => window.print()}><Printer size={15} /> Print report</button></div>
    </section>

    <section className="analytics-summary-grid" aria-label="Summary metrics">
      <AnalyticsMetric icon={Clock3} label="Actual study time" value={formatDuration(analytics.actualSeconds)} detail="Saved session time, with breaks excluded" />
      <AnalyticsMetric icon={BookOpen} label="Study sessions" value={analytics.sessionCount} detail={`${analytics.studyDays} active study days`} />
      <AnalyticsMetric icon={Check} label="Done this period" value={analytics.completedInPeriod} detail={`${analytics.completedTasks} complete now · ${analytics.dueTaskCount} in range`} />
      <AnalyticsMetric icon={Target} label="Task completion rate" value={formatPercent(analytics.completionRate)} detail="Completed tasks ÷ tasks due in this period" />
      <AnalyticsMetric icon={CalendarDays} label="Daily average" value={formatDuration(analytics.dailyAverageSeconds)} detail="Actual study time across calendar days" />
      <AnalyticsMetric icon={TrendingUp} label="Study target achieved" value={formatPercent(analytics.targetAchievement)} detail={analytics.targetSeconds ? `${formatDuration(analytics.actualSeconds)} of ${formatDuration(analytics.targetSeconds)} preference target` : 'Set a daily target in study preferences'} />
    </section>

    <AnalyticsGoalsHabits user={user} />
    <AnalyticsRevisionSummary user={user} />
    <AnalyticsExaminationSummary user={user} />

    <section className="analytics-comparison panel"><div className="analytics-section-heading"><div><h2>Compared with the previous period</h2><p>{formatRange(analytics.previousRange.startDate, analytics.previousRange.endDate)}</p></div><span><ArrowUpRight size={17} /></span></div><div className="analytics-comparison-grid"><ComparisonMetric label="Actual study time" current={analytics.actualSeconds} previous={analytics.previous.actualSeconds} formatter={formatDuration} /><ComparisonMetric label="Tasks completed" current={analytics.completedInPeriod} previous={analytics.previous.completedInPeriod} formatter={(value) => String(value)} /><ComparisonMetric label="Planned time" current={analytics.plannedMinutes} previous={analytics.previous.plannedMinutes} formatter={formatMinutes} /></div></section>

    <div className="analytics-columns">
      <div className="analytics-column">
      <section className="analytics-section panel analytics-planned-section"><div className="analytics-section-heading"><div><h2>Planned vs actual study time</h2><p>Scheduled calendar minutes compared with saved study-session minutes.</p></div><span><BarChart3 size={18} /></span></div><div className="analytics-time-summary"><div><small>Planned</small><strong>{formatMinutes(analytics.plannedMinutes)}</strong></div><div><small>Actual</small><strong>{formatDuration(analytics.actualSeconds)}</strong></div><div><small>Difference</small><strong className={analytics.differenceMinutes < 0 ? 'analytics-negative' : 'analytics-positive'}>{analytics.plannedMinutes ? `${analytics.differenceMinutes >= 0 ? '+' : '−'}${formatMinutes(Math.abs(analytics.differenceMinutes))}` : 'No planned time'}</strong></div><div><small>Target achieved</small><strong>{formatPercent(analytics.plannedAchievement)}</strong></div></div>
        {analytics.plannedMinutes || analytics.actualSeconds || analytics.progressUpdateCount || analytics.completedInPeriod ? <><div className="analytics-chart-legend"><span><i className="planned" /> Planned</span><span><i className="actual" /> Actual</span><span><i className="daily-target" /> Daily target</span></div><div className="analytics-trend-chart" aria-label="Planned and actual time by day or week">{charts.map((item) => <div className="analytics-trend-row" key={item.key}><span className="analytics-trend-label">{item.label}</span><div className="analytics-bar-stack"><div title={`Planned ${formatMinutes(item.plannedMinutes)}`}><i className="planned" style={{ width: `${barWidth(item.plannedMinutes, charts)}%` }} /></div><div title={`Actual ${formatDuration(item.actualSeconds)}`}><i className="actual" style={{ width: `${barWidth(item.actualSeconds / 60, charts)}%` }} /></div><div title={`Daily target ${formatMinutes(item.targetMinutes)}`}><i className="daily-target" style={{ width: `${barWidth(item.targetMinutes, charts)}%` }} /></div></div><span className="analytics-trend-values">{formatDuration(item.actualSeconds)} actual</span><small>{item.completedTasks} completed · {item.progressUpdates} updates · {item.sessionCount} sessions</small></div>)}</div><p className="analytics-chart-note">For longer periods, bars group days into weeks. Activities use their saved calendar dates; actual time is counted from recorded sessions.</p></> : <AnalyticsEmpty title="No planned or recorded study time" detail="Add a calendar activity or save a Study Mode session in this period." />}
      </section>
    <section className="analytics-section panel"><div className="analytics-section-heading"><div><h2>Subject performance</h2><p>Topic coverage, saved study time and task progress. Study hours alone do not show mastery.</p></div><span><BookOpen size={18} /></span></div>{analytics.subjectStats.length ? <><div className="analytics-subject-highlights">{analytics.mostStudiedSubject && <span><Clock3 size={14} /> Most time: <strong>{analytics.mostStudiedSubject.name}</strong></span>}{analytics.leastStudiedSubject && <span><ArrowDownRight size={14} /> Least time among studied: <strong>{analytics.leastStudiedSubject.name}</strong></span>}{analytics.highestCompletionSubject && <span><Check size={14} /> Highest topic coverage: <strong>{analytics.highestCompletionSubject.name}</strong></span>}{analytics.attentionSubjects.length > 0 && <span><Flag size={14} /> {analytics.attentionSubjects.length} subject{analytics.attentionSubjects.length === 1 ? '' : 's'} need attention</span>}</div><div className="analytics-subject-list">{analytics.subjectStats.map((subject) => <article className="analytics-subject-card" key={subject.id}><div className="analytics-subject-title"><span style={{ '--subject-color': subject.color }} /><div><strong>{subject.name}</strong><small>{subject.chapters} chapters · {subject.totalTopics} topics · {subject.completedTasks} / {subject.dueTasks} tasks completed in period</small></div><b>{formatPercent(subject.completionPercent)}</b></div><i className="analytics-subject-progress"><em style={{ width: `${subject.completionPercent || 0}%`, '--subject-color': subject.color }} /></i><div className="analytics-subject-stats"><span><Clock3 size={13} />{formatDuration(subject.actualSeconds)} actual</span><span>{formatMinutes(subject.plannedMinutes)} planned</span><span>{subject.completedTopics} covered</span><span>{subject.remainingTopics} remaining</span><span>{subject.revisionTopics} need revision</span><span>{subject.masteredTopics} mastered</span></div></article>)}</div></> : <AnalyticsEmpty title="No active subjects yet" detail="Add a subject and topics to see subject progress here." />}</section>
      <section className="analytics-section panel"><div className="analytics-section-heading"><div><h2>Study consistency</h2><p>A study day needs at least one recorded session with positive study time.</p></div><span><CalendarDays size={18} /></span></div><div className="analytics-consistency-grid"><AnalyticsMiniMetric label="Active study days" value={`${analytics.studyDays} / ${analytics.dayCount}`} /><AnalyticsMiniMetric label="Consistency" value={formatPercent(analytics.consistencyRate)} /><AnalyticsMiniMetric label="Current streak" value={`${analytics.currentStreak} days`} /><AnalyticsMiniMetric label="Longest in period" value={`${analytics.longestStreak} days`} /><AnalyticsMiniMetric label="Sessions per study day" value={analytics.averageSessionsPerStudyDay.toFixed(1)} /><AnalyticsMiniMetric label="Planned days without a session" value={analytics.missedPlannedDays.length} /></div><p className="analytics-explanation">A day without a session is only shown as a missed planned day when you had saved study time on the calendar. It is not treated as a failure.</p></section>
      <section className="analytics-section panel"><div className="analytics-section-heading"><div><h2>Learning and revision</h2><p>Topic completion, revision status and confidence ratings stay separate.</p></div><span><BookOpen size={18} /></span></div><div className="analytics-topic-overview"><AnalyticsMiniMetric label="Topics completed or covered" value={analytics.subjectStats.reduce((sum, item) => sum + item.completedTopics, 0)} /><AnalyticsMiniMetric label="Topics remaining" value={analytics.subjectStats.reduce((sum, item) => sum + item.remainingTopics, 0)} /><AnalyticsMiniMetric label="Need revision" value={analytics.subjectStats.reduce((sum, item) => sum + item.revisionTopics, 0)} /><AnalyticsMiniMetric label="Mastered" value={analytics.subjectStats.reduce((sum, item) => sum + item.masteredTopics, 0)} /></div>{analytics.revisionTopics.length ? <div className="analytics-topic-list"><h3>Revision flags in this period</h3>{analytics.revisionTopics.slice(0, 5).map((topic) => <span key={topic.id}><Flag size={13} />{topic.label}<b>{topic.count} session{topic.count === 1 ? '' : 's'}</b></span>)}</div> : <p className="analytics-explanation">No session revision flags were saved in this period.</p>}{analytics.lowConfidenceTopics.length ? <div className="analytics-topic-list"><h3>Low understanding ratings</h3>{analytics.lowConfidenceTopics.slice(0, 5).map((topic) => <span key={topic.id}><ArrowDownRight size={13} />{topic.label}<b>{topic.count} rating{topic.count === 1 ? '' : 's'} ≤ 2</b></span>)}</div> : <p className="analytics-explanation">No low confidence ratings were recorded in this period.</p>}</section>
      </div>
      <div className="analytics-column">
      <section className="analytics-section panel analytics-task-section"><div className="analytics-section-heading"><div><h2>Task completion</h2><p>Current saved status for tasks due or completed in this period.</p></div><span><Check size={18} /></span></div><div className="analytics-status-summary"><StatusCount label="Completed" value={analytics.completedTasks} tone="complete" /><StatusCount label="Partially completed" value={analytics.partialTasks} tone="partial" /><StatusCount label="Pending" value={analytics.pendingTasks} tone="pending" /><StatusCount label="Overdue" value={analytics.overdueTasks} tone="overdue" /><StatusCount label="Skipped" value={analytics.skippedTasks} tone="skipped" /></div><p className="analytics-task-note">Completion rate uses each task’s current saved status. Completion-by-day trends use dated progress history.</p>
        <div className="analytics-progress-history"><strong>{analytics.progressUpdateCount} saved progress update{analytics.progressUpdateCount === 1 ? '' : 's'}</strong><span>{analytics.statusChangeCount} task status change{analytics.statusChangeCount === 1 ? '' : 's'} in this period</span>{analytics.progressGroups.map((group) => <small key={group.unit}>{formatNumber(group.amount)} {group.unit} recorded</small>)}</div>
        {analytics.measurableGroups.length ? <div className="analytics-measured-progress"><h3>Progress by saved target</h3><p>Units stay separate, so pages, exercises and minutes are never added together.</p>{analytics.measurableGroups.map((group) => <div className="analytics-unit-row" key={group.label}><div><strong>{group.label}</strong><span>{formatNumber(group.completed)} / {formatNumber(group.planned)} · {group.taskCount} tasks</span></div><b>{formatPercent(group.percentage)}</b><i><em style={{ width: `${Math.min(100, group.percentage || 0)}%` }} /></i></div>)}</div> : <AnalyticsEmpty title="No measurable task targets" detail="Add a quantity, duration or percentage target to compare planned and achieved work." compact />}
      </section>
      <section className="analytics-section panel"><div className="analytics-section-heading"><div><h2>Study efficiency</h2><p>Session lengths, task time and focus ratings from saved records.</p></div><span><TrendingUp size={18} /></span></div><div className="analytics-efficiency-list"><EfficiencyMetric label="Average actual session" value={analytics.sessionCount ? formatDuration(analytics.averageSessionSeconds) : 'No sessions'} detail="Actual study time per session in this period." /><EfficiencyMetric label="Completed tasks per study hour" value={analytics.completedPerStudyHour == null ? '—' : analytics.completedPerStudyHour.toFixed(1)} detail="Completed tasks divided by recorded study hours." /><EfficiencyMetric label="Time estimate accuracy" value={formatPercent(analytics.durationAccuracy)} detail="Average closeness of actual task duration to its planned duration." /><EfficiencyMetric label="Focus rating trend" value={analytics.focusAverage == null ? 'No ratings' : `${analytics.focusAverage.toFixed(1)} / 5`} detail={analytics.previousFocusAverage == null ? `${analytics.focusCount} saved focus ratings · no earlier rating baseline` : `${analytics.focusCount} saved ratings · ${analytics.focusAverage - analytics.previousFocusAverage >= 0 ? '+' : ''}${(analytics.focusAverage - analytics.previousFocusAverage).toFixed(1)} vs previous period`} /><EfficiencyMetric label="Recorded interruptions" value={`${analytics.interruptionCount} · ${formatDuration(analytics.interruptionSeconds)}`} detail={`${analytics.interruptionsPerSession.toFixed(1)} interruptions per session with study time.`} /></div><p className="analytics-explanation">These measures describe saved time and ratings. They do not establish why a result changed.</p></section>
      <section className="analytics-section panel"><div className="analytics-section-heading"><div><h2>Performance insights</h2><p>Short findings calculated from your saved records.</p></div><span><FileBarChart2 size={18} /></span></div>{analytics.insights.length ? <ul className="analytics-insights">{analytics.insights.map((insight) => <li key={insight}><span><Check size={14} /></span>{insight}</li>)}</ul> : <AnalyticsEmpty title="No insights for this period yet" detail="Study sessions and task updates will create a useful comparison." compact />}</section>
      </div>
    </div>

    <section className="analytics-section analytics-reports panel"><div className="analytics-section-heading"><div><h2>Weekly and monthly reports</h2><p>Choose a report period to review subject progress, study time, consistency and task achievement.</p></div><span><FileBarChart2 size={18} /></span></div><div className="analytics-report-cards"><button type="button" onClick={() => chooseCalendarReport('week')} className={calendarReport === 'week' ? 'selected' : ''}><span><CalendarDays size={16} /> Weekly report</span><strong>This week to date</strong><small>Compared with the same days of the previous week.</small><em>Open report <ArrowRight size={13} /></em></button><button type="button" onClick={() => chooseCalendarReport('month')} className={calendarReport === 'month' ? 'selected' : ''}><span><CalendarDays size={16} /> Monthly report</span><strong>This month to date</strong><small>Compared with the matching dates in the previous month.</small><em>Open report <ArrowRight size={13} /></em></button></div><div className="analytics-report-summary"><strong>Current report: {formatRange(range.startDate, range.endDate)}</strong><span>{analytics.studyDays} active study days · {formatPercent(analytics.completionRate)} task completion · {analytics.attentionSubjects.length} subjects needing attention</span></div><p className="analytics-explanation">Topic progress shows current statuses. Egiye doesn’t yet track when they change; task and session trends use saved dates.</p></section>
  </div>;
}

function AnalyticsRevisionSummary({ user }) {
  const [records, setRecords] = useState([]);
  const [cards, setCards] = useState([]);
  const [decks, setDecks] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded = 0;
    const markReady = () => { loaded += 1; if (active && loaded >= 4) setReady(true); };
    const stops = [
      subscribeRevisionRecords(user.uid, (items) => { if (active) setRecords(items); markReady(); }, markReady),
      subscribeFlashcards(user.uid, (items) => { if (active) setCards(items); markReady(); }, markReady),
      subscribeFlashcardDecks(user.uid, (items) => { if (active) setDecks(items); markReady(); }, markReady),
      subscribeFlashcardReviews(user.uid, (items) => { if (active) setReviews(items); markReady(); }, markReady),
    ];
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  const today = localDateKey();
  const scheduled = records.filter((item) => item.kind === 'topic' && item.status === 'scheduled');
  const due = scheduled.filter((item) => item.scheduledDate === today).length;
  const overdue = scheduled.filter((item) => item.scheduledDate < today).length;
  const completedMonth = records.filter((item) => item.kind === 'topic' && item.status === 'completed' && String(item.completedDate || '').startsWith(today.slice(0, 7))).length;
  const activeDeckIds = new Set(decks.filter((deck) => deck.status !== 'archived').map((deck) => deck.id));
  const cardsDue = cards.filter((item) => item.status !== 'archived' && activeDeckIds.has(item.deckId) && (!item.dueDate || item.dueDate <= today)).length;
  const correct = reviews.filter((item) => item.correct === true).length;
  const accuracy = reviews.length ? Math.round(correct / reviews.length * 100) : null;
  const consistency = revisionConsistency(records, 30, today);
  return <section className="analytics-section panel analytics-revision-summary"><div className="analytics-section-heading"><div><h2>Revision and recall</h2><p>Scheduled topic reviews and recorded flashcard practice.</p></div><span><BookMarked size={18} /></span></div><div className="analytics-revision-grid">{[[CalendarDays, 'Due today', due], [Flag, 'Overdue topics', overdue], [Check, 'Topic reviews this month', completedMonth], [Layers3, 'Flashcards due', cardsDue], [TrendingUp, '30-day revision consistency', `${Math.round(consistency.percentage)}%`], [BookMarked, 'Recorded card accuracy', accuracy == null ? '—' : `${accuracy}%`]].map(([Icon, label, value]) => <div key={label}><Icon size={15} /><small>{label}</small><strong>{ready ? value : '…'}</strong></div>)}</div><div className="analytics-revision-footer"><span>{consistency.completed} of {consistency.scheduled} topic occurrences completed in the last 30 days · {reviews.length} rated card reviews recorded</span><a href="#/revision">Open Revision <ArrowRight size={13} /></a></div></section>;
}

function AnalyticsExaminationSummary({ user }) {
  const [exams, setExams] = useState([]);
  const [results, setResults] = useState([]);
  const [syllabus, setSyllabus] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded = 0;
    const markReady = () => { loaded += 1; if (active && loaded >= 3) setReady(true); };
    const stops = [
      subscribeExams(user.uid, (items) => { if (active) setExams(items); markReady(); }, markReady),
      subscribeExamResults(user.uid, (items) => { if (active) setResults(items); markReady(); }, markReady),
      subscribeExamSyllabus(user.uid, (items) => { if (active) setSyllabus(items); markReady(); }, markReady),
    ];
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  const today = analyticsDateKey(new Date());
  const upcoming = exams.filter((exam) => !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today);
  const next = [...upcoming].sort((a, b) => String(a.examDate).localeCompare(String(b.examDate)))[0];
  const progress = next ? examSyllabusProgress(syllabus.filter((item) => item.examId === next.id)) : null;
  const performance = analyzeExamResults(results);
  const targetCount = results.filter((item) => item.targetPercentage != null).length;
  const targetMet = results.filter((item) => item.targetPercentage != null && Number(item.percentage) >= Number(item.targetPercentage)).length;
  const days = next ? examDaysRemaining(next.examDate, today) : null;
  return <section className="analytics-section panel analytics-exam-summary"><div className="analytics-section-heading"><div><h2>Examination performance</h2><p>Upcoming exam readiness and percentages calculated from saved marks.</p></div><span><GraduationCap size={18} /></span></div><div className="analytics-exam-grid">{[[CalendarDays, 'Upcoming examinations', upcoming.length], [Target, 'Next exam prepared', progress?.total ? `${progress.percentage}%` : '—'], [TrendingUp, 'Average result', performance.average == null ? '—' : `${performance.average.toFixed(1)}%`], [Check, 'Targets reached', targetCount ? `${targetMet}/${targetCount}` : '—']].map(([Icon, label, value]) => <div key={label}><Icon size={15} /><small>{label}</small><strong>{ready ? value : '…'}</strong></div>)}</div><div className="analytics-exam-footer"><span>{next ? `${next.title} · ${next.subjectName || 'No subject'} · ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}${progress?.total ? ` · ${progress.prepared} of ${progress.total} linked topics prepared` : ''}` : `${results.length} result${results.length === 1 ? '' : 's'} saved`}</span><a href="#/examinations">Open Examinations <ArrowRight size={13} /></a><a href="#/examinations?tab=performance">Performance <ArrowRight size={13} /></a></div></section>;
}

function AnalyticsGoalsHabits({ user }) {
  const [goals, setGoals] = useState([]);
  const [habits, setHabits] = useState([]);
  const [records, setRecords] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [topicStatuses, setTopicStatuses] = useState({});
  const [revisionRecords, setRevisionRecords] = useState([]);
  const [exams, setExams] = useState([]);
  const [examResults, setExamResults] = useState([]);
  const [examSyllabus, setExamSyllabus] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let count = 0;
    const loaded = () => { count += 1; if (active && count >= 10) setReady(true); };
    const onError = () => { if (active) setReady(true); };
    const stops = [
      subscribeGoals(user.uid, (items) => { if (active) setGoals(items); loaded(); }, onError),
      subscribeHabits(user.uid, (items) => { if (active) setHabits(items); loaded(); }, onError),
      subscribeHabitRecords(user.uid, (items) => { if (active) setRecords(items); loaded(); }, onError),
      subscribeStudySessions(user.uid, (items) => { if (active) setSessions(items); loaded(); }, onError),
      subscribeStudyPlans(user.uid, (items) => { if (active) setTasks(items); loaded(); }, onError),
      subscribeSubjects(user.uid, (items) => { if (active) setSubjects(items); loaded(); }, onError),
      subscribeRevisionRecords(user.uid, (items) => { if (active) setRevisionRecords(items); loaded(); }, onError),
      subscribeExams(user.uid, (items) => { if (active) setExams(items); loaded(); }, onError),
      subscribeExamResults(user.uid, (items) => { if (active) setExamResults(items); loaded(); }, onError),
      subscribeExamSyllabus(user.uid, (items) => { if (active) setExamSyllabus(items); loaded(); }, onError),
    ];
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  useEffect(() => {
    let active = true;
    const linked = [...new Set(goals.filter((goal) => goal.measurement === 'topics' && goal.subjectId && goal.topicId).map((goal) => goal.subjectId))];
    if (!linked.length) { setTopicStatuses({}); return undefined; }
    import('./subjectStore.js').then(({ getSubjectDetails }) => Promise.all(linked.map((id) => getSubjectDetails(user.uid, id)))).then((details) => {
      if (!active) return;
      const next = {};
      details.filter(Boolean).forEach((subject) => subject.chapters.forEach((chapter) => chapter.topics.forEach((topic) => { next[topic.id] = topic.status; })));
      setTopicStatuses(next);
    }).catch(() => { if (active) setTopicStatuses({}); });
    return () => { active = false; };
  }, [goals, user.uid]);
  const today = analyticsDateKey(new Date());
  const activeGoals = goals.filter((goal) => goal.status === 'active');
  const progressData = { sessions, tasks, subjects, topicStatuses, revisionRecords, exams, examResults, examSyllabus };
  const dueHabits = habits.filter((habit) => habitDueToday(habit, records, today));
  const activeHabitIds = new Set(habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const completeToday = records.filter((record) => record.date === today && record.status === 'completed' && activeHabitIds.has(record.habitId)).length;
  const bestStreak = habits.filter((habit) => habit.status === 'active').reduce((best, habit) => Math.max(best, habitStreak(habit, records, today).current), 0);
  const consistency = habits.filter((habit) => habit.status === 'active').length
    ? habits.filter((habit) => habit.status === 'active').reduce((sum, habit) => sum + habitConsistency(habit, records, 7, today), 0) / habits.filter((habit) => habit.status === 'active').length : 0;
  return <section className="analytics-section panel analytics-goals-habits"><div className="analytics-section-heading"><div><h2>Goals and habit rhythm</h2><p>Live progress calculated from your saved study, task, and completion records.</p></div><span><Target size={18} /></span></div>{!ready ? <AnalyticsEmpty title="Loading your goals and habits" detail="Saved progress and consistency will appear here." compact /> : <><div className="analytics-goals-habits-metrics"><div><small>Active goals</small><strong>{activeGoals.length}</strong></div><div><small>Goals in progress</small><strong>{activeGoals.filter((goal) => goalProgress(goal, progressData).percent > 0).length}</strong></div><div><small>Habits completed today</small><strong>{completeToday}</strong></div><div><small>Best current habit streak</small><strong><Flame size={15} /> {bestStreak}</strong></div><div><small>Weekly habit consistency</small><strong>{Math.round(consistency)}%</strong></div></div><div className="analytics-goal-progress-list">{activeGoals.length ? activeGoals.slice(0, 4).map((goal) => { const progress = goalProgress(goal, progressData); return <div key={goal.id}><span><strong>{goal.title}</strong><small>{goal.deadline ? `Due ${goal.deadline}` : goal.category}</small></span><i><em style={{ width: `${progress.percent}%` }} /></i><b>{Math.round(progress.percent)}%</b></div>; }) : <p>No active goals yet. Create one to connect your learning targets with saved progress.</p>}</div><div className="analytics-goals-habits-footer"><span>{dueHabits.length} habit{dueHabits.length === 1 ? '' : 's'} scheduled today · {Math.max(0, dueHabits.length - completeToday)} still planned</span><a href="#/goals">Manage goals <ArrowRight size={13} /></a><a href="#/habits">Review habits <ArrowRight size={13} /></a></div></>}</section>;
}

function AnalyticsHeading() {
  return <div className="analytics-heading"><div><span className="analytics-eyebrow">YOUR STUDY RECORDS</span><h1>Analytics</h1><p>See how planned time, actual sessions and learning progress fit together.</p></div><a href="#/dashboard">Dashboard <ArrowRight size={14} /></a></div>;
}

function AnalyticsMetric({ icon: Icon, label, value, detail }) {
  return <article className="analytics-metric panel"><span className="analytics-metric-icon"><Icon size={17} /></span><small>{label}</small><strong>{value}</strong><p>{detail}</p></article>;
}

function AnalyticsMiniMetric({ label, value }) {
  return <div className="analytics-mini-metric"><small>{label}</small><strong>{value}</strong></div>;
}

function ComparisonMetric({ label, current, previous, formatter }) {
  const difference = current - previous;
  const percent = previous > 0 ? difference / previous * 100 : null;
  const Icon = difference >= 0 ? ArrowUpRight : ArrowDownRight;
  return <div className="analytics-comparison-item"><span>{label}</span><strong>{formatter(current)}</strong><small className={difference >= 0 ? 'positive' : 'negative'}><Icon size={14} />{percent == null ? previous === 0 && current > 0 ? 'New in this period' : 'No earlier records' : `${percent >= 0 ? '+' : ''}${Math.round(percent)}% · ${formatter(Math.abs(difference))}`}</small></div>;
}

function StatusCount({ label, value, tone }) {
  return <div className={`analytics-status-count ${tone}`}><span /><strong>{value}</strong><small>{label}</small></div>;
}

function EfficiencyMetric({ label, value, detail }) {
  return <div className="analytics-efficiency-item"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function AnalyticsEmpty({ title, detail, compact = false }) {
  return <div className={`analytics-empty ${compact ? 'compact' : ''}`}><span><BarChart3 size={17} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function makeChartBuckets(days, dailyTargetHours, preferredDays) {
  const size = days.length > 35 ? 7 : 1;
  const buckets = [];
  for (let index = 0; index < days.length; index += size) {
    const slice = days.slice(index, index + size);
    const start = slice[0]?.date;
    const end = slice.at(-1)?.date;
    const targetMinutes = slice.reduce((sum, day) => sum + (dailyTargetHours > 0 && (!preferredDays.length || preferredDays.includes(weekdayName(day.date))) ? dailyTargetHours * 60 : 0), 0);
    buckets.push({
      key: start,
      label: start === end ? shortDate(start) : `${shortDate(start)}–${shortDate(end)}`,
      plannedMinutes: slice.reduce((sum, item) => sum + item.plannedMinutes, 0),
      actualSeconds: slice.reduce((sum, item) => sum + item.actualSeconds, 0),
      targetMinutes,
      completedTasks: slice.reduce((sum, item) => sum + item.completedTasks, 0),
      sessionCount: slice.reduce((sum, item) => sum + item.sessionCount, 0),
    });
  }
  return buckets;
}

function barWidth(value, rows) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.plannedMinutes, row.actualSeconds / 60, row.targetMinutes]));
  return Math.max(0, Math.min(100, Number(value || 0) / max * 100));
}

function planHasProgress(plan) {
  return Number(plan.completedQuantity || 0) > 0 || Number(plan.actualDurationMinutes || 0) > 0
    || Number(plan.completionPercent || 0) > 0 || plan.taskStatus === 'Partially Completed';
}

function planIsCancelled(plan) {
  return Boolean(plan.cancelled || plan.canceled || plan.cancelledAt || plan.canceledAt || ['cancelled', 'canceled'].includes(String(plan.status || '').toLowerCase()));
}

function dateInRange(value, firstRange, secondRange) {
  if (!value) return false;
  const key = typeof value === 'string' ? value : (() => {
    const date = value?.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : analyticsDateKey(date);
  })();
  return Boolean(key && key >= firstRange.startDate && key <= secondRange.endDate);
}

function weekdayName(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(year, month - 1, day));
}

function shortDate(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

function formatRange(start, end) {
  if (start === end) return shortDate(start);
  return `${shortDate(start)} – ${shortDate(end)}`;
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds || 0)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes) return `${minutes}m`;
  return total ? `${total}s` : '0 min';
}

function formatMinutes(minutes) {
  const total = Math.max(0, Math.round(Number(minutes || 0)));
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  return hours ? `${hours}h ${remainder ? `${remainder}m` : ''}`.trim() : `${remainder}m`;
}

function formatPercent(value) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : `${Math.round(Number(value))}%`;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function exportCsv(analytics) {
  const rows = [['Record type', 'Date or subject', 'Planned minutes', 'Actual study seconds', 'Completed tasks', 'Current task completion rate', 'Progress updates', 'Study sessions', 'Topic coverage (%)']];
  rows.push(['Summary', 'Report period', '', '', '', `${analytics.range.startDate} to ${analytics.range.endDate}`, '', '', '']);
  rows.push(['Summary', 'Active study days', '', '', analytics.studyDays, '', '', analytics.sessionCount, '']);
  rows.push(['Summary', 'Current task statuses', '', '', analytics.completedTasks, formatPercent(analytics.completionRate), analytics.progressUpdateCount, '', '']);
  analytics.reportDays.forEach((day) => rows.push(['Day', day.date, Math.round(day.plannedMinutes), Math.round(day.actualSeconds), day.completedTasks, '', day.progressUpdates, day.sessionCount, '']));
  analytics.subjectStats.forEach((subject) => rows.push(['Subject', subject.name, Math.round(subject.plannedMinutes), Math.round(subject.actualSeconds), subject.completedTasks, '', '', '', subject.completionPercent ?? '']));
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Egiye-study-report-${analytics.range.startDate}-to-${analytics.range.endDate}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadMessage(error, label) {
  return error?.code === 'permission-denied'
    ? `Publish the owner-only Firestore rules for ${label.toLowerCase()} before loading this report.`
    : `${label} could not be loaded. Check your connection and try again.`;
}
