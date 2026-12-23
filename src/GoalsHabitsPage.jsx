import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck,
  Clock3, Flag, Flame, History, LoaderCircle, MoreHorizontal, Pause, Pencil,
  Plus, RotateCcw, Sparkles, Target, Trash2, TrendingUp, X,
} from 'lucide-react';
import {
  dateKey, goalAchievement, goalProgress, habitConsistency, habitDays, habitDueToday, habitStreak,
  isHabitAutoSuggested, isHabitScheduled, weekStartKey,
} from './goalHabitLogic.js';
import './goalsHabits.css';

const categories = ['Study time', 'Subject and topic completion', 'Examination preparation', 'Task completion', 'Revision', 'Learning consistency', 'Personal learning goals'];
const templates = [
  { title: 'Study 2 hours daily', category: 'Study time', measurement: 'studyTime', period: 'daily', targetValue: 2, unit: 'hours', description: 'Build a steady daily study rhythm.' },
  { title: 'Complete 5 chapters this week', category: 'Subject and topic completion', measurement: 'topics', period: 'total', targetValue: 5, unit: 'topics', description: 'Move through five chapters or topic groups this week.' },
  { title: 'Revise 10 topics', category: 'Revision', measurement: 'revision', targetValue: 10, unit: 'topics', description: 'Work through topics that need another review.' },
  { title: 'Study 20 hours this month', category: 'Study time', measurement: 'studyTime', period: 'monthly', targetValue: 20, unit: 'hours', description: 'Record focused study time across your subjects.' },
  { title: 'Complete a syllabus before an examination', category: 'Examination preparation', measurement: 'topics', targetValue: 20, unit: 'topics', description: 'Choose a subject and track completed topics before your deadline.' },
];

const emptyGoal = () => ({ title: '', description: '', category: categories[0], priority: 'Medium', deadline: '', measurement: 'manual', period: 'total', targetValue: 10, unit: 'items', subjectId: '', subjectName: '', topicId: '', topicName: '', examId: '', examName: '', remindersEnabled: false, reminderTime: '09:00' });
const emptyHabit = () => ({ name: '', description: '', category: 'Study', frequency: 'daily', days: [0, 1, 2, 3, 4], targetPerWeek: 5, targetType: 'duration', targetDurationMinutes: 30, targetQuantity: 1, targetUnit: 'session', startDate: dateKey(), endDate: '', reminderTime: '18:00', remindersEnabled: false, subjectId: '', subjectName: '' });

