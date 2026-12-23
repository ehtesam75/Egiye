import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check,
  ChevronLeft, ChevronRight, Clock3, Compass, LoaderCircle, Pencil, Plus,
  Repeat2, Sparkles, Trash2, X,
} from 'lucide-react';
import { isTaskCompleted, isTaskOpen, taskStatus } from './taskProgress.js';
import './planner.css';

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const priorityValues = ['Low', 'Medium', 'High'];
const dayPeriods = [
  { name: 'Early morning', start: '06:30' },
  { name: 'Morning', start: '08:30' },
  { name: 'Afternoon', start: '13:30' },
  { name: 'Evening', start: '17:30' },
  { name: 'Late evening', start: '20:00' },
];

export default function PlannerPage({ user, profile }) {
  const revisionParams = new URLSearchParams(window.location.search);
  const examPrefill = revisionParams.get('exam') === '1';
  const revisionPrefill = revisionParams.get('revision') === '1';
  const revisionDate = revisionParams.get('date') || localDateKey(new Date());
  const revisionTopicName = revisionParams.get('topicName') || 'topic';
  const examDate = revisionParams.get('date') || revisionDate;
  const [plans, setPlans] = useState([]);
  const [plansReady, setPlansReady] = useState(false);
  const [planError, setPlanError] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [subjectError, setSubjectError] = useState('');
  const [view, setView] = useState('week');
  const [selectedDate, setSelectedDate] = useState(() => revisionPrefill || examPrefill ? revisionDate : localDateKey(new Date()));
  const [editor, setEditor] = useState(() => revisionPrefill || examPrefill ? {
    mode: 'create', date: revisionDate, recurrence: null,
    suggestion: { title: revisionParams.get('title') || `Revise ${revisionTopicName}`, subjectId: revisionParams.get('subject') || '', chapterId: revisionParams.get('chapter') || '', topicId: revisionParams.get('topic') || '', scheduledDate: revisionDate, deadline: examPrefill ? examDate : '', examId: examPrefill ? revisionParams.get('examId') || '' : '', examTitle: examPrefill ? revisionParams.get('examTitle') || '' : '' },
  } : null);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./studyPlanStore.js').then(({ subscribeStudyPlans }) => {
      if (!active) return;
      unsubscribe = subscribeStudyPlans(user.uid, (items) => {
        setPlans(items);
        setPlansReady(true);
        setPlanError('');
      }, (error) => {
        setPlanError(error?.code === 'permission-denied'
          ? 'Publish the study plan rules in firestore.rules to load your calendar.'
          : 'Study plans could not be loaded. Check your connection and try again.');
        setPlansReady(true);
      });
    }).catch(() => {
      if (active) { setPlanError('Study plans could not be loaded.'); setPlansReady(true); }
    });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./subjectStore.js').then(({ subscribeSubjects, getSubjectDetails }) => {
      if (!active) return;
      unsubscribe = subscribeSubjects(user.uid, async (items) => {
        if (!active) return;
        const available = items.filter((item) => item.status !== 'archived');
        setSubjects(available);
        setSubjectError('');
        try {
          const details = await Promise.all(available.map((subject) => getSubjectDetails(user.uid, subject.id)));
          if (!active) return;
          setSubjectDetails(Object.fromEntries(details.filter(Boolean).map((subject) => [subject.id, subject])));
        } catch {
          if (active) setSubjectError('Some chapter and topic details are unavailable. You can still make general study activities.');
        }
      }, () => {
        if (active) setSubjectError('Subjects are unavailable. General study activities are still available.');
      });
    }).catch(() => { if (active) setSubjectError('Subjects are unavailable.'); });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);

  const today = localDateKey(new Date());
  const todayPlans = plans.filter((plan) => plan.scheduledDate === today);
  const upcomingDeadlines = plans.filter((plan) => plan.deadline && plan.deadline >= today && isTaskOpen(plan))
    .sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 4);
  const dailyTarget = Number(profile?.preferences?.dailyTargetHours || 0);
  const availability = profile?.availability || {};

  const saveActivity = async (values, scheduledDates, allowConflicts, recurrence) => {
    const conflicts = findConflicts(plans, values, scheduledDates, editor?.plan?.id);
    if (conflicts.length && !allowConflicts) return { conflicts };
    setBusy(true);
    try {
      const store = await import('./studyPlanStore.js');
      if (editor.mode === 'edit') await store.updateStudyPlan(user.uid, editor.plan.id, values);
      else await store.createStudyPlans(user.uid, { ...values, recurrence }, scheduledDates);
      setEditor(null);
      setFeedback(editor.mode === 'edit' ? 'Study activity updated.' : `${scheduledDates.length} study ${scheduledDates.length === 1 ? 'activity' : 'activities'} added to your calendar.`);
      window.setTimeout(() => setFeedback(''), 3500);
      return { saved: true };
    } catch (error) {
      return { error: error?.message || 'The activity could not be saved.' };
    } finally { setBusy(false); }
  };

  const setStatus = async (plan, status) => {
    setBusy(true);
    try {
      const { setStudyPlanStatus } = await import('./studyPlanStore.js');
      await setStudyPlanStatus(user.uid, plan.id, status);
      setSelectedPlan(null);
      setFeedback(status === 'completed' ? 'Activity marked complete.' : 'Activity returned to pending.');
      window.setTimeout(() => setFeedback(''), 3500);
    } catch (error) { setFeedback(error?.message || 'The activity status could not be updated.'); }
    finally { setBusy(false); }
  };

  const removePlan = async (plan) => {
    if (!window.confirm(`Delete “${plan.title}” from your calendar? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const { deleteStudyPlan } = await import('./studyPlanStore.js');
      await deleteStudyPlan(user.uid, plan.id);
      setSelectedPlan(null);
      setFeedback('Study activity deleted.');
      window.setTimeout(() => setFeedback(''), 3500);
    } catch (error) { setFeedback(error?.message || 'The activity could not be deleted.'); }
    finally { setBusy(false); }
  };

  const movePlan = async (plan, date) => {
    if (!plan || !date || plan.scheduledDate === date || !isTaskOpen(plan)) return;
    const values = { ...plan, scheduledDate: date };
    const conflicts = findConflicts(plans, values, [date], plan.id);
    const message = conflicts.length
      ? `This overlaps ${conflicts.map((item) => `“${item.title}”`).join(', ')}. Move it anyway?`
      : `Move “${plan.title}” to ${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}?`;
    if (!window.confirm(message)) return;
    setBusy(true);
    try {
      const { updateStudyPlan } = await import('./studyPlanStore.js');
      await updateStudyPlan(user.uid, plan.id, values);
      setFeedback('Study activity rescheduled.');
      window.setTimeout(() => setFeedback(''), 3500);
    } catch (error) { setFeedback(error?.message || 'The activity could not be moved.'); }
    finally { setBusy(false); }
  };

  const openNew = (date = selectedDate) => setEditor({ mode: 'create', date, recurrence: null });
  const openEdit = (plan) => { setSelectedPlan(null); setEditor({ mode: 'edit', plan, date: plan.scheduledDate, recurrence: null }); };

  const suggestions = useMemo(() => makeSuggestions({
    subjectDetails, availability, dailyTarget, anchorDate: selectedDate,
  }), [subjectDetails, availability, dailyTarget, selectedDate]);

  const makeSuggestionEditable = (suggestion) => setEditor({ mode: 'create', date: suggestion.scheduledDate, suggestion, recurrence: null });

  return <div className="planner-page">
    <div className="planner-heading"><div><div className="planner-eyebrow">MAKE ROOM FOR LEARNING</div><h1>Study Planner</h1><p>Shape a study rhythm around your subjects, available time and upcoming deadlines.</p></div><button className="planner-primary" onClick={() => openNew()}><Plus size={17} /> New activity</button></div>
    {feedback && <div className="planner-feedback" role="status"><Check size={16} />{feedback}<button onClick={() => setFeedback('')} aria-label="Dismiss message"><X size={15} /></button></div>}

    <section className="planner-stats" aria-label="Today's study plan">
      <PlannerStat icon={CalendarDays} label="Planned today" value={plansReady && !planError ? todayPlans.length : '—'} detail={plansReady && planError ? 'Schedule unavailable' : `${todayPlans.reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0)} min scheduled`} />
      <PlannerStat icon={Clock3} label="Planned study time" value={plansReady && !planError ? formatDuration(todayPlans.reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0)) : '—'} detail="From today's activities" />
      <PlannerStat icon={Check} label="Completed" value={plansReady && !planError ? todayPlans.filter(isTaskCompleted).length : '—'} detail="Scheduled for today" />
      <PlannerStat icon={ArrowRight} label="Remaining" value={plansReady && !planError ? todayPlans.filter(isTaskOpen).length : '—'} detail="Not completed or skipped" />
    </section>

    <div className="planner-layout">
      <main className="planner-main">
        <section className="planner-calendar panel">
          <div className="planner-calendar-toolbar">
            <div className="planner-period"><div className="planner-period-navigation"><button className="planner-icon-button" onClick={() => setSelectedDate((date) => shiftDate(date, view, -1))} aria-label="Previous period"><ChevronLeft size={19} /></button><button className="planner-icon-button" onClick={() => setSelectedDate((date) => shiftDate(date, view, 1))} aria-label="Next period"><ChevronRight size={19} /></button><h2>{periodLabel(selectedDate, view)}</h2></div><button className="planner-today-button" onClick={() => setSelectedDate(today)}>Today</button></div>
            <div className="planner-view-switch" role="tablist" aria-label="Calendar view">{['day', 'week', 'month'].map((value) => <button key={value} role="tab" aria-selected={view === value} className={view === value ? 'selected' : ''} onClick={() => setView(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div>
          </div>
          <div className="planner-calendar-subhead"><span><Clock3 size={14} /> Times use each activity’s saved time zone</span>{view === 'day' && <button onClick={() => openNew(selectedDate)}><Plus size={14} /> Add activity</button>}</div>
          {!plansReady ? <PlannerLoading message="Loading your calendar…" /> : planError ? <PlannerLoadError message={planError} /> : <CalendarView view={view} selectedDate={selectedDate} plans={plans} onSelectDate={setSelectedDate} onSelectPlan={setSelectedPlan} onCreate={openNew} onMove={movePlan} />}
          <div className="planner-calendar-legend"><span><i className="legend-pending" /> Pending</span><span><i className="legend-complete" /> Completed</span><span><i className="legend-overdue" /> Past due</span><small>Drag a pending activity to another date to reschedule it.</small></div>
        </section>
        <section className="planner-day-summary panel"><div className="planner-panel-heading"><div><h2>{selectedDate === today ? 'Today at a glance' : formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><p>Planned time compared with your onboarding preferences</p></div><span><CalendarDays size={16} /></span></div>{planError ? <PlannerLoadError message="Daily totals are unavailable until your saved activities can load." /> : <DaySummary plans={plans.filter((plan) => plan.scheduledDate === selectedDate)} date={selectedDate} availability={availability} dailyTarget={dailyTarget} />}</section>
        {view !== 'month' && <UpcomingDeadlinesCard deadlines={upcomingDeadlines} onSelect={setSelectedPlan} className="planner-main-deadlines" />}
      </main>

      <aside className="planner-sidebar">
        <section className="planner-side-card panel"><div className="planner-panel-heading"><div><h2>Your availability</h2><p>Saved during onboarding</p></div><span><Clock3 size={16} /></span></div>
          <AvailabilitySummary availability={availability} dailyTarget={dailyTarget} />
          <a href="/settings" className="planner-side-link">Update preferences <ArrowRight size={14} /></a>
        </section>
        <section className="planner-side-card planner-assistant panel"><div className="planner-panel-heading"><div><h2>Planning assistant</h2><p>Rule-based topic suggestions</p></div><span><Sparkles size={16} /></span></div>
          {subjectError && <p className="planner-side-note planner-side-warning">{subjectError}</p>}
          {suggestions.length ? <div className="planner-suggestion-list">{suggestions.slice(0, 4).map((suggestion) => <article className="planner-suggestion" key={`${suggestion.topicId}-${suggestion.scheduledDate}`}><div className="planner-suggestion-heading"><span style={{ '--subject-color': suggestion.subjectColor }} /><strong>{suggestion.title}</strong></div><p>{suggestion.subjectName} · {suggestion.topicName}</p><small>{formatDate(suggestion.scheduledDate, { weekday: 'short', month: 'short', day: 'numeric' })} · {formatTime(suggestion.startTime)} · {formatDuration(suggestion.durationMinutes)}</small><button onClick={() => makeSuggestionEditable(suggestion)}><Pencil size={13} /> Review suggestion</button></article>)}</div> : <PlannerEmpty icon={Compass} title={Object.keys(subjectDetails).length ? 'No topics need a plan' : 'Add subjects to get suggestions'} detail={Object.keys(subjectDetails).length ? 'Your existing topics are complete, or there are no topics to schedule.' : 'Suggestions use your actual subjects, topic difficulty and priorities.'} />}
          <p className="planner-side-note">Suggestions open as editable drafts. They never replace your existing schedule.</p>
        </section>
        {view === 'month' && <UpcomingDeadlinesCard deadlines={upcomingDeadlines} onSelect={setSelectedPlan} />}
      </aside>
    </div>

    {editor && <ActivityEditor key={`${editor.mode}-${editor.plan?.id || editor.date}-${editor.suggestion?.topicId || ''}`} editor={editor} subjects={subjects} subjectDetails={subjectDetails} saving={busy} onClose={() => setEditor(null)} onSave={saveActivity} />}
    {selectedPlan && <ActivityDetails plan={selectedPlan} busy={busy} onClose={() => setSelectedPlan(null)} onEdit={() => openEdit(selectedPlan)} onDelete={() => removePlan(selectedPlan)} onStatus={() => setStatus(selectedPlan, selectedPlan.status === 'completed' ? 'pending' : 'completed')} />}
  </div>;
}

function PlannerStat({ icon: Icon, label, value, detail }) {
  return <article className="planner-stat"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong><p>{detail}</p></div></article>;
}

function CalendarView({ view, selectedDate, plans, onSelectDate, onSelectPlan, onCreate, onMove }) {
  if (view === 'day') {
    const dayPlans = plans.filter((plan) => plan.scheduledDate === selectedDate);
    return <div className="planner-day-view" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onMove(plans.find((plan) => plan.id === event.dataTransfer.getData('text/plain')), selectedDate); }}>
      <div className="planner-day-date"><strong>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</strong><span>{dayPlans.length} activities · {formatDuration(dayPlans.reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0))}</span></div>
      {dayPlans.length ? <div className="planner-day-activities">{dayPlans.map((plan) => <ActivityBlock key={plan.id} plan={plan} onSelect={() => onSelectPlan(plan)} />)}</div> : <CalendarEmpty onCreate={() => onCreate(selectedDate)} />}
    </div>;
  }
  if (view === 'month') {
    const monthDays = monthGrid(selectedDate);
    return <div className="planner-month-grid"><div className="planner-weekday-row">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name) => <span key={name}>{name}</span>)}</div><div className="planner-month-days">{monthDays.map((date) => {
      const key = localDateKey(date);
      const dayPlans = plans.filter((plan) => plan.scheduledDate === key);
      const inMonth = date.getMonth() === parseDate(selectedDate).getMonth();
      return <div className={`planner-month-day ${inMonth ? '' : 'outside-month'} ${key === localDateKey(new Date()) ? 'is-today' : ''} ${key === selectedDate ? 'is-selected' : ''}`} key={key} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onMove(plans.find((plan) => plan.id === event.dataTransfer.getData('text/plain')), key); }}>
        <button className="planner-month-date" onClick={() => onSelectDate(key)} aria-label={`Select ${formatDate(key, { month: 'long', day: 'numeric' })}`}>{date.getDate()}</button><button className="planner-month-add" onClick={() => onCreate(key)} aria-label={`Add activity on ${formatDate(key, { month: 'long', day: 'numeric' })}`}><Plus size={14} /></button>
        <div className="planner-month-events">{dayPlans.slice(0, 3).map((plan) => <ActivityChip key={plan.id} plan={plan} onSelect={() => onSelectPlan(plan)} onDragStart={(event) => event.dataTransfer.setData('text/plain', plan.id)} />)}{dayPlans.length > 3 && <button className="planner-more-events" onClick={() => onSelectDate(key)}>+{dayPlans.length - 3} more</button>}</div>
      </div>;
    })}</div></div>;
  }
  const dates = weekDates(selectedDate);
  return <div className="planner-week-grid"><div className="planner-weekday-row">{dates.map((date) => { const key = localDateKey(date); return <button className={`${key === localDateKey(new Date()) ? 'is-today' : ''} ${key === selectedDate ? 'is-selected' : ''}`} key={key} onClick={() => onSelectDate(key)}><small>{dayNames[date.getDay()].slice(0, 3)}</small><strong>{date.getDate()}</strong></button>; })}</div><div className="planner-week-days">{dates.map((date) => {
    const key = localDateKey(date);
    const dayPlans = plans.filter((plan) => plan.scheduledDate === key);
    return <div className="planner-week-day" key={key} onClick={() => onSelectDate(key)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); onMove(plans.find((plan) => plan.id === event.dataTransfer.getData('text/plain')), key); }}><button className="planner-week-add" onClick={(event) => { event.stopPropagation(); onCreate(key); }} aria-label={`Add activity on ${formatDate(key, { weekday: 'long', month: 'long', day: 'numeric' })}`}><Plus size={14} /></button>{dayPlans.length ? <div className="planner-week-events">{dayPlans.map((plan) => <ActivityChip key={plan.id} plan={plan} onSelect={(event) => { event.stopPropagation(); onSelectPlan(plan); }} onDragStart={(event) => event.dataTransfer.setData('text/plain', plan.id)} />)}</div> : <button className="planner-empty-day" onClick={(event) => { event.stopPropagation(); onCreate(key); }}>No activities</button>}</div>;
  })}</div></div>;
}

function ActivityBlock({ plan, onSelect }) {
  const status = taskStatus(plan);
  return <button className={`planner-activity-block ${isTaskCompleted(plan) ? 'activity-completed' : isPast(plan) ? 'activity-overdue' : ''}`} onClick={onSelect}><span className="planner-activity-time">{formatTime(plan.startTime)} – {formatTime(plan.endTime)}</span><span className="planner-activity-body"><strong>{plan.title}</strong><small>{plan.subjectName ? `${plan.subjectName}${plan.topicName ? ` · ${plan.topicName}` : ''}` : 'General study activity'}</small></span><span className="planner-activity-duration">{formatDuration(plan.durationMinutes)}</span><span className="planner-activity-status">{isTaskCompleted(plan) ? 'Completed' : isPast(plan) ? `${status} · past` : status}</span></button>;
}

function ActivityChip({ plan, onSelect, onDragStart }) {
  return <button draggable={isTaskOpen(plan)} onDragStart={onDragStart} onClick={onSelect} className={`planner-activity-chip ${isTaskCompleted(plan) ? 'activity-completed' : isPast(plan) ? 'activity-overdue' : ''}`} style={{ '--subject-color': plan.subjectColor || '#4f8060' }} title={`${plan.title} · ${taskStatus(plan)} · ${formatTime(plan.startTime)}–${formatTime(plan.endTime)}`}><strong>{formatTime(plan.startTime)} {plan.title}</strong>{plan.subjectName && <small>{plan.subjectName}</small>}</button>;
}

function DaySummary({ plans, date, availability, dailyTarget }) {
  const weekday = dayNames[parseDate(date).getDay()];
  const availableDays = Array.isArray(availability.days) ? availability.days : [];
  const isAvailableDay = !availableDays.length || availableDays.includes(weekday);
  const availableHours = Number(availability.dailyHours || 0);
  const availableMinutes = availableHours && isAvailableDay ? availableHours * 60 : 0;
  const plannedMinutes = plans.reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0);
  return <div className="planner-day-summary-grid"><div><span>Scheduled</span><strong>{formatDuration(plannedMinutes)}</strong><small>{plans.length} activities</small></div><div><span>Available time</span><strong>{availableHours && isAvailableDay ? formatDuration(availableMinutes) : isAvailableDay ? 'Not set' : 'Unavailable'}</strong><small>{isAvailableDay ? 'From your saved availability' : `${weekday} is not a preferred study day`}</small></div><div className={availableMinutes && plannedMinutes > availableMinutes ? 'planner-over-budget' : ''}><span>Remaining capacity</span><strong>{availableMinutes ? formatDuration(Math.max(0, availableMinutes - plannedMinutes)) : 'Not calculated'}</strong><small>{availableMinutes && plannedMinutes > availableMinutes ? `${formatDuration(plannedMinutes - availableMinutes)} over your available time` : 'Based on your availability'}</small></div><div><span>Daily study target</span><strong>{dailyTarget ? `${dailyTarget} ${dailyTarget === 1 ? 'hour' : 'hours'}` : 'Not set'}</strong><small>From your study preferences</small></div></div>;
}

function AvailabilitySummary({ availability, dailyTarget }) {
  const days = Array.isArray(availability.days) ? availability.days : [];
  const periods = Array.isArray(availability.periods) ? availability.periods : [];
  return <div className="planner-availability-info">{days.length ? <div><small>Preferred days</small><p>{days.map((day) => day.slice(0, 3)).join(' · ')}</p></div> : <div><small>Preferred days</small><p>Not set</p></div>}{periods.length ? <div><small>Available periods</small><p>{periods.join(' · ')}</p></div> : <div><small>Available periods</small><p>Not set</p></div>}<div><small>Daily available study time</small><p>{availability.dailyHours ? `${availability.dailyHours} ${Number(availability.dailyHours) === 1 ? 'hour' : 'hours'}` : 'Not set'}</p></div><div><small>Daily study target</small><p>{dailyTarget ? `${dailyTarget} ${dailyTarget === 1 ? 'hour' : 'hours'}` : 'Not set'}</p></div></div>;
}

function UpcomingDeadlinesCard({ deadlines, onSelect, className = '' }) {
  return <section className={`planner-side-card panel ${className}`}><div className="planner-panel-heading"><div><h2>Upcoming deadlines</h2><p>From your planned activities</p></div><span><CalendarDays size={16} /></span></div>
    {deadlines.length ? <div className="planner-deadline-list">{deadlines.map((plan) => <button key={plan.id} onClick={() => onSelect(plan)}><span><strong>{plan.title}</strong><small>{plan.subjectName || 'General study activity'}</small></span><time>{formatDate(plan.deadline, { month: 'short', day: 'numeric' })}</time></button>)}</div> : <PlannerEmpty icon={CalendarDays} title="No upcoming deadlines" detail="Optional deadlines added to activities will appear here." />}
  </section>;
}

function ActivityEditor({ editor, subjects, subjectDetails, saving, onClose, onSave }) {
  const initial = editor.plan || editor.suggestion || {};
  const initialStart = initial.startTime || (Number(initial.durationMinutes || 0) > 480 ? '09:00' : '16:00');
  const initialDuration = Math.min(720, Math.max(15, Number(initial.durationMinutes || 45)));
  const [values, setValues] = useState(() => ({
    title: initial.title || '', description: initial.description || '', subjectId: initial.subjectId || '', chapterId: initial.chapterId || '', topicId: initial.topicId || '',
    scheduledDate: editor.date || initial.scheduledDate || localDateKey(new Date()), startTime: initialStart, endTime: initial.endTime || addMinutes(initialStart, initialDuration),
    priority: initial.priority || 'Medium', deadline: initial.deadline || '', notes: initial.notes || '',
    examId: initial.examId || '', examTitle: initial.examTitle || '',
  }));
  const [recurrence, setRecurrence] = useState('none');
  const [repeatUntil, setRepeatUntil] = useState(() => localDateKey(addDays(parseDate(editor.date || localDateKey(new Date())), 28)));
  const [conflicts, setConflicts] = useState([]);
  const [error, setError] = useState('');
  const currentSubject = subjectDetails[values.subjectId];
  const chapters = currentSubject?.chapters || [];
  const currentChapter = chapters.find((chapter) => chapter.id === values.chapterId);
  const topics = currentChapter?.topics || [];
  const duration = Math.max(0, timeMinutes(values.endTime) - timeMinutes(values.startTime));

  const update = (field, value) => {
    setValues((current) => ({ ...current, [field]: value,
      ...(field === 'subjectId' ? { chapterId: '', topicId: '' } : {}),
      ...(field === 'chapterId' ? { topicId: '' } : {}),
    }));
    setConflicts([]); setError('');
  };
  const chooseTopic = (topicId) => {
    update('topicId', topicId);
    const match = topics.find((topic) => topic.id === topicId);
    if (!values.title && match) setValues((current) => ({ ...current, title: `Study ${match.name}` }));
    if (match?.estimatedMinutes) setValues((current) => ({ ...current, endTime: addMinutes(current.startTime, match.estimatedMinutes) }));
  };
  const submit = async (allowConflicts = false) => {
    setError('');
    if (!values.title.trim()) { setError('Enter an activity title.'); return; }
    if (timeMinutes(values.endTime) <= timeMinutes(values.startTime)) { setError('End time must be after start time. Activities cannot cross midnight.'); return; }
    if (values.deadline && values.deadline < values.scheduledDate) { setError('The deadline should be on or after the scheduled date.'); return; }
    let recurrenceDates = [values.scheduledDate];
    let repeat = null;
    if (editor.mode === 'create' && recurrence !== 'none') {
      if (repeatUntil < values.scheduledDate) { setError('Repeat until must be on or after the scheduled date.'); return; }
      if (daysBetween(values.scheduledDate, repeatUntil) > 89) { setError('Recurring activities can include up to 90 calendar dates.'); return; }
      recurrenceDates = recurringDates(values.scheduledDate, repeatUntil, recurrence);
      if (!recurrenceDates.length) { setError('No matching dates were found.'); return; }
      repeat = { frequency: recurrence, until: repeatUntil };
    }
    const subject = subjects.find((item) => item.id === values.subjectId);
    const chapter = chapters.find((item) => item.id === values.chapterId);
    const topic = topics.find((item) => item.id === values.topicId);
    const payload = {
      ...values,
      subjectName: subject?.name || initial.subjectName || '', subjectColor: subject?.color || initial.subjectColor || '#4f8060',
      chapterName: chapter?.name || initial.chapterName || '', topicName: topic?.name || initial.topicName || '',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    };
    const result = await onSave(payload, recurrenceDates, allowConflicts, repeat);
    if (result?.conflicts) setConflicts(result.conflicts);
    if (result?.error) setError(result.error);
  };

  return <Dialog title={editor.mode === 'edit' ? 'Edit study activity' : 'Create study activity'} onClose={saving ? () => {} : onClose} className="planner-editor-dialog">
    <form className="planner-form" onSubmit={(event) => { event.preventDefault(); submit(false); }}>
      <label><span className="form-field-heading">Activity title <span className="required-star">*</span></span><input maxLength="120" required autoFocus value={values.title} onChange={(event) => update('title', event.target.value)} placeholder="For example, Review quadratic equations" /></label>
      {values.examId && <p className="planner-field-hint">Preparation for <a href={`/examinations?exam=${encodeURIComponent(values.examId)}`}>{values.examTitle || 'linked examination'}</a></p>}
      <label><span className="form-field-heading">Description <span className="optional-label">(optional)</span></span><textarea rows="2" maxLength="1200" value={values.description} onChange={(event) => update('description', event.target.value)} placeholder="What do you want to work on?" /></label>
      <div className="planner-form-row"><label><span className="form-field-heading">Subject <span className="optional-label">(optional)</span></span><select value={values.subjectId} onChange={(event) => update('subjectId', event.target.value)}><option value="">General study activity</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label><label><span className="form-field-heading">Chapter <span className="optional-label">(optional)</span></span><select value={values.chapterId} onChange={(event) => update('chapterId', event.target.value)} disabled={!values.subjectId}><option value="">Choose a chapter</option>{chapters.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.name}</option>)}</select></label></div>
      <label><span className="form-field-heading">Topic <span className="optional-label">(optional)</span></span><select value={values.topicId} onChange={(event) => chooseTopic(event.target.value)} disabled={!values.chapterId}><option value="">Choose a topic</option>{topics.map((topic) => <option value={topic.id} key={topic.id}>{topic.name}{topic.status === 'Completed' || topic.status === 'Mastered' ? ' · complete' : ''}</option>)}</select></label>
      {subjectErrorMessage(subjects, values.subjectId) && <p className="planner-field-hint">{subjectErrorMessage(subjects, values.subjectId)}</p>}
      <div className="planner-form-row"><label><span className="form-field-heading">Scheduled date <span className="required-star">*</span></span><input type="date" required value={values.scheduledDate} onChange={(event) => update('scheduledDate', event.target.value)} /></label><label>Priority<select value={values.priority} onChange={(event) => update('priority', event.target.value)}>{priorityValues.map((value) => <option key={value}>{value}</option>)}</select></label></div>
      <div className="planner-form-row"><label><span className="form-field-heading">Start time <span className="required-star">*</span></span><input type="time" required value={values.startTime} onChange={(event) => update('startTime', event.target.value)} /></label><label><span className="form-field-heading">End time <span className="required-star">*</span></span><input type="time" required value={values.endTime} onChange={(event) => update('endTime', event.target.value)} /></label></div>
      <p className="planner-field-hint">Estimated duration: <strong>{duration > 0 ? formatDuration(duration) : 'Set an end time after the start'}</strong></p>
      <label><span className="form-field-heading">Deadline <span className="optional-label">(optional)</span></span><input type="date" value={values.deadline} onChange={(event) => update('deadline', event.target.value)} /></label>
      {editor.mode === 'create' && <div className="planner-recurrence"><label>Repeat<select value={recurrence} onChange={(event) => { setRecurrence(event.target.value); setConflicts([]); }}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option></select></label>{recurrence !== 'none' && <label>Repeat until<input type="date" value={repeatUntil} min={values.scheduledDate} onChange={(event) => setRepeatUntil(event.target.value)} /></label>}</div>}
      <label><span className="form-field-heading">Notes <span className="optional-label">(optional)</span></span><textarea rows="2" maxLength="2000" value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Materials, reminders or a short checklist" /></label>
      {conflicts.length > 0 && <div className="planner-conflict-warning" role="alert"><AlertTriangle size={17} /><div><strong>This time overlaps another activity.</strong><p>{conflicts.slice(0, 4).map((item) => `${formatDate(item.scheduledDate, { month: 'short', day: 'numeric' })}, ${formatTime(item.startTime)} · ${item.title}`).join(' · ')}</p><span>Adjust the time, or confirm to keep this overlap.</span></div></div>}
      {error && <div className="planner-form-error" role="alert">{error}</div>}
      <div className="planner-modal-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button>{conflicts.length > 0 ? <button type="button" className="planner-primary" onClick={() => submit(true)} disabled={saving}>{saving ? 'Saving…' : 'Confirm overlap'}</button> : <button type="submit" className="planner-primary" disabled={saving}>{saving ? <><LoaderCircle size={15} className="auth-spinner" /> Saving…</> : editor.mode === 'edit' ? 'Save changes' : recurrence === 'none' ? 'Add activity' : `Add ${recurringDates(values.scheduledDate, repeatUntil, recurrence).length} activities`}</button>}</div>
    </form>
  </Dialog>;
}

function ActivityDetails({ plan, busy, onClose, onEdit, onDelete, onStatus }) {
  const status = taskStatus(plan);
  return <Dialog title="Study activity" onClose={onClose} className="planner-detail-dialog"><div className="planner-detail">
    <div className="planner-detail-title"><span style={{ '--subject-color': plan.subjectColor || '#4f8060' }} /><div><div className={`planner-priority priority-${String(plan.priority || 'Medium').toLowerCase()}`}>{plan.priority || 'Medium'} priority</div><h2>{plan.title}</h2><p>{plan.subjectName ? `${plan.subjectName}${plan.chapterName ? ` · ${plan.chapterName}` : ''}${plan.topicName ? ` · ${plan.topicName}` : ''}` : 'General study activity'}</p></div></div>
    <dl><div><dt>Scheduled</dt><dd>{formatDate(plan.scheduledDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</dd></div><div><dt>Time</dt><dd>{formatTime(plan.startTime)} – {formatTime(plan.endTime)} ({formatDuration(plan.durationMinutes)})</dd></div><div><dt>Status</dt><dd><span className={`planner-status-pill ${isTaskCompleted(plan) ? 'status-completed' : ''}`}>{isPast(plan) ? `${status} · past due` : status}</span></dd></div>{plan.deadline && <div><dt>Deadline</dt><dd>{formatDate(plan.deadline, { month: 'long', day: 'numeric', year: 'numeric' })}</dd></div>}{plan.examId && <div><dt>Exam preparation</dt><dd><a href={`/examinations?exam=${encodeURIComponent(plan.examId)}`}>{plan.examTitle || 'Open linked examination'}</a></dd></div>}{plan.timeZone && <div><dt>Time zone</dt><dd>{plan.timeZone}</dd></div>}</dl>
    {plan.description && <section><h3>Description</h3><p>{plan.description}</p></section>}{plan.notes && <section><h3>Notes</h3><p>{plan.notes}</p></section>}{plan.recurrence && <p className="planner-recurring-note"><Repeat2 size={15} /> Recurs {plan.recurrence.frequency === 'daily' ? 'daily' : 'weekly'} through {formatDate(plan.recurrence.until, { month: 'long', day: 'numeric', year: 'numeric' })}. This occurrence can be edited independently.</p>}
    {plan.subjectId && <a className="planner-related-link" href={`/subjects?subject=${encodeURIComponent(plan.subjectId)}${plan.chapterId ? `&chapter=${encodeURIComponent(plan.chapterId)}` : ''}${plan.topicId ? `&topic=${encodeURIComponent(plan.topicId)}` : ''}`}><BookOpen size={15} /> Open related topic</a>}
    {plan.subjectId && <a className="planner-related-link" href={`/resources?subject=${encodeURIComponent(plan.subjectId)}${plan.chapterId ? `&chapter=${encodeURIComponent(plan.chapterId)}` : ''}${plan.topicId ? `&topic=${encodeURIComponent(plan.topicId)}` : ''}`}><BookOpen size={15} /> Open linked resources and notes</a>}
    <div className="planner-detail-actions"><button onClick={onDelete} disabled={busy} className="planner-delete-button"><Trash2 size={15} /> Delete</button><button onClick={onEdit} disabled={busy}><Pencil size={15} /> Edit</button><button className="planner-primary" onClick={onStatus} disabled={busy}>{isTaskCompleted(plan) ? 'Move to pending' : 'Mark complete'}</button></div>
  </div></Dialog>;
}

function Dialog({ title, onClose, className = '', children }) {
  useEffect(() => {
    const close = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  return <div className="planner-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`planner-modal ${className}`} role="dialog" aria-modal="true" aria-label={title}><header><div><span className="planner-eyebrow">STUDY PLANNER</span><h2>{title}</h2></div><button className="planner-icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></header>{children}</section></div>;
}

function CalendarEmpty({ onCreate }) {
  return <div className="planner-calendar-empty"><span><CalendarDays size={19} /></span><strong>No activities on this date</strong><p>Add a study activity or move an unfinished one here.</p><button onClick={onCreate}><Plus size={15} /> Create activity</button></div>;
}

function PlannerEmpty({ icon: Icon, title, detail }) {
  return <div className="planner-empty"><span><Icon size={16} /></span><div><strong>{title}</strong><p>{detail}</p></div></div>;
}

function PlannerLoading({ message }) { return <div className="planner-loading"><LoaderCircle size={20} className="auth-spinner" /><span>{message}</span></div>; }
function PlannerLoadError({ message }) { return <div className="planner-load-error"><AlertTriangle size={17} /><p>{message}</p></div>; }

function makeSuggestions({ subjectDetails, availability, dailyTarget, anchorDate }) {
  const candidates = Object.values(subjectDetails).filter((subject) => subject.status !== 'archived').flatMap((subject) => (subject.chapters || []).flatMap((chapter) => (chapter.topics || []).filter((topic) => !['Completed', 'Mastered'].includes(topic.status)).map((topic) => ({ subject, chapter, topic }))));
  const priority = { High: 3, Medium: 2, Low: 1 };
  const score = ({ subject, topic }) => {
    const deadline = topic.targetCompletionDate || subject.targetCompletionDate;
    const soon = deadline ? Math.max(0, 30 - daysBetween(anchorDate, deadline)) : 0;
    return (priority[topic.priority] || 2) * 4 + (priority[subject.priority] || 2) * 2 + (topic.difficulty === 'Hard' ? 2 : topic.difficulty === 'Medium' ? 1 : 0) + soon;
  };
  candidates.sort((a, b) => score(b) - score(a));
  const selectedDays = Array.isArray(availability.days) && availability.days.length ? availability.days : dayNames.slice(1);
  const periods = Array.isArray(availability.periods) ? availability.periods : [];
  const period = dayPeriods.find((item) => periods.includes(item.name)) || dayPeriods[1];
  const session = Number(availability.sessionMinutes || 45);
  const availableHours = Number(availability.dailyHours || 0);
  const capHours = availableHours && dailyTarget ? Math.min(availableHours, dailyTarget) : availableHours || dailyTarget || 1;
  const cap = capHours * 60;
  const suggestions = [];
  let topicIndex = 0;
  for (let offset = 0; offset < 14 && topicIndex < candidates.length && suggestions.length < 5; offset += 1) {
    const date = localDateKey(addDays(parseDate(anchorDate), offset));
    if (!selectedDays.includes(dayNames[parseDate(date).getDay()])) continue;
    const candidate = candidates[topicIndex++];
    const duration = Math.max(20, Math.min(session, cap || session, Number(candidate.topic.estimatedMinutes || session)));
    const startTime = period.start;
    suggestions.push({
      title: `Study ${candidate.topic.name}`,
      description: candidate.topic.description || '',
      subjectId: candidate.subject.id,
      subjectName: candidate.subject.name,
      subjectColor: candidate.subject.color,
      chapterId: candidate.chapter.id,
      chapterName: candidate.chapter.name,
      topicId: candidate.topic.id,
      topicName: candidate.topic.name,
      scheduledDate: date,
      startTime,
      endTime: addMinutes(startTime, duration),
      durationMinutes: duration,
      priority: candidate.topic.priority || candidate.subject.priority || 'Medium',
      deadline: candidate.topic.targetCompletionDate || candidate.subject.targetCompletionDate || '',
      notes: '',
    });
  }
  return suggestions;
}

function findConflicts(plans, values, dates, exceptId) {
  const start = timeMinutes(values.startTime);
  const end = timeMinutes(values.endTime);
  return plans.filter((plan) => plan.id !== exceptId && dates.includes(plan.scheduledDate) && start < timeMinutes(plan.endTime) && end > timeMinutes(plan.startTime));
}

function recurringDates(start, until, frequency) {
  const dates = [];
  const anchor = parseDate(start);
  for (let date = anchor; localDateKey(date) <= until && dates.length < 90; date = addDays(date, 1)) {
    if (frequency === 'daily' || (frequency === 'weekly' && date.getDay() === anchor.getDay())) dates.push(localDateKey(date));
  }
  return dates;
}

function weekDates(date) {
  const current = parseDate(date);
  const sunday = addDays(current, -current.getDay());
  return Array.from({ length: 7 }, (_, index) => addDays(sunday, index));
}

function monthGrid(date) {
  const current = parseDate(date);
  const first = new Date(current.getFullYear(), current.getMonth(), 1);
  const start = addDays(first, -first.getDay());
  const count = Math.ceil((new Date(current.getFullYear(), current.getMonth() + 1, 0).getDate() + first.getDay()) / 7) * 7;
  return Array.from({ length: count }, (_, index) => addDays(start, index));
}

function periodLabel(date, view) {
  const current = parseDate(date);
  if (view === 'day') return formatDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (view === 'month') return formatDate(date, { month: 'long', year: 'numeric' });
  const dates = weekDates(date);
  const first = dates[0]; const last = dates[6];
  if (first.getMonth() === last.getMonth()) return `${formatDate(localDateKey(first), { month: 'long' })} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`;
  return `${formatDate(localDateKey(first), { month: 'short', day: 'numeric' })} – ${formatDate(localDateKey(last), { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

function shiftDate(date, view, direction) {
  const current = parseDate(date);
  if (view === 'day') return localDateKey(addDays(current, direction));
  if (view === 'week') return localDateKey(addDays(current, direction * 7));
  return localDateKey(new Date(current.getFullYear(), current.getMonth() + direction, 1));
}

function localDateKey(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function parseDate(value) { const [year, month, day] = value.split('-').map(Number); return new Date(year, month - 1, day); }
function addDays(date, amount) { const next = new Date(date); next.setDate(next.getDate() + amount); return next; }
function daysBetween(start, end) { return Math.round((parseDate(end) - parseDate(start)) / 86400000); }
function addMinutes(time, minutes) { const value = timeMinutes(time) + Number(minutes || 0); return `${String(Math.floor(value / 60) % 24).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
function timeMinutes(value = '00:00') { const [hours, minutes] = value.split(':').map(Number); return hours * 60 + minutes; }
function formatDuration(minutes = 0) { const value = Number(minutes || 0); const hours = Math.floor(value / 60); const remainder = value % 60; return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${remainder} min`; }
function formatTime(value = '00:00') { const [hours, minutes] = value.split(':').map(Number); return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(2020, 0, 1, hours, minutes)); }
function formatDate(value, options = { month: 'short', day: 'numeric' }) { return new Intl.DateTimeFormat('en', options).format(parseDate(value)); }
function isPast(plan) { return isTaskOpen(plan) && `${plan.scheduledDate}T${plan.endTime}` < `${localDateKey(new Date())}T${new Date().toTimeString().slice(0, 5)}`; }
function subjectErrorMessage(subjects, subjectId) { return subjectId && !subjects.some((subject) => subject.id === subjectId) ? 'This subject is no longer active. Choose another subject or make this a general activity.' : ''; }