export default function GoalsHabitsPage({ user, initialTab = 'goals' }) {
  const [goals, setGoals] = useState([]);
  const [habits, setHabits] = useState([]);
  const [records, setRecords] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [revisionRecords, setRevisionRecords] = useState([]);
  const [exams, setExams] = useState([]);
  const [examResults, setExamResults] = useState([]);
  const [examSyllabus, setExamSyllabus] = useState([]);
  const [topicStatuses, setTopicStatuses] = useState({});
  const [progressHistory, setProgressHistory] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState(initialTab);
  const [goalFilter, setGoalFilter] = useState('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [calendarDate, setCalendarDate] = useState(dateKey());

  useEffect(() => setTab(initialTab), [initialTab]);

  useEffect(() => {
    let active = true;
    let stops = [];
    Promise.all([import('./goalsHabitsStore.js'), import('./subjectStore.js'), import('./studyPlanStore.js'), import('./studySessionStore.js'), import('./revisionStore.js'), import('./examStore.js')]).then(([store, subjectStore, planStore, sessionStore, revisionStore, examStore]) => {
      if (!active) return;
      const onError = () => { if (active) { setLoadError('Some learning records could not be loaded. Check your connection and Firestore rules.'); setLoading(false); } };
      let ready = 0;
      const loaded = () => { ready += 1; if (active && ready >= 10) { setLoading(false); setLoadError(''); } };
      stops = [
        store.subscribeGoals(user.uid, (items) => { if (active) setGoals(items); loaded(); }, onError),
        store.subscribeHabits(user.uid, (items) => { if (active) setHabits(items); loaded(); }, onError),
        store.subscribeHabitRecords(user.uid, (items) => { if (active) setRecords(items); loaded(); }, onError),
        subjectStore.subscribeSubjects(user.uid, (items) => { if (active) setSubjects(items); loaded(); }, onError),
        planStore.subscribeStudyPlans(user.uid, (items) => { if (active) setTasks(items); loaded(); }, onError),
        sessionStore.subscribeStudySessions(user.uid, (items) => { if (active) setSessions(items); loaded(); }, onError),
        revisionStore.subscribeRevisionRecords(user.uid, (items) => { if (active) setRevisionRecords(items); loaded(); }, onError),
        examStore.subscribeExams(user.uid, (items) => { if (active) setExams(items); loaded(); }, onError),
        examStore.subscribeExamResults(user.uid, (items) => { if (active) setExamResults(items); loaded(); }, onError),
        examStore.subscribeExamSyllabus(user.uid, (items) => { if (active) setExamSyllabus(items); loaded(); }, onError),
      ];
    }).catch(() => { if (active) { setLoadError('Goals and habits are temporarily unavailable.'); setLoading(false); } });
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

  useEffect(() => {
    if (!goals.length) { setProgressHistory({}); return undefined; }
    let active = true;
    let stops = [];
    import('./goalsHabitsStore.js').then((store) => {
      if (!active) return;
      stops = goals.map((goal) => store.subscribeGoalProgressHistory(user.uid, goal.id, (items) => {
        if (active) setProgressHistory((current) => ({ ...current, [goal.id]: items }));
      }, () => {}));
    });
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [goals, user.uid]);

  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return undefined;
    const check = () => {
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = dateKey(now);
      const firedKey = `egiye-reminders-${user.uid}`;
      let fired = {};
      try { fired = JSON.parse(localStorage.getItem(firedKey) || '{}'); } catch { fired = {}; }
      const fire = (key, title, body) => {
        if (fired[key]) return;
        try { new Notification(title, { body, tag: key }); fired[key] = today; } catch { /* Browser notifications may be unavailable in this window. */ }
      };
      goals.filter((goal) => goal.status === 'active' && goal.remindersEnabled && goal.deadline && time >= (goal.reminderTime || '09:00')).forEach((goal) => {
        const daysLeft = Math.round((new Date(`${goal.deadline}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000);
        if ([0, 1, 3].includes(daysLeft)) fire(`goal-${goal.id}-${today}`, daysLeft ? `Goal due in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : 'Goal deadline today', goal.title);
      });
      goals.filter((goal) => goal.status === 'active').forEach((goal) => (goal.milestones || []).filter((milestone) => milestone.remindersEnabled && time >= (milestone.reminderTime || '09:00') && milestone.deadline).forEach((milestone) => {
        const daysLeft = Math.round((new Date(`${milestone.deadline}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000);
        if ([0, 1, 3].includes(daysLeft)) fire(`milestone-${goal.id}-${milestone.id}-${today}`, daysLeft ? `Milestone due in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : 'Milestone deadline today', milestone.title);
      }));
      habits.filter((habit) => habit.status === 'active' && habit.remindersEnabled && time >= (habit.reminderTime || '18:00') && habitDueToday(habit, records, today)).forEach((habit) => {
        fire(`habit-${habit.id}-${today}`, 'A habit you planned for today', habit.name);
      });
      try { localStorage.setItem(firedKey, JSON.stringify(fired)); } catch { /* Reminders still work for this page session. */ }
    };
    check();
    const interval = window.setInterval(check, 30_000);
    return () => window.clearInterval(interval);
  }, [goals, habits, records, user.uid]);

  const data = useMemo(() => ({ sessions, tasks, subjects, topicStatuses, revisionRecords, exams, examResults, examSyllabus }), [sessions, tasks, subjects, topicStatuses, revisionRecords, exams, examResults, examSyllabus]);
  const today = dateKey();
  const activeGoals = goals.filter((goal) => goal.status === 'active');
  const completeGoals = goals.filter((goal) => goal.status === 'completed');
  const inProgressGoals = activeGoals.filter((goal) => { const percent = goalProgress(goal, data).percent; return percent > 0 && percent < 100; });
  const overdue = activeGoals.filter((goal) => goal.deadline && goal.deadline < today && goal.status === 'active');
  const upcoming = activeGoals.filter((goal) => goal.deadline && goal.deadline >= today && goal.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline));
  const todaysHabits = habits.filter((habit) => habitDueToday(habit, records, today));
  const activeHabitIdsToday = new Set(habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const completedToday = records.filter((record) => record.date === today && record.status === 'completed' && activeHabitIdsToday.has(record.habitId)).length;
  const overallProgress = activeGoals.length ? activeGoals.reduce((sum, goal) => sum + goalProgress(goal, data).percent, 0) / activeGoals.length : 0;
  const filteredGoals = goals.filter((goal) => (goalFilter === 'all' || goal.status === goalFilter) && (categoryFilter === 'all' || goal.category === categoryFilter));

  useEffect(() => {
    if (loading) return;
    let active = true;
    import('./goalsHabitsStore.js').then(({ syncAutomaticGoalProgress }) => {
      if (active) goals.filter((goal) => goal.status === 'active' && !['manual', 'milestones'].includes(goal.measurement)).forEach((goal) => {
        syncAutomaticGoalProgress(user.uid, goal, goalAchievement(goal, data)).catch(() => {});
      });
    });
    return () => { active = false; };
  }, [data, goals, loading, user.uid]);

  const runAction = async (action, success) => {
    setSaving(true); setMessage('');
    try { await action(); setMessage(success); setModal(null); }
    catch (error) { setMessage(error?.message || 'That update could not be saved.'); }
    finally { setSaving(false); }
  };
  const recordOccurrence = (habit, date, status, notes = '') => {
    const nextRecords = [...records.filter((record) => !(record.habitId === habit.id && record.date === date)), { habitId: habit.id, date, status }];
    const streak = habitStreak(habit, nextRecords, date);
    return import('./goalsHabitsStore.js').then((store) => store.recordHabitOccurrence(user.uid, habit, date, status, notes, streak));
  };
  const createFromTemplate = (template) => setModal({ type: 'goal', value: { ...emptyGoal(), ...template, reminderTime: '09:00' } });
  const enableReminders = async () => {
    if (!('Notification' in window)) { setMessage('This browser does not support system notifications.'); return; }
    const result = await Notification.requestPermission();
    setMessage(result === 'granted' ? 'Browser reminders are enabled for this device.' : 'Browser permission was not granted. You can change it in your browser settings.');
  };

  return <div className="gh-page">
    <header className="gh-heading"><div><div className="eyebrow">A LITTLE PROGRESS ADDS UP</div><h1>Goals &amp; habits</h1><p>Choose a direction, make room for a rhythm, and notice what you have done.</p></div><div className="gh-heading-actions"><button className="gh-secondary" onClick={enableReminders}><Bell size={15} /> Enable browser reminders</button><button className="gh-primary" onClick={() => setModal({ type: 'goal', value: emptyGoal() })}><Plus size={16} /> New goal</button></div></header>
    {message && <div className={`gh-message ${message.includes('could not') || message.includes('not granted') ? 'gh-message-error' : ''}`} role="status">{message}<button aria-label="Dismiss message" onClick={() => setMessage('')}><X size={15} /></button></div>}
    {loadError && <div className="gh-error"><strong>Some information is unavailable.</strong><span>{loadError}</span><small>Confirm the goals, habits, and habitRecords rules in firestore.rules are published.</small></div>}
    <section className="gh-stat-grid" aria-label="Goals and habits overview">
      <Stat icon={Target} label="Active goals" value={loading ? '…' : activeGoals.length} note="Currently in motion" />
      <Stat icon={Check} label="Completed goals" value={loading ? '…' : completeGoals.length} note="Saved achievements" />
      <Stat icon={TrendingUp} label="In progress" value={loading ? '…' : inProgressGoals.length} note="Goals with recorded progress" />
      <Stat icon={Clock3} label="Overdue" value={loading ? '…' : overdue.length} note="Active goals past deadline" />
      <Stat icon={CalendarDays} label="Upcoming deadlines" value={loading ? '…' : upcoming.length} note={upcoming[0] ? `${upcoming[0].title} · ${formatDate(upcoming[0].deadline)}` : 'Nothing due soon'} />
      <Stat icon={TrendingUp} label="Overall progress" value={loading ? '…' : `${Math.round(overallProgress)}%`} note="Across active goals" />
      <Stat icon={Flame} label="Today’s habits" value={loading ? '…' : `${completedToday}/${todaysHabits.length}`} note={`${habits.filter((item) => item.status === 'active').length} active habits`} />
    </section>

    <nav className="gh-tabs" aria-label="Goals and habits sections">{[['goals', 'Goals', Target], ['habits', 'Habits', RotateCcw], ['review', 'Weekly review', CalendarDays], ['history', 'Achievement history', History]].map(([id, label, Icon]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={16} />{label}</button>)}</nav>

    {loading && <div className="gh-loading"><LoaderCircle size={20} className="gh-spin" />Loading your goals, habits, and study records…</div>}
    {!loading && tab === 'goals' && <>
      <div className="gh-section-heading"><div><h2>Your goals</h2><p>Progress uses saved study time, topic status, task status, revision completions, or your manual updates.</p></div><div className="gh-filter-row"><select aria-label="Filter goals by status" value={goalFilter} onChange={(event) => setGoalFilter(event.target.value)}><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="archived">Archived</option><option value="all">All statuses</option></select><select aria-label="Filter goals by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div></div>
      <div className="gh-template-strip"><div><Sparkles size={16} /><span><strong>Start from a template</strong><small>Customise the details before saving.</small></span></div>{templates.slice(0, 4).map((item) => <button key={item.title} onClick={() => createFromTemplate(item)}>{item.title}</button>)}</div>
      {filteredGoals.length ? <div className="gh-goal-grid">{filteredGoals.map((goal) => <GoalCard key={goal.id} goal={goal} data={data} onEdit={() => setModal({ type: 'goal', value: goal })} onStatus={(status) => runAction(() => import('./goalsHabitsStore.js').then((store) => store.setGoalStatus(user.uid, goal, status)), `Goal ${status}.`)} onDelete={() => setModal({ type: 'confirm-goal-delete', goal })} onProgress={() => setModal({ type: 'progress', goal, value: Number(goal.manualValue || 0) })} onMilestone={(milestone) => setModal({ type: 'milestone', goal, value: milestone || { title: '', deadline: '', completed: false } })} onMilestoneDelete={(milestone) => setModal({ type: 'confirm-milestone-delete', goal, milestone })} />)}</div> : <Empty icon={Target} title="No goals in this view yet" text="Create a goal or choose a template to give your next study step a clear target." action="Create a goal" onClick={() => setModal({ type: 'goal', value: emptyGoal() })} />}
      {goals.flatMap((goal) => (goal.milestones || []).filter((item) => item.completed).map((item) => ({ goal, item }))).length > 0 && <section className="gh-recent-milestones"><div><h3>Recently completed milestones</h3><a href="/goals">Keep going <ArrowRight size={13} /></a></div>{goals.flatMap((goal) => (goal.milestones || []).filter((item) => item.completed).map((item) => ({ goal, item }))).sort((a, b) => Number(b.item.completedAtMs || 0) - Number(a.item.completedAtMs || 0)).slice(0, 3).map(({ goal, item }) => <article key={`${goal.id}-${item.id}`}><span><Check size={14} /></span><div><strong>{item.title}</strong><small>{goal.title}</small></div><time>{item.completedAtMs ? formatDate(item.completedAtMs) : 'Completed'}</time></article>)}</section>}
    </>}

    {!loading && tab === 'habits' && <>
      <div className="gh-section-heading"><div><h2>Your habits</h2><p>Track small repeatable actions. Rest and excused days stay separate from completed days.</p></div><button className="gh-primary" onClick={() => setModal({ type: 'habit', value: emptyHabit() })}><Plus size={16} /> New habit</button></div>
      <div className="gh-habit-layout"><section className="gh-habit-list">{habits.length ? habits.map((habit) => <HabitCard key={habit.id} habit={habit} records={records} sessions={sessions} revisionRecords={revisionRecords} today={today} onEdit={() => setModal({ type: 'habit', value: habit })} onStatus={(status) => runAction(() => import('./goalsHabitsStore.js').then((store) => store.setHabitStatus(user.uid, habit.id, status)), `Habit ${status}.`)} onDelete={() => setModal({ type: 'confirm-habit-delete', habit })} onRecord={(date, status, notes) => runAction(() => recordOccurrence(habit, date, status, notes), status === 'completed' ? 'Habit completion saved.' : status === 'rest' ? 'Rest day saved.' : 'Excused day saved.')} />) : <Empty icon={RotateCcw} title="Create a rhythm that fits" text="Choose how often a habit happens and set a duration or quantity that feels manageable." action="Create a habit" onClick={() => setModal({ type: 'habit', value: emptyHabit() })} />}</section><HabitCalendar habits={habits} records={records} month={calendarMonth} selectedDate={calendarDate} onMonth={(month) => setCalendarMonth(month)} onSelect={setCalendarDate} onRecord={(habit, status) => runAction(() => recordOccurrence(habit, calendarDate, status), 'Habit calendar updated.')} /></div>
    </>}

    {!loading && tab === 'review' && <WeeklyReview goals={goals} habits={habits} records={records} sessions={sessions} tasks={tasks} data={data} />}
    {!loading && tab === 'history' && <AchievementHistory goals={goals} habits={habits} records={records} progressHistory={progressHistory} />}

    {modal?.type === 'goal' && <GoalForm uid={user.uid} initial={modal.value} subjects={subjects} exams={exams} busy={saving} onClose={() => setModal(null)} onSave={(values) => runAction(() => import('./goalsHabitsStore.js').then((store) => store.saveGoal(user.uid, modal.value.id, values)), modal.value.id ? 'Goal updated.' : 'Goal created.')} />}
    {modal?.type === 'habit' && <HabitForm initial={modal.value} subjects={subjects} busy={saving} onClose={() => setModal(null)} onSave={(values) => runAction(() => import('./goalsHabitsStore.js').then((store) => store.saveHabit(user.uid, modal.value.id, values)), modal.value.id ? 'Habit updated.' : 'Habit created.')} />}
    {modal?.type === 'progress' && <ProgressModal goal={modal.goal} value={modal.value} setValue={(value) => setModal({ ...modal, value })} busy={saving} onClose={() => setModal(null)} onSave={() => runAction(() => import('./goalsHabitsStore.js').then((store) => store.setManualGoalProgress(user.uid, modal.goal, modal.value)), 'Goal progress saved.')} />}
    {modal?.type === 'milestone' && <MilestoneModal goal={modal.goal} value={modal.value} busy={saving} onClose={() => setModal(null)} onSave={(value) => runAction(() => import('./goalsHabitsStore.js').then((store) => store.saveMilestone(user.uid, modal.goal.id, value)), 'Milestone saved.')} />}
    {modal?.type?.startsWith('confirm-') && <ConfirmModal modal={modal} busy={saving} onClose={() => setModal(null)} onConfirm={() => {
      if (modal.type === 'confirm-goal-delete') return runAction(() => import('./goalsHabitsStore.js').then((store) => store.deleteGoal(user.uid, modal.goal.id)), 'Goal and its progress history deleted.');
      if (modal.type === 'confirm-habit-delete') return runAction(() => import('./goalsHabitsStore.js').then((store) => store.deleteHabit(user.uid, modal.habit.id)), 'Habit deleted. Its completion history is preserved.');
      return runAction(() => import('./goalsHabitsStore.js').then((store) => store.deleteMilestone(user.uid, modal.goal.id, modal.milestone.id)), 'Milestone deleted.');
    }} />}
  </div>;
}

function Stat({ icon: Icon, label, value, note }) { return <article className="gh-stat"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong><p>{note}</p></div></article>; }
function Empty({ icon: Icon, title, text, action, onClick }) { return <div className="gh-empty"><span><Icon size={20} /></span><strong>{title}</strong><p>{text}</p>{action && <button className="gh-primary" onClick={onClick}><Plus size={15} />{action}</button>}</div>; }

function GoalCard({ goal, data, onEdit, onStatus, onDelete, onProgress, onMilestone, onMilestoneDelete }) {
  const progress = goalProgress(goal, data);
  const daysUntil = goal.deadline ? Math.round((new Date(`${goal.deadline}T12:00:00`) - new Date(`${dateKey()}T12:00:00`)) / 86400000) : null;
  const deadlineState = goal.deadline && goal.status === 'active' ? daysUntil < 0 ? 'Overdue' : daysUntil === 0 ? 'Due today' : daysUntil <= 3 ? `Due in ${daysUntil} day${daysUntil === 1 ? '' : 's'}` : `Due ${formatDate(goal.deadline)}` : '';
  const milestones = goal.milestones || [];
  const [open, setOpen] = useState(false);
  return <article className={`gh-goal-card ${goal.status === 'archived' ? 'gh-card-archived' : ''}`}>
    <div className="gh-card-top"><span className="gh-category-tag">{goal.category}</span><button className="gh-icon-button" aria-label={`Edit ${goal.title}`} onClick={onEdit}><Pencil size={15} /></button></div>
    <div className="gh-goal-title-row"><h3>{goal.title}</h3><span className={`gh-status gh-status-${goal.status}`}>{goal.status}</span></div>
    {goal.description && <p className="gh-card-description">{goal.description}</p>}
    <div className="gh-progress-label"><span>{formatQuantity(progress.actual, goal.unit)} of {formatQuantity(progress.target, goal.measurement === 'milestones' ? 'milestones' : goal.unit)}</span><strong>{Math.round(progress.percent)}%</strong></div>
    <div className="gh-progress-track" role="progressbar" aria-label={`${goal.title} progress`} aria-valuenow={Math.round(progress.percent)} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${progress.percent}%` }} /></div>
    <div className="gh-progress-details"><span><strong>{formatQuantity(progress.remaining, goal.measurement === 'milestones' ? 'milestones' : goal.unit)}</strong> remaining</span><span>{goal.measurement === 'manual' ? 'Manual progress' : goal.measurement === 'milestones' ? 'Milestone progress' : 'Based on saved records'}</span></div>
    {(goal.subjectName || goal.topicName || deadlineState) && <div className="gh-card-meta">{(goal.subjectName || goal.topicName) && <span>{[goal.subjectName, goal.topicName].filter(Boolean).join(' · ')}</span>}{deadlineState && <span className={deadlineState === 'Overdue' ? 'is-overdue' : ''}><CalendarDays size={13} />{deadlineState}</span>}</div>}
    {goal.measurement === 'manual' && ['active', 'paused'].includes(goal.status) && <button className="gh-progress-edit" onClick={onProgress}>Update manual progress <ArrowRight size={13} /></button>}
    <div className="gh-milestone-heading"><span>Milestones <b>{milestones.filter((item) => item.completed).length}/{milestones.length}</b></span><button onClick={() => onMilestone(null)}><Plus size={14} /> Add</button></div>
    {milestones.length > 0 && <div className={`gh-milestone-list ${open ? 'expanded' : ''}`}>{(open ? milestones : milestones.slice(0, 2)).map((item) => <div className={`gh-milestone ${item.completed ? 'done' : ''}`} key={item.id}><button aria-label={item.completed ? `Edit ${item.title}` : `Edit ${item.title}`} onClick={() => onMilestone(item)}>{item.completed ? <Check size={13} /> : <span />}</button><span><strong>{item.title}</strong>{item.deadline && <small>{formatDate(item.deadline)}</small>}</span><button className="gh-milestone-delete" aria-label={`Delete ${item.title}`} onClick={() => onMilestoneDelete(item)}><Trash2 size={13} /></button></div>)}</div>}
    {milestones.length > 2 && <button className="gh-show-more" onClick={() => setOpen(!open)}>{open ? 'Show less' : `Show ${milestones.length - 2} more`}</button>}
    <div className="gh-card-actions">{goal.status === 'active' && <button onClick={() => onStatus('paused')}><Pause size={14} /> Pause</button>}{goal.status === 'paused' && <button onClick={() => onStatus('active')}><RotateCcw size={14} /> Resume</button>}{goal.status !== 'completed' && goal.status !== 'archived' && <button onClick={() => onStatus('completed')}><Check size={14} /> Complete</button>}{goal.status !== 'archived' && <button onClick={() => onStatus('archived')}>Archive</button>}{goal.status === 'archived' && <button onClick={() => onStatus('active')}>Restore</button>}<button className="danger" onClick={onDelete}><Trash2 size={14} /></button></div>
  </article>;
}

function HabitCard({ habit, records, sessions, revisionRecords, today, onEdit, onStatus, onDelete, onRecord }) {
  const [noteDraft, setNoteDraft] = useState('');
  const streak = habitStreak(habit, records, today);
  const consistency = habitConsistency(habit, records, 30, today);
  const doneToday = records.some((record) => record.habitId === habit.id && record.date === today && record.status === 'completed');
  const suggestion = isHabitAutoSuggested(habit, sessions, records, today, revisionRecords);
  const days = habit.frequency === 'daily' ? 'Every day' : habit.frequency === 'weekly' ? `${habit.targetPerWeek} times per week` : (habit.days || []).map((day) => habitDays[day]).join(', ');
  return <article className={`gh-habit-card ${habit.status !== 'active' ? 'gh-card-archived' : ''}`}><div className="gh-habit-main"><span className="gh-habit-icon"><RotateCcw size={17} /></span><div className="gh-habit-copy"><div className="gh-habit-title"><h3>{habit.name}</h3><span className={`gh-status gh-status-${habit.status}`}>{habit.status}</span></div><p>{habit.description || `${days} · ${habit.targetType === 'quantity' ? `${habit.targetQuantity} ${habit.targetUnit || 'items'} target` : habit.targetDurationMinutes ? `${habit.targetDurationMinutes} min target` : habit.category}`}</p><small>{habit.subjectName ? `${habit.subjectName} · ` : ''}{days}{habit.endDate ? ` · through ${formatDate(habit.endDate)}` : ''}</small></div><div className="gh-habit-actions"><button className="gh-icon-button" aria-label={`Edit ${habit.name}`} onClick={onEdit}><Pencil size={15} /></button><button className="gh-icon-button danger" aria-label={`Delete ${habit.name}`} onClick={onDelete}><Trash2 size={15} /></button></div></div>
    <div className="gh-habit-stats"><div><Flame size={15} /><strong>{streak.current}</strong><small>current</small></div><div><Flag size={15} /><strong>{streak.longest}</strong><small>longest</small></div><div><TrendingUp size={15} /><strong>{Math.round(consistency)}%</strong><small>30-day</small></div></div>
    {suggestion && <div className="gh-auto-suggestion"><Sparkles size={14} /><span>{String(habit.category || '').toLowerCase() === 'revision' ? 'Your topic revision records met this habit’s target today.' : `A study session met this habit’s ${habit.targetDurationMinutes}-minute target today.`}</span><button onClick={() => onRecord(today, 'completed')}>Confirm completion</button></div>}
    <div className="gh-habit-footer"><span>{doneToday ? <><CircleCheck size={14} /> Completed today</> : `${habit.category}${habit.remindersEnabled ? ` · reminder ${habit.reminderTime}` : ''}`}</span>{habit.status === 'active' && habitDueToday(habit, records, today) && <input className="gh-habit-note" maxLength="500" value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Completion note (optional)" aria-label={`Completion note for ${habit.name}`} />}<div>{habit.status === 'active' && !doneToday && habitDueToday(habit, records, today) && <button className="gh-small-primary" onClick={() => { onRecord(today, 'completed', noteDraft); setNoteDraft(''); }}><Check size={14} /> Mark done</button>}{habit.status === 'active' && habitDueToday(habit, records, today) && <button onClick={() => onRecord(today, 'rest', noteDraft)}>Rest day</button>}{habit.status === 'active' && habitDueToday(habit, records, today) && <button onClick={() => onRecord(today, 'excused', noteDraft)}>Excused</button>}{habit.status === 'active' ? <button onClick={() => onStatus('paused')}><Pause size={13} /> Pause</button> : habit.status === 'paused' ? <button onClick={() => onStatus('active')}><RotateCcw size={13} /> Resume</button> : null}{['active', 'paused'].includes(habit.status) && <button onClick={() => onStatus('completed')}><Check size={13} /> Finish habit</button>}{habit.status === 'completed' && <button onClick={() => onStatus('active')}><RotateCcw size={13} /> Reactivate</button>}</div></div>
  </article>;
}

function HabitCalendar({ habits, records, month, selectedDate, onMonth, onSelect, onRecord }) {
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const first = new Date(year, monthIndex, 1);
  const gridStart = new Date(year, monthIndex, 1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, index) => { const day = new Date(gridStart); day.setDate(day.getDate() + index); return day; });
  const recordFor = (habit, date) => records.find((record) => record.habitId === habit.id && record.date === date);
  const selectedHabits = habits.filter((habit) => isHabitScheduled(habit, selectedDate) && (habit.frequency !== 'weekly' || habitDueToday(habit, records, selectedDate) || recordFor(habit, selectedDate)));
  return <section className="gh-calendar panel"><div className="gh-calendar-header"><div><h2>Habit calendar</h2><p>Completed, missed, planned rest, and excused days</p></div><div className="gh-month-nav"><button aria-label="Previous month" onClick={() => onMonth(new Date(year, monthIndex - 1, 1))}><ChevronLeft size={17} /></button><strong>{month.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</strong><button aria-label="Next month" onClick={() => onMonth(new Date(year, monthIndex + 1, 1))}><ChevronRight size={17} /></button></div></div><div className="gh-calendar-grid"><div className="gh-calendar-weekdays">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}</div><div className="gh-calendar-days">{cells.map((day) => { const key = dateKey(day); const inMonth = day.getMonth() === monthIndex; const dayHabits = habits.filter((habit) => habit.status === 'active' && (habit.frequency === 'weekly' ? isHabitScheduled(habit, key) && habitDueToday(habit, records, key) : isHabitScheduled(habit, key))); const dayRecords = records.filter((record) => record.date === key); const done = dayRecords.filter((item) => item.status === 'completed').length; const missed = key < dateKey() ? dayHabits.filter((habit) => habit.frequency !== 'weekly' && !recordFor(habit, key)).length : 0; const rest = dayRecords.some((item) => item.status === 'rest'); const excused = dayRecords.some((item) => item.status === 'excused'); return <button key={key} className={`${inMonth ? '' : 'outside'} ${key === selectedDate ? 'selected' : ''} ${key === dateKey() ? 'today' : ''}`} onClick={() => onSelect(key)}><strong>{day.getDate()}</strong>{dayHabits.length > 0 && <small>{done}/{dayHabits.length}</small>}<span>{done > 0 && <i className="completed-dot" />}{missed > 0 && <i className="missed-dot" />}{rest && <i className="rest-dot" />}{excused && <i className="excused-dot" />}</span></button>; })}</div></div><div className="gh-calendar-legend"><span><i className="completed-dot" /> Completed</span><span><i className="missed-dot" /> Missed</span><span><i className="rest-dot" /> Planned rest</span><span><i className="excused-dot" /> Excused</span></div><div className="gh-calendar-detail"><div><strong>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</strong><small>{selectedHabits.length} scheduled habit{selectedHabits.length === 1 ? '' : 's'}</small></div>{selectedHabits.length ? selectedHabits.map((habit) => { const record = recordFor(habit, selectedDate); return <div className="gh-calendar-habit" key={habit.id}><span><strong>{habit.name}</strong><small>{record?.status === 'completed' ? 'Completed' : record?.status === 'rest' ? 'Planned rest' : record?.status === 'excused' ? 'Excused' : selectedDate < dateKey() ? 'Missed' : 'Planned'}</small></span>{!record && selectedDate <= dateKey() && <div><button onClick={() => onRecord(habit, 'completed')}>Done</button><button onClick={() => onRecord(habit, 'rest')}>Rest</button><button onClick={() => onRecord(habit, 'excused')}>Excuse</button></div>}</div>; }) : <p>No habits are scheduled for this day. A quiet day can be part of a balanced plan.</p>}</div></section>;
}

function WeeklyReview({ goals, habits, records, sessions, tasks, data }) {
  const today = dateKey();
  const end = new Date(`${today}T12:00:00`);
  const startDate = new Date(end); startDate.setDate(startDate.getDate() - 6);
  const start = dateKey(startDate);
  const weeklySessions = sessions.filter((session) => session.status === 'completed' && dateKey(new Date(Number(session.startedAtMs || 0))) >= start && dateKey(new Date(Number(session.startedAtMs || 0))) <= today);
  const studyMinutes = Math.round(weeklySessions.reduce((sum, item) => sum + Number(item.actualStudySeconds || 0), 0) / 60);
  const weekRecords = records.filter((record) => record.date >= start && record.date <= today);
  const planned = habits.filter((habit) => habit.status === 'active').reduce((sum, habit) => sum + (habit.frequency === 'weekly' ? Number(habit.targetPerWeek || 1) : Array.from({ length: 7 }, (_, index) => { const date = new Date(startDate); date.setDate(date.getDate() + index); return isHabitScheduled(habit, dateKey(date)) ? 1 : 0; }).reduce((a, b) => a + b, 0)), 0);
  const activeHabitIds = new Set(habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const completed = weekRecords.filter((item) => activeHabitIds.has(item.habitId) && item.status === 'completed').length;
  const achieved = goals.filter((goal) => goal.status === 'completed' && timestampDateKey(goal.completedAt) >= start && timestampDateKey(goal.completedAt) <= today);
  const partial = goals.filter((goal) => ['active', 'paused'].includes(goal.status) && goalProgress(goal, data).percent > 0);
  const unfinished = goals.filter((goal) => ['active', 'paused'].includes(goal.status) && goalProgress(goal, data).percent === 0);
  const overdueGoals = goals.filter((goal) => goal.status === 'active' && goal.deadline && goal.deadline < today);
  const milestoneDone = goals.flatMap((goal) => (goal.milestones || []).filter((item) => item.completed && dateKey(new Date(Number(item.completedAtMs || 0))) >= start).map((item) => ({ goal, item })));
  const weeklyTargetGoals = goals.filter((goal) => goal.measurement === 'studyTime' && goal.status === 'active' && ['daily', 'weekly'].includes(goal.period));
  const weeklyTargetProgress = weeklyTargetGoals.map((goal) => {
    const seconds = weeklySessions.filter((session) => !goal.subjectId || session.subjectId === goal.subjectId).reduce((sum, session) => sum + Number(session.actualStudySeconds || 0), 0);
    const actual = seconds / 3600;
    const target = Number(goal.targetValue || 0) * (goal.period === 'daily' ? 7 : 1);
    return { goal, actual: Math.min(target, actual), target, percent: target ? Math.min(100, actual / target * 100) : 0 };
  });
  const suggestions = [];
  if (planned && completed < planned * 0.5) suggestions.push('Try choosing fewer habit days next week so the plan matches the time you have.');
  if (unfinished.length) suggestions.push('Pick one unfinished goal and make its next milestone small enough to complete in one study block.');
  if (overdueGoals.length) suggestions.push(`Review ${overdueGoals.length} overdue goal${overdueGoals.length === 1 ? '' : 's'} and decide whether to adjust the date or split the next step.`);
  if (partial.length && !unfinished.length) suggestions.push('Your goals are moving. Keep the same pace or add one small milestone for next week.');
  if (weeklyTargetProgress.length) suggestions.push(`Weekly study targets: ${weeklyTargetProgress.map(({ goal, actual, target }) => `${goal.title} · ${formatQuantity(actual, 'h')} of ${formatQuantity(target, 'h')}`).join(' / ')}.`);
  if (!suggestions.length) suggestions.push('Choose one small goal for next week, or keep building on what worked.');
  return <><div className="gh-section-heading"><div><h2>Weekly review</h2><p>{formatDate(start, { month: 'short', day: 'numeric' })} – {formatDate(today, { month: 'short', day: 'numeric' })} · based on saved records</p></div><span className="gh-review-badge"><Sparkles size={15} /> Your week, at a glance</span></div><div className="gh-review-stats"><Stat icon={Check} label="Goals achieved" value={achieved.length} note="Marked complete" /><Stat icon={TrendingUp} label="Goals in progress" value={partial.length} note={`${unfinished.length} not started yet`} /><Stat icon={Clock3} label="Study time" value={formatDuration(studyMinutes)} note="Saved completed sessions" /><Stat icon={CircleCheck} label="Habit consistency" value={planned ? `${Math.min(100, Math.round(completed / planned * 100))}%` : '—'} note={`${Math.min(planned, completed)} of ${planned} scheduled habit days`} /></div><div className="gh-review-columns"><section className="gh-review-panel"><h3>Goal progress</h3><div className="gh-review-list">{[...achieved, ...partial, ...unfinished].slice(0, 8).map((goal) => <div key={goal.id}><span className={`gh-review-mark ${goal.status === 'completed' ? 'done' : ''}`}>{goal.status === 'completed' ? <Check size={13} /> : <Target size={13} />}</span><span><strong>{goal.title}</strong><small>{goal.status === 'completed' ? 'Achieved' : `${Math.round(goalProgress(goal, data).percent)}% · ${goal.category}`}</small></span><b>{goal.status === 'completed' ? 'Done' : `${Math.round(goalProgress(goal, data).percent)}%`}</b></div>)}</div>{!goals.length && <p className="gh-review-empty">Create a goal to see your progress here.</p>}</section><section className="gh-review-panel"><h3>Habit consistency</h3><div className="gh-review-list">{habits.filter((habit) => habit.status === 'active').map((habit) => <div key={habit.id}><span className="gh-review-mark"><Flame size={13} /></span><span><strong>{habit.name}</strong><small>{habitStreak(habit, records, today).current} in a row · {habit.frequency}</small></span><b>{Math.round(habitConsistency(habit, records, 7, today))}%</b></div>)}</div>{!habits.length && <p className="gh-review-empty">Habits you track will show here.</p>}</section></div><section className="gh-review-panel gh-attention"><h3>Completed milestones</h3>{milestoneDone.length ? <div className="gh-review-list">{milestoneDone.slice(-5).reverse().map(({ goal, item }) => <div key={`${goal.id}-${item.id}`}><span className="gh-review-mark done"><Check size={13} /></span><span><strong>{item.title}</strong><small>{goal.title}</small></span><b>Done</b></div>)}</div> : <p className="gh-review-empty">Small milestones make larger goals easier to work through.</p>}</section><section className="gh-suggestion-panel"><span><Sparkles size={17} /></span><div><h3>A gentle idea for next week</h3>{suggestions.map((text) => <p key={text}>{text}</p>)}{weeklyTargetGoals.length > 0 && <small>Study time totals come from {weeklySessions.length} completed session{weeklySessions.length === 1 ? '' : 's'}; task progress comes from saved task records.</small>}</div></section></>;
}

function AchievementHistory({ goals, habits, records, progressHistory }) {
  const completedGoalIds = new Set(goals.filter((goal) => goal.status === 'completed').map((goal) => goal.id));
  const completedGoals = goals.filter((goal) => goal.status === 'completed').map((goal) => ({ date: goal.completedAt, title: goal.title, label: 'Goal completed', detail: goal.category }));
  const events = Object.entries(progressHistory || {}).flatMap(([goalId, items]) => items.map((item) => ({ goalId, ...item })));
  const historicGoals = events.filter((item) => item.type === 'status' && item.status === 'completed' && !completedGoalIds.has(item.goalId)).map((item) => ({ date: item.createdAt, title: item.title || 'Goal', label: 'Goal completed', detail: 'Archived achievement' }));
  const currentMilestoneKeys = new Set(goals.flatMap((goal) => (goal.milestones || []).filter((item) => item.completed).map((item) => `${goal.id}:${item.title}`)));
  const milestoneEventKeys = new Set(events.filter((item) => item.type === 'milestone-completed').map((item) => `${item.goalId}:${item.milestoneTitle}`));
  const milestones = goals.flatMap((goal) => (goal.milestones || []).filter((item) => item.completed).map((item) => ({ date: item.completedAtMs, title: item.title, label: 'Milestone completed', detail: goal.title })));
  const historicMilestones = events.filter((item) => item.type === 'milestone-completed' && !currentMilestoneKeys.has(`${item.goalId}:${item.milestoneTitle}`) || item.type === 'milestone-deleted' && item.milestoneWasCompleted && !milestoneEventKeys.has(`${item.goalId}:${item.milestoneTitle}`)).map((item) => ({ date: item.createdAt, title: item.milestoneTitle || 'Milestone', label: 'Milestone completed', detail: item.title || 'Goal' }));
  const habitHistory = records.flatMap((record) => {
    const name = record.habitName || habits.find((habit) => habit.id === record.habitId)?.name || 'Habit';
    const history = Array.isArray(record.history) ? record.history.filter((item) => item.status === 'completed') : [];
    const entries = history.length ? history : record.status === 'completed' ? [{ recordedAtMs: record.updatedAt, status: 'completed' }] : [];
    return entries.map((item) => ({ date: item.recordedAtMs || record.date, title: name, label: 'Habit completed', detail: [formatDate(record.date), item.notes].filter(Boolean).join(' · ') }));
  });
  const progress = events.filter((item) => ['progress', 'automatic-progress'].includes(item.type)).map((item) => ({ date: item.createdAt, title: item.title || 'Goal', label: item.type === 'automatic-progress' ? 'Measured progress' : 'Manual progress update', detail: `${formatQuantity(item.progressValue || 0, item.unit || 'items')} recorded` }));
  const list = [...completedGoals, ...historicGoals, ...milestones, ...historicMilestones, ...habitHistory, ...progress].sort((a, b) => timestampValue(b.date) - timestampValue(a.date));
  const historyHabits = new Map(habits.map((habit) => [habit.id, habit]));
  records.forEach((record) => {
    if (!historyHabits.has(record.habitId)) historyHabits.set(record.habitId, { id: record.habitId, name: record.habitName || 'Habit', frequency: record.frequency || 'daily', days: record.days || [], targetPerWeek: record.targetPerWeek || 1, startDate: record.startDate || record.date });
  });
  return <><div className="gh-section-heading"><div><h2>Achievement history</h2><p>A record of completed goals, milestone changes, habit days, and saved progress updates.</p></div></div><div className="gh-history-layout"><section className="gh-history-list">{list.length ? list.map((item, index) => <article key={`${item.label}-${item.title}-${index}`}><span><Check size={15} /></span><div><strong>{item.title}</strong><small>{item.label} · {item.detail}</small></div><time>{item.date ? formatDate(item.date) : 'Saved'}</time></article>) : <Empty icon={History} title="Your achievements will gather here" text="Completed goals, milestones, and habit records stay available for you to look back on." />}</section><aside className="gh-history-side"><span><Flame size={19} /></span><h3>Streak highlights</h3>{historyHabits.size ? [...historyHabits.values()].map((habit) => { const streak = habitStreak(habit, records); const saved = records.filter((record) => record.habitId === habit.id).reduce((best, record) => Math.max(best, Number(record.longestStreak || 0)), 0); return <div key={habit.id}><strong>{habit.name}</strong><small>{streak.current} current · longest streak</small><b>{Math.max(streak.longest, saved)} {Math.max(streak.longest, saved) === 1 ? 'occurrence' : 'occurrences'}</b></div>; }) : <p>Start a habit to build a streak history at your own pace.</p>}</aside></div></>;
}

function GoalForm({ uid, initial, subjects, exams, busy, onClose, onSave }) {
  const [value, setValue] = useState({ ...emptyGoal(), ...initial });
  const [topics, setTopics] = useState([]);
  useEffect(() => {
    let active = true;
    if (!value.subjectId) { setTopics([]); return undefined; }
    import('./subjectStore.js').then(({ getSubjectDetails }) => getSubjectDetails(uid, value.subjectId))
      .then((subject) => { if (active) setTopics((subject?.chapters || []).flatMap((chapter) => (chapter.topics || []).map((topic) => ({ id: topic.id, label: `${chapter.name} · ${topic.name}` })))); })
      .catch(() => { if (active) setTopics([]); });
    return () => { active = false; };
  }, [uid, value.subjectId]);
  useEffect(() => {
    if (value.measurement !== 'revision') return;
    const baseline = initial.id && initial.subjectId === value.subjectId && Number.isFinite(Number(initial.revisionBaseline))
      ? Number(initial.revisionBaseline)
      : subjects.filter((subject) => subject.status !== 'archived' && (!value.subjectId || subject.id === value.subjectId)).reduce((sum, subject) => sum + Number(subject.revisionTopicCount || 0), 0);
    if (Number(value.revisionBaseline || 0) !== baseline) setValue((current) => ({ ...current, revisionBaseline: baseline }));
  }, [initial.id, initial.revisionBaseline, initial.subjectId, subjects, value.measurement, value.revisionBaseline, value.subjectId]);
  const set = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  const measure = (next) => {
    const units = { studyTime: 'hours', topics: 'topics', tasks: 'tasks', revision: 'topics', examPreparation: '%', examResult: '%', manual: value.unit || 'items', milestones: 'milestones' };
    const examMeasure = ['examPreparation', 'examResult'].includes(next);
    setValue((current) => ({ ...current, measurement: next, unit: units[next], category: examMeasure ? 'Examination preparation' : current.category,
      revisionBaseline: next === 'revision' ? subjects.filter((subject) => subject.status !== 'archived' && (!current.subjectId || subject.id === current.subjectId)).reduce((sum, subject) => sum + Number(subject.revisionTopicCount || 0), 0) : current.revisionBaseline,
      targetValue: next === 'studyTime' ? 10 : next === 'milestones' ? 1 : next === 'examPreparation' ? 100 : next === 'examResult' ? 85 : next === 'topics' && current.topicId ? 1 : current.targetValue || 10,
      subjectId: examMeasure ? '' : current.subjectId, subjectName: examMeasure ? '' : current.subjectName, topicId: examMeasure ? '' : current.topicId, topicName: examMeasure ? '' : current.topicName,
      examId: examMeasure ? current.examId : '', examName: examMeasure ? current.examName : '',
    }));
  };
  const examMeasure = ['examPreparation', 'examResult'].includes(value.measurement);
  const chooseExam = (id) => {
    const exam = exams.find((item) => item.id === id);
    setValue((current) => ({ ...current, examId: id, examName: exam?.title || '', deadline: current.deadline || exam?.examDate || '' }));
  };
  return <Modal title={initial.id ? 'Edit goal' : 'Create a goal'} onClose={onClose}><form className="gh-form" onSubmit={(event) => { event.preventDefault(); onSave(value); }}>
    <label><span className="form-field-heading">Goal title <span className="required-star">*</span></span><input required maxLength="120" value={value.title} onChange={(event) => set('title', event.target.value)} placeholder="What would you like to achieve?" /></label>
    <label>Description<textarea maxLength="1200" value={value.description} onChange={(event) => set('description', event.target.value)} placeholder="Add a little context or break it down." /></label>
    <div className="gh-form-row"><label>Category<select value={value.category} onChange={(event) => set('category', event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label>Priority<select value={value.priority} onChange={(event) => set('priority', event.target.value)}>{['Low', 'Medium', 'High'].map((item) => <option key={item}>{item}</option>)}</select></label></div>
    <div className="gh-form-row"><label>Progress tracking<select value={value.measurement} onChange={(event) => measure(event.target.value)}><option value="studyTime">Study time from sessions</option><option value="topics">Completed topics</option><option value="tasks">Completed tasks</option><option value="revision">Topic revision completions</option><option value="examPreparation">Exam syllabus preparation</option><option value="examResult">Examination result</option><option value="manual">Manual updates</option><option value="milestones">Milestones</option></select></label><label>Target ({examMeasure ? '%' : value.unit || 'items'})<input type="number" min="1" max={examMeasure ? 100 : undefined} step="any" value={value.targetValue} onChange={(event) => set('targetValue', event.target.value)} /></label></div>
    {examMeasure && <label><span className="form-field-heading">Examination <span className="required-star">*</span></span><select required value={value.examId || ''} onChange={(event) => chooseExam(event.target.value)}><option value="">Choose an examination</option>{exams.filter((exam) => exam.status !== 'cancelled').map((exam) => <option key={exam.id} value={exam.id}>{exam.title} · {exam.subjectName || 'No subject'} · {exam.examDate}</option>)}</select><small>{value.measurement === 'examPreparation' ? 'Progress follows this examination’s linked syllabus topics.' : 'Progress follows the percentage saved with this examination result.'}</small></label>}
    {value.measurement === 'studyTime' && <label>Study-time period<select value={value.period || 'total'} onChange={(event) => set('period', event.target.value)}><option value="daily">Per day</option><option value="weekly">Per week</option><option value="monthly">Per month</option><option value="total">Since start date</option></select></label>}
    {value.measurement === 'manual' && <label>Target unit<input value={value.unit} onChange={(event) => set('unit', event.target.value)} placeholder="chapters, sessions, pages…" /></label>}
    {['studyTime', 'topics', 'tasks', 'revision'].includes(value.measurement) && <div className="gh-form-row"><label>Subject<select value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); setValue((current) => ({ ...current, subjectId: event.target.value, subjectName: subject?.name || '', topicId: '', topicName: '' })); }}><option value="">All subjects</option>{subjects.filter((item) => item.status !== 'archived').map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label><span className="form-field-heading">Topic <span className="optional-label">(optional)</span></span><select value={value.topicId || ''} onChange={(event) => { const topic = topics.find((item) => item.id === event.target.value); setValue((current) => ({ ...current, topicId: event.target.value, topicName: topic?.label || '', targetValue: topic ? 1 : current.targetValue, unit: topic ? 'topic' : current.unit })); }}><option value="">All topics for this subject</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.label}</option>)}</select></label></div>}
    <div className="gh-form-row"><label>Start date<input type="date" value={value.startDate || dateKey()} onChange={(event) => set('startDate', event.target.value)} /></label><label>Deadline<input type="date" value={value.deadline || ''} onChange={(event) => set('deadline', event.target.value)} /></label></div>
    <div className="gh-reminder-fields"><label className="gh-checkbox-label"><input type="checkbox" checked={Boolean(value.remindersEnabled)} onChange={(event) => set('remindersEnabled', event.target.checked)} /> Remind me about this deadline</label>{value.remindersEnabled && <label>Reminder time<input type="time" value={value.reminderTime || '09:00'} onChange={(event) => set('reminderTime', event.target.value)} /><small>Browser alerts run while Egiye is open on this device.</small></label>}</div>
    <div className="gh-modal-actions"><button type="button" className="gh-secondary" onClick={onClose}>Cancel</button><button type="submit" className="gh-primary" disabled={busy || (examMeasure && !value.examId)}>{busy ? 'Saving…' : initial.id ? 'Save changes' : 'Create goal'}</button></div>
  </form></Modal>;
}

function HabitForm({ initial, subjects, busy, onClose, onSave }) {
  const [value, setValue] = useState({ ...emptyHabit(), ...initial });
  const set = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  const toggleDay = (day) => set('days', value.days.includes(day) ? value.days.filter((item) => item !== day) : [...value.days, day]);
  return <Modal title={initial.id ? 'Edit habit' : 'Create a habit'} onClose={onClose}><form className="gh-form" onSubmit={(event) => { event.preventDefault(); onSave(value); }}><label><span className="form-field-heading">Habit name <span className="required-star">*</span></span><input required maxLength="100" value={value.name} onChange={(event) => set('name', event.target.value)} placeholder="e.g. Practise Mathematics" /></label><label>Description<textarea value={value.description} onChange={(event) => set('description', event.target.value)} placeholder="What will this habit look like?" /></label><div className="gh-form-row"><label>Category<input value={value.category} onChange={(event) => set('category', event.target.value)} placeholder="Study, reading, revision…" /></label><label>Frequency<select value={value.frequency} onChange={(event) => set('frequency', event.target.value)}><option value="daily">Daily</option><option value="weekdays">Specific weekdays</option><option value="weekly">Weekly target</option><option value="custom">Custom weekdays</option></select></label></div>{['weekdays', 'custom'].includes(value.frequency) && <div className="gh-day-picker" aria-label="Preferred weekdays">{habitDays.map((day, index) => <button type="button" key={day} className={value.days.includes(index) ? 'selected' : ''} onClick={() => toggleDay(index)}>{day.slice(0, 3)}</button>)}</div>}{value.frequency === 'weekly' && <label>Weekly completion target<input type="number" min="1" max="7" value={value.targetPerWeek} onChange={(event) => set('targetPerWeek', event.target.value)} /></label>}<label>Target type<select value={value.targetType || 'duration'} onChange={(event) => set('targetType', event.target.value)}><option value="duration">Duration</option><option value="quantity">Quantity</option></select></label>{value.targetType === 'quantity' ? <div className="gh-form-row"><label>Target quantity<input type="number" min="1" value={value.targetQuantity || 1} onChange={(event) => set('targetQuantity', event.target.value)} /></label><label>Unit<input value={value.targetUnit || ''} onChange={(event) => set('targetUnit', event.target.value)} placeholder="pages, exercises, cards…" /></label></div> : <label>Target duration (minutes)<input type="number" min="1" value={value.targetDurationMinutes || 30} onChange={(event) => set('targetDurationMinutes', event.target.value)} /><small>Study sessions can suggest completion when this target is met.</small></label>}<label><span className="form-field-heading">Subject <span className="optional-label">(optional)</span></span><select value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); setValue((current) => ({ ...current, subjectId: event.target.value, subjectName: subject?.name || '' })); }}><option value="">Any subject</option>{subjects.filter((item) => item.status !== 'archived').map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><div className="gh-form-row"><label>Start date<input type="date" value={value.startDate || dateKey()} onChange={(event) => set('startDate', event.target.value)} /></label><label><span className="form-field-heading">End date <span className="optional-label">(optional)</span></span><input type="date" value={value.endDate || ''} onChange={(event) => set('endDate', event.target.value)} /></label></div><div className="gh-reminder-fields"><label className="gh-checkbox-label"><input type="checkbox" checked={Boolean(value.remindersEnabled)} onChange={(event) => set('remindersEnabled', event.target.checked)} /> Remind me on scheduled days</label>{value.remindersEnabled && <label>Reminder time<input type="time" value={value.reminderTime || '18:00'} onChange={(event) => set('reminderTime', event.target.value)} /></label>}</div><div className="gh-modal-actions"><button type="button" className="gh-secondary" onClick={onClose}>Cancel</button><button type="submit" className="gh-primary" disabled={busy}>{busy ? 'Saving…' : initial.id ? 'Save changes' : 'Create habit'}</button></div></form></Modal>;
}

function ProgressModal({ goal, value, setValue, busy, onClose, onSave }) { return <Modal title="Update goal progress" onClose={onClose}><div className="gh-form"><p className="gh-modal-copy">{goal.title} · target {goal.targetValue} {goal.unit}</p><label>Actual progress<input type="number" min="0" max={goal.targetValue} step="any" value={value} onChange={(event) => setValue(event.target.value)} /></label><div className="gh-modal-actions"><button className="gh-secondary" onClick={onClose}>Cancel</button><button className="gh-primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : 'Save progress'}</button></div></div></Modal>; }
function MilestoneModal({ goal, value, busy, onClose, onSave }) { const [draft, setDraft] = useState(value); return <Modal title={value.id ? 'Edit milestone' : 'Add milestone'} onClose={onClose}><form className="gh-form" onSubmit={(event) => { event.preventDefault(); onSave(draft); }}><p className="gh-modal-copy">Part of <strong>{goal.title}</strong></p><label><span className="form-field-heading">Milestone <span className="required-star">*</span></span><input required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label><label>Deadline<input type="date" value={draft.deadline || ''} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} /></label><label className="gh-checkbox-label"><input type="checkbox" checked={Boolean(draft.remindersEnabled)} onChange={(event) => setDraft({ ...draft, remindersEnabled: event.target.checked })} /> Remind me about this milestone</label>{draft.remindersEnabled && <label>Reminder time<input type="time" value={draft.reminderTime || '09:00'} onChange={(event) => setDraft({ ...draft, reminderTime: event.target.value })} /></label>}<label className="gh-checkbox-label"><input type="checkbox" checked={Boolean(draft.completed)} onChange={(event) => setDraft({ ...draft, completed: event.target.checked })} /> Mark as completed</label><div className="gh-modal-actions"><button type="button" className="gh-secondary" onClick={onClose}>Cancel</button><button type="submit" className="gh-primary" disabled={busy}>{busy ? 'Saving…' : 'Save milestone'}</button></div></form></Modal>; }
function ConfirmModal({ modal, busy, onClose, onConfirm }) { const isGoal = modal.type === 'confirm-goal-delete'; const isHabit = modal.type === 'confirm-habit-delete'; const title = isGoal ? modal.goal.title : isHabit ? modal.habit.name : modal.milestone.title; return <Modal title="Please confirm" onClose={onClose}><div className="gh-form"><p className="gh-modal-copy">Delete <strong>{title}</strong>? {isHabit ? 'Its completion history will be kept.' : isGoal ? 'Its progress history will also be deleted.' : 'This milestone will be removed from the goal.'}</p><div className="gh-modal-actions"><button className="gh-secondary" onClick={onClose}>Keep it</button><button className="gh-danger-button" disabled={busy} onClick={onConfirm}>{busy ? 'Deleting…' : 'Delete'}</button></div></div></Modal>; }
function Modal({ title, onClose, children }) { return <div className="gh-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="gh-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><div className="eyebrow">EGIYE · GOALS &amp; HABITS</div><h2>{title}</h2></div><button className="gh-icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></header>{children}</section></div>; }

function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) { if (!value) return 'No date'; if (typeof value?.toDate === 'function') return value.toDate().toLocaleDateString(undefined, options); if (typeof value === 'object' && typeof value.seconds === 'number') return new Date(value.seconds * 1000).toLocaleDateString(undefined, options); if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, options); const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Saved' : date.toLocaleDateString(undefined, options); }
function formatQuantity(value, unit) { const rounded = Number.isInteger(Number(value)) ? Number(value) : Math.round(Number(value) * 10) / 10; return `${rounded} ${unit || ''}`.trim(); }
function formatDuration(minutes) { const hours = Math.floor(minutes / 60), rest = minutes % 60; return hours ? `${hours}h${rest ? ` ${rest}m` : ''}` : `${rest} min`; }
function timestampValue(value) { if (typeof value?.toMillis === 'function') return value.toMillis(); if (typeof value?.seconds === 'number') return value.seconds * 1000; if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`).getTime(); return Number(value || 0); }
function timestampDateKey(value) { if (!value) return ''; if (typeof value?.toDate === 'function') return dateKey(value.toDate()); if (typeof value?.seconds === 'number') return dateKey(new Date(value.seconds * 1000)); if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value; const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? '' : dateKey(parsed); }
