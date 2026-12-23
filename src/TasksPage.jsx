import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, BookOpen, CalendarDays, Check, ChevronDown,
  CircleHelp, Clock3, FilePlus2, Filter, LoaderCircle, Pencil, Plus,
  RotateCcw, Search, Split, Target, Trash2, X,
} from 'lucide-react';
import { isTaskCompleted, isTaskOpen, isTaskOverdue, taskAchievement, taskStatus, taskStatuses } from './taskProgress.js';
import './tasks.css';

const filters = [
  { id: 'all', label: 'All Tasks' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'partial', label: 'Partially Completed' },
  { id: 'overdue', label: 'Overdue' },
];
const priorityOrder = { High: 0, Medium: 1, Low: 2 };

export default function TasksPage({ user, selectedTaskId = '' }) {
  const [tasks, setTasks] = useState([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [editor, setEditor] = useState(null);
  const [detailTask, setDetailTask] = useState(null);
  const [splitTask, setSplitTask] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./studyPlanStore.js').then(({ subscribeStudyPlans }) => {
      if (!active) return;
      unsubscribe = subscribeStudyPlans(user.uid, (items) => {
        if (!active) return;
        setTasks(items);
        setReady(true);
        setError('');
      }, (loadError) => {
        setError(loadError?.code === 'permission-denied' ? 'Publish the owner-only study plan and progress history rules before loading tasks.' : 'Tasks could not be loaded. Check your connection and try again.');
        setReady(true);
      });
    }).catch(() => { if (active) { setError('Tasks could not be loaded.'); setReady(true); } });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./subjectStore.js').then(({ subscribeSubjects, getSubjectDetails }) => {
      if (!active) return;
      unsubscribe = subscribeSubjects(user.uid, async (items) => {
        const available = items.filter((item) => item.status !== 'archived');
        setSubjects(available);
        try {
          const records = await Promise.all(available.map((subject) => getSubjectDetails(user.uid, subject.id)));
          if (active) setSubjectDetails(Object.fromEntries(records.filter(Boolean).map((item) => [item.id, item])));
        } catch { /* Task linking still works for general activities if syllabus details fail. */ }
      }, () => { if (active) setSubjects([]); });
    }).catch(() => { if (active) setSubjects([]); });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);

  useEffect(() => {
    if (!selectedTaskId || !ready) return;
    const selected = tasks.find((item) => item.id === selectedTaskId);
    if (selected) setDetailTask(selected);
  }, [selectedTaskId, tasks, ready]);

  useEffect(() => {
    if (!detailTask) return;
    const latest = tasks.find((item) => item.id === detailTask.id);
    if (latest && latest !== detailTask) setDetailTask(latest);
  }, [tasks, detailTask]);

  const today = localDateKey(new Date());
  const done = tasks.filter(isTaskCompleted);
  const overdue = tasks.filter((task) => isTaskOverdue(task, today));
  const partial = tasks.filter((task) => taskStatus(task) === 'Partially Completed');
  const overall = tasks.length ? Math.round(done.length / tasks.length * 100) : 0;
  const todayTasks = tasks.filter((task) => task.scheduledDate === today);
  const completedToday = done.filter((task) => completedOnDate(task, today)).length;
  const remainingToday = todayTasks.filter((task) => !['Completed', 'Skipped'].includes(taskStatus(task))).length;

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const selected = tasks.filter((task) => {
      const state = taskStatus(task);
      const matchesView = filter === 'all'
        || (filter === 'today' && task.scheduledDate === today)
        || (filter === 'upcoming' && isTaskOpen(task) && ((task.scheduledDate && task.scheduledDate >= today) || (task.deadline && task.deadline >= today)))
        || (filter === 'in-progress' && state === 'In Progress')
        || (filter === 'completed' && state === 'Completed')
        || (filter === 'partial' && state === 'Partially Completed')
        || (filter === 'overdue' && isTaskOverdue(task, today));
      const text = `${task.title || ''} ${task.description || ''} ${task.subjectName || ''} ${task.chapterName || ''} ${task.topicName || ''}`.toLocaleLowerCase();
      return matchesView && (!query || text.includes(query))
        && (subjectFilter === 'all' || task.subjectId === subjectFilter)
        && (priorityFilter === 'all' || task.priority === priorityFilter)
        && (statusFilter === 'all' || state === statusFilter);
    });
    return selected.sort((a, b) => {
      if (sortBy === 'priority') return (priorityOrder[a.priority] ?? 1) - (priorityOrder[b.priority] ?? 1) || dateSort(a, b);
      if (sortBy === 'recent') return timestampNumber(b.updatedAt) - timestampNumber(a.updatedAt);
      return dateSort(a, b);
    });
  }, [tasks, filter, search, subjectFilter, priorityFilter, statusFilter, sortBy, today]);

  const saveTask = async (values) => {
    setBusy(true);
    try {
      const store = await import('./studyPlanStore.js');
      const subject = subjects.find((item) => item.id === values.subjectId);
      const chapter = subjectDetails[values.subjectId]?.chapters?.find((item) => item.id === values.chapterId);
      const topic = chapter?.topics?.find((item) => item.id === values.topicId);
      const payload = {
        ...values,
        subjectName: subject?.name || editor?.task?.subjectName || '',
        subjectColor: subject?.color || editor?.task?.subjectColor || '#4f8060',
        chapterName: chapter?.name || editor?.task?.chapterName || '',
        topicName: topic?.name || editor?.task?.topicName || '',
        timeZone: editor?.task?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      };
      if (editor?.task) await store.updateTask(user.uid, editor.task.id, payload);
      else await store.createTask(user.uid, payload);
      setEditor(null);
      showFeedback(editor?.task ? 'Task information updated.' : 'Task added.');
    } catch (saveError) {
      setFeedback(saveError?.message || 'The task could not be saved.');
    } finally { setBusy(false); }
  };

  const changeStatus = async (task, status) => {
    setBusy(true);
    try {
      const { setStudyPlanStatus } = await import('./studyPlanStore.js');
      await setStudyPlanStatus(user.uid, task.id, status);
      showFeedback(`Task status changed to ${status}.`);
    } catch (statusError) { setFeedback(statusError?.message || 'Task status could not be changed.'); }
    finally { setBusy(false); }
  };

  const saveProgress = async (task, values) => {
    setBusy(true);
    try {
      const { recordTaskProgress } = await import('./studyPlanStore.js');
      const result = await recordTaskProgress(user.uid, task.id, values);
      setDetailTask(null);
      showFeedback(result.revisionUpdateError ? `Progress saved. ${result.revisionUpdateError}` : 'Progress saved to this task.');
    } catch (progressError) { setFeedback(progressError?.message || 'Progress could not be saved.'); }
    finally { setBusy(false); }
  };

  const deleteTask = async (task) => {
    if (!window.confirm(`Delete “${task.title}” and its progress history? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const { deleteStudyPlan } = await import('./studyPlanStore.js');
      await deleteStudyPlan(user.uid, task.id);
      setDetailTask(null);
      showFeedback('Task and its progress history deleted.');
    } catch (deleteError) { setFeedback(deleteError?.message || 'The task could not be deleted.'); }
    finally { setBusy(false); }
  };

  const createSplit = async (values) => {
    setBusy(true);
    try {
      const { splitTask: createTaskSplit } = await import('./studyPlanStore.js');
      await createTaskSplit(user.uid, splitTask, values);
      setSplitTask(null);
      showFeedback('Smaller task added and linked to its original.');
    } catch (splitError) { setFeedback(splitError?.message || 'The smaller task could not be created.'); }
    finally { setBusy(false); }
  };

  const showFeedback = (message) => {
    setFeedback(message);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  return <div className="tasks-page">
    <div className="tasks-heading"><div><div className="eyebrow">PLAN, DO, REFLECT</div><h1>My Tasks</h1><p>Track the work you planned and record what you actually completed.</p></div><button className="tasks-primary" onClick={() => setEditor({ task: null })}><Plus size={17} /> Add task</button></div>
    {feedback && <div className="tasks-feedback" role="status"><Check size={16} />{feedback}<button onClick={() => setFeedback('')} aria-label="Dismiss message"><X size={15} /></button></div>}

    <section className="tasks-summary" aria-label="Task summary">
      <TaskSummary icon={Check} label="Done today" value={ready && !error ? completedToday : '—'} detail="Saved task status" />
      <TaskSummary icon={CalendarDays} label="Remaining today" value={ready && !error ? remainingToday : '—'} detail="Still open" />
      <TaskSummary icon={RotateCcw} label="Partly done" value={ready && !error ? partial.length : '—'} detail="Saved progress" />
      <TaskSummary icon={AlertTriangle} label="Overdue" value={ready && !error ? overdue.length : '—'} detail="Past due, still open" />
      <TaskSummary icon={Target} label="Overall completion" value={ready && !error ? `${overall}%` : '—'} detail={`${done.length}/${tasks.length} done`} />
    </section>

    <section className="tasks-browser panel">
      <div className="tasks-browser-heading"><div><h2>Your tasks</h2><p>{ready && !error ? `${visibleTasks.length} shown · ${tasks.length} total` : 'Loading your saved tasks'}</p></div><label className="tasks-search"><Search size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks, subjects, or topics" aria-label="Search tasks" /></label></div>
      <div className="tasks-filter-tabs" role="tablist" aria-label="Task view">{filters.map((item) => <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} className={filter === item.id ? 'selected' : ''} onClick={() => setFilter(item.id)}>{item.label}<span>{filterCount(item.id, tasks, today)}</span></button>)}</div>
      <div className="tasks-filter-row"><div className="tasks-filter-label"><Filter size={15} /> Filter</div><label><span>Subject</span><select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}><option value="all">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label><span>Priority</span><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option>High</option><option>Medium</option><option>Low</option></select></label><label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></label><label className="tasks-sort"><span>Sort</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="date">Date</option><option value="priority">Priority</option><option value="recent">Recently updated</option></select><ChevronDown size={14} /></label></div>
      {!ready ? <TaskLoading /> : error ? <TaskError message={error} /> : visibleTasks.length ? <div className="tasks-list">{visibleTasks.map((task) => <TaskCard key={task.id} task={task} today={today} busy={busy} onOpen={() => setDetailTask(task)} onStatus={(status) => changeStatus(task, status)} />)}</div> : <TaskEmpty query={search || subjectFilter !== 'all' || priorityFilter !== 'all' || statusFilter !== 'all'} filter={filter} onAdd={() => setEditor({ task: null })} />}
    </section>

    <section className="tasks-recent panel"><div className="tasks-section-heading"><div><h2>Recently completed</h2><p>Saved task status, not estimated time</p></div><button onClick={() => setFilter('completed')}>View completed <ArrowRight size={14} /></button></div>
      {done.length ? <div className="tasks-recent-list">{[...done].sort((a, b) => timestampNumber(b.completedAt || b.updatedAt) - timestampNumber(a.completedAt || a.updatedAt)).slice(0, 3).map((task) => <button key={task.id} onClick={() => setDetailTask(task)}><span><strong>{task.title}</strong><small>{task.subjectName || 'General study'} · Completed {formatDate(completionDateKey(task) || task.scheduledDate || task.deadline || today)}</small></span><Check size={16} /></button>)}</div> : <TaskEmpty query={false} filter="completed" />}
    </section>

    {editor && <TaskEditor key={editor.task?.id || 'new-task'} task={editor.task} subjects={subjects} subjectDetails={subjectDetails} saving={busy} onClose={() => setEditor(null)} onSave={saveTask} />}
    {detailTask && <TaskDetails key={detailTask.id} userId={user.uid} task={detailTask} today={today} busy={busy} onClose={() => setDetailTask(null)} onEdit={() => { setEditor({ task: detailTask }); setDetailTask(null); }} onDelete={() => deleteTask(detailTask)} onProgress={(values) => saveProgress(detailTask, values)} onStatus={(status) => changeStatus(detailTask, status)} onSplit={() => setSplitTask(detailTask)} />}
    {splitTask && <SplitTaskDialog task={splitTask} saving={busy} onClose={() => setSplitTask(null)} onSave={createSplit} />}
  </div>;
}

function TaskSummary({ icon: Icon, label, value, detail }) {
  return <article className="tasks-summary-card"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong><p>{detail}</p></div></article>;
}

function TaskCard({ task, today, busy, onOpen, onStatus }) {
  const status = taskStatus(task);
  const achievement = taskAchievement(task);
  const completed = isTaskCompleted(task);
  const overdue = isTaskOverdue(task, today);
  const hasTarget = (task.targetType && task.targetType !== 'none' && Number(task.targetQuantity) > 0) || ((!task.targetType || task.targetType === 'none') && Number(task.durationMinutes) > 0);
  const targetProgress = task.targetType === 'quantity'
    ? `${formatNumber(task.completedQuantity)} / ${formatNumber(task.targetQuantity)} ${task.targetUnit}`
    : task.targetType === 'duration'
      ? `${formatDuration(task.actualDurationMinutes)} / ${formatDuration(task.targetQuantity)}`
      : task.targetType === 'percentage' ? `${formatNumber(task.completionPercent)}% complete`
        : `${formatDuration(task.actualDurationMinutes)} / ${formatDuration(task.durationMinutes)} scheduled`;
  return <article className={`task-card ${completed ? 'task-card-completed' : ''} ${overdue ? 'task-card-overdue' : ''}`}>
    <button className="task-card-main" onClick={onOpen}><span className="task-priority-dot" style={{ '--task-color': task.subjectColor || '#578362' }} /><span className="task-card-copy"><strong>{task.title}</strong><small>{task.subjectName ? `${task.subjectName}${task.topicName ? ` · ${task.topicName}` : ''}` : 'General study activity'}{task.parentPlanId ? ' · Split task' : ''}</small></span><span className={`task-priority priority-${String(task.priority || 'Medium').toLowerCase()}`}>{task.priority || 'Medium'}</span></button>
    {hasTarget && <div className="task-progress-summary"><div className="task-progress-title"><span>{targetProgress}</span><strong>{achievement}%</strong></div><div className="task-progress-track"><i style={{ width: `${achievement}%` }} /></div><small>{achievement >= 100 ? 'Target achieved' : `${remainingTarget(task)} remaining`}</small></div>}
    <div className="task-card-footer"><span className="task-card-date"><CalendarDays size={14} />{task.scheduledDate ? `Scheduled ${formatDate(task.scheduledDate)}` : task.deadline ? `Due ${formatDate(task.deadline)}` : 'No date set'}{overdue && <em>Overdue</em>}</span><label className={`task-status-select status-${statusClass(status)}`}><span className="sr-only">Status for {task.title}</span><select value={status} onChange={(event) => onStatus(event.target.value)} disabled={busy}>{taskStatuses.map((value) => <option key={value}>{value}</option>)}</select></label></div>
  </article>;
}

function TaskEditor({ task, subjects, subjectDetails, saving, onClose, onSave }) {
  const [values, setValues] = useState(() => ({
    title: task?.title || '', description: task?.description || '', subjectId: task?.subjectId || '', chapterId: task?.chapterId || '', topicId: task?.topicId || '',
    scheduledDate: task?.scheduledDate || '', startTime: task?.startTime || '', endTime: task?.endTime || '', deadline: task?.deadline || '',
    priority: task?.priority || 'Medium', notes: task?.notes || '', taskStatus: taskStatus(task),
    targetType: task?.targetType || 'none', targetQuantity: task?.targetQuantity ?? '', targetUnit: task?.targetUnit || '',
  }));
  const [error, setError] = useState('');
  const subject = subjectDetails[values.subjectId];
  const chapters = subject?.chapters || [];
  const chapter = chapters.find((item) => item.id === values.chapterId);
  const topics = chapter?.topics || [];
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value, ...(field === 'subjectId' ? { chapterId: '', topicId: '' } : {}), ...(field === 'chapterId' ? { topicId: '' } : {}), ...(field === 'targetType' && value === 'percentage' && !current.targetQuantity ? { targetQuantity: 100 } : {}) }));
  const submit = async (event) => {
    event.preventDefault();
    if (!values.title.trim()) { setError('Enter a task title.'); return; }
    if ((values.startTime || values.endTime) && (!values.scheduledDate || values.endTime <= values.startTime)) { setError('Choose a date and an end time after the start time.'); return; }
    if (values.targetType !== 'none' && Number(values.targetQuantity) <= 0) { setError('Enter a planned target greater than zero.'); return; }
    if (values.targetType === 'quantity' && !values.targetUnit.trim()) { setError('Choose a unit for this quantity.'); return; }
    setError('');
    await onSave(values);
  };
  return <TaskDialog title={task ? 'Edit task' : 'Add a task'} onClose={saving ? () => {} : onClose} className="task-editor-dialog"><form className="task-form" onSubmit={submit}>
    <label><span className="form-field-heading">Task name <span className="required-star">*</span></span><input autoFocus required maxLength="120" value={values.title} onChange={(event) => update('title', event.target.value)} placeholder="For example, Finish practice questions" /></label>
    <label><span className="form-field-heading">Description <span className="optional-label">(optional)</span></span><textarea rows="2" maxLength="1200" value={values.description} onChange={(event) => update('description', event.target.value)} placeholder="What do you plan to accomplish?" /></label>
    <div className="task-form-row"><label><span className="form-field-heading">Subject <span className="optional-label">(optional)</span></span><select value={values.subjectId} onChange={(event) => update('subjectId', event.target.value)}><option value="">General study task</option>{task?.subjectId && !subjects.some((item) => item.id === task.subjectId) && <option value={task.subjectId}>{task.subjectName || 'Archived subject'}</option>}{subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span className="form-field-heading">Chapter <span className="optional-label">(optional)</span></span><select value={values.chapterId} onChange={(event) => update('chapterId', event.target.value)} disabled={!values.subjectId}><option value="">Choose a chapter</option>{chapters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
    <label><span className="form-field-heading">Topic <span className="optional-label">(optional)</span></span><select value={values.topicId} onChange={(event) => update('topicId', event.target.value)} disabled={!values.chapterId}><option value="">Choose a topic</option>{topics.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <div className="task-form-row"><label><span className="form-field-heading">Schedule date <span className="optional-label">(optional)</span></span><input type="date" value={values.scheduledDate} onChange={(event) => update('scheduledDate', event.target.value)} /></label><label><span className="form-field-heading">Deadline <span className="optional-label">(optional)</span></span><input type="date" value={values.deadline} onChange={(event) => update('deadline', event.target.value)} /></label></div>
    <div className="task-form-row"><label><span className="form-field-heading">Start time <span className="optional-label">(optional)</span></span><input type="time" value={values.startTime} onChange={(event) => update('startTime', event.target.value)} disabled={!values.scheduledDate} /></label><label><span className="form-field-heading">End time <span className="optional-label">(optional)</span></span><input type="time" value={values.endTime} onChange={(event) => update('endTime', event.target.value)} disabled={!values.scheduledDate} /></label></div>
    <div className={`task-form-row ${task ? '' : 'task-form-single'}`}><label>Priority<select value={values.priority} onChange={(event) => update('priority', event.target.value)}><option>High</option><option>Medium</option><option>Low</option></select></label>{task && <label>Status<select value={values.taskStatus} onChange={(event) => update('taskStatus', event.target.value)}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>}</div>
    <fieldset className="task-target-fieldset"><legend>Planned work target</legend><label>Measurement<select value={values.targetType} onChange={(event) => update('targetType', event.target.value)}><option value="none">No target</option><option value="quantity">Countable work</option><option value="duration">Study duration</option><option value="percentage">Qualitative learning</option></select></label>
      {values.targetType === 'quantity' && <div className="task-form-row"><label><span className="form-field-heading">Planned quantity <span className="required-star">*</span></span><input type="number" min="0.1" step="any" value={values.targetQuantity} onChange={(event) => update('targetQuantity', event.target.value)} placeholder="30" /></label><label>Unit<select value={['exercises', 'pages', 'chapters', 'questions', 'problems', 'custom'].includes(values.targetUnit) ? values.targetUnit : 'custom'} onChange={(event) => update('targetUnit', event.target.value === 'custom' ? '' : event.target.value)}><option value="exercises">Exercises</option><option value="pages">Pages</option><option value="chapters">Chapters</option><option value="questions">Questions</option><option value="problems">Problems</option><option value="custom">Custom unit</option></select></label></div>}
      {values.targetType === 'quantity' && (!['exercises', 'pages', 'chapters', 'questions', 'problems'].includes(values.targetUnit)) && <label><span className="form-field-heading">Custom unit <span className="required-star">*</span></span><input maxLength="40" value={values.targetUnit} onChange={(event) => update('targetUnit', event.target.value)} placeholder="For example, vocabulary words" /></label>}
      {values.targetType === 'duration' && <label><span className="form-field-heading">Planned minutes <span className="required-star">*</span></span><input type="number" min="1" step="1" value={values.targetQuantity} onChange={(event) => update('targetQuantity', event.target.value)} placeholder="120" /></label>}
      {values.targetType === 'percentage' && <label>Completion target <span>100%</span><input type="range" min="1" max="100" value={values.targetQuantity || 100} onChange={(event) => update('targetQuantity', event.target.value)} /></label>}
    </fieldset>
    <label><span className="form-field-heading">Notes <span className="optional-label">(optional)</span></span><textarea rows="2" maxLength="2000" value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Materials or reminders" /></label>
    {error && <div className="task-form-error" role="alert">{error}</div>}
    <div className="task-modal-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="tasks-primary" type="submit" disabled={saving}>{saving ? <><LoaderCircle size={15} className="auth-spinner" /> Saving…</> : task ? 'Save changes' : 'Add task'}</button></div>
  </form></TaskDialog>;
}

function TaskDetails({ userId, task, today, busy, onClose, onEdit, onDelete, onProgress, onStatus, onSplit }) {
  const [history, setHistory] = useState([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const status = taskStatus(task);
  const achievement = taskAchievement(task);
  const hasTarget = (task.targetType && task.targetType !== 'none' && Number(task.targetQuantity) > 0) || ((!task.targetType || task.targetType === 'none') && Number(task.durationMinutes) > 0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { getTaskProgressHistory } = await import('./studyPlanStore.js');
        const records = await getTaskProgressHistory(userId, task.id);
        if (active) { setHistory(records); setHistoryError(''); }
      } catch (loadError) {
        if (active) setHistoryError(loadError?.message || 'Progress history could not be loaded.');
      } finally { if (active) setHistoryReady(true); }
    };
    load();
    return () => { active = false; };
  }, [task.id, userId, task.updatedAt]);
  return <TaskDialog title="Task details" onClose={onClose} className="task-detail-dialog"><div className="task-details">
    <div className="task-detail-heading"><span className="task-priority-dot" style={{ '--task-color': task.subjectColor || '#578362' }} /><div><span className={`task-status-pill status-${statusClass(status)}`}>{status}</span><h2>{task.title}</h2><p>{task.subjectName ? `${task.subjectName}${task.chapterName ? ` · ${task.chapterName}` : ''}${task.topicName ? ` · ${task.topicName}` : ''}` : 'General study task'}</p></div></div>
    <div className="task-comparison"><div className="task-comparison-heading"><h3>Planned vs actual</h3>{hasTarget && <strong>{achievement}% achieved</strong>}</div>
      {task.targetType === 'quantity' && <CompareLine label={task.targetUnit || 'Quantity'} planned={`${formatNumber(task.targetQuantity)} ${task.targetUnit}`} actual={`${formatNumber(task.completedQuantity)} ${task.targetUnit}`} remaining={`${formatNumber(Math.max(0, Number(task.targetQuantity) - Number(task.completedQuantity || 0)))} ${task.targetUnit}`} />}
      {task.targetType === 'duration' && <CompareLine label="Study duration" planned={formatDuration(task.targetQuantity)} actual={formatDuration(task.actualDurationMinutes)} remaining={formatDuration(Math.max(0, Number(task.targetQuantity) - Number(task.actualDurationMinutes || 0)))} />}
      {(!task.targetType || task.targetType === 'none') && Number(task.durationMinutes) > 0 && <CompareLine label="Scheduled study time" planned={formatDuration(task.durationMinutes)} actual={formatDuration(task.actualDurationMinutes)} remaining={formatDuration(Math.max(0, Number(task.durationMinutes) - Number(task.actualDurationMinutes || 0)))} />}
      {task.targetType === 'percentage' && <CompareLine label="Qualitative completion" planned={`${formatNumber(task.targetQuantity || 100)}%`} actual={`${formatNumber(task.completionPercent)}%`} remaining={`${Math.max(0, Number(task.targetQuantity || 100) - Number(task.completionPercent || 0))}%`} />}
      {!hasTarget && <p className="task-no-target">This task has no measurable target. You can record a manual completion percentage or just describe what you accomplished.</p>}
      {hasTarget && <div className="task-progress-track task-progress-track-large"><i style={{ width: `${achievement}%` }} /></div>}
    </div>
    <dl className="task-detail-facts"><div><dt>Status</dt><dd>{status}{isTaskOverdue(task, today) ? ' · Overdue' : ''}</dd></div><div><dt>Scheduled</dt><dd>{task.scheduledDate ? `${formatDate(task.scheduledDate)}${task.startTime ? ` · ${formatTime(task.startTime)}${task.endTime ? `–${formatTime(task.endTime)}` : ''}` : ''}` : 'Not scheduled'}</dd></div><div><dt>Deadline</dt><dd>{task.deadline ? formatDate(task.deadline) : 'No deadline'}</dd></div><div><dt>Actual study time</dt><dd>{formatDuration(task.actualDurationMinutes)}</dd></div></dl>
    {task.description && <section className="task-detail-copy"><h3>Description</h3><p>{task.description}</p></section>}{task.notes && <section className="task-detail-copy"><h3>Notes</h3><p>{task.notes}</p></section>}
    {task.subjectId && <a className="task-topic-link" href={`/subjects?subject=${encodeURIComponent(task.subjectId)}${task.chapterId ? `&chapter=${encodeURIComponent(task.chapterId)}` : ''}${task.topicId ? `&topic=${encodeURIComponent(task.topicId)}` : ''}`}><BookOpen size={15} /> Open related topic</a>}
    {task.subjectId && <a className="task-topic-link" href={`/resources?subject=${encodeURIComponent(task.subjectId)}${task.chapterId ? `&chapter=${encodeURIComponent(task.chapterId)}` : ''}${task.topicId ? `&topic=${encodeURIComponent(task.topicId)}` : ''}`}><BookOpen size={15} /> Open linked resources and notes</a>}
    <a className="task-study-link" href={`/study-mode?task=${encodeURIComponent(task.id)}`}><Clock3 size={15} /> Start a study session for this task <ArrowRight size={14} /></a>
    <div className="task-detail-actions"><button className="task-danger-button" onClick={onDelete} disabled={busy}><Trash2 size={15} /> Delete</button><button onClick={onEdit} disabled={busy}><Pencil size={15} /> Edit</button><button onClick={onSplit} disabled={busy}><Split size={15} /> Split</button><button className="tasks-primary" onClick={() => setShowProgress(true)} disabled={busy}><FilePlus2 size={15} /> Record progress</button></div>
    <div className="task-status-actions"><span>Quick status:</span>{[['In Progress', 'Continue later'], ['Postponed', 'Postpone'], ['Skipped', 'Skip'], ['Completed', 'Complete']].map(([value, label]) => <button key={value} onClick={() => onStatus(value)} disabled={busy || status === value}>{label}</button>)}</div>
    <section className="task-history"><div className="tasks-section-heading"><div><h3>Progress history</h3><p>Each entry is saved once and totals build from recorded updates.</p></div><span>{historyReady ? history.length : '…'} entries</span></div>
      {historyError ? <p className="task-history-error">{historyError}</p> : history.length ? <div className="task-history-list">{history.map((entry) => <HistoryEntry key={entry.id} entry={entry} task={task} />)}</div> : <div className="task-history-empty"><Clock3 size={16} /><span>No progress updates yet.</span></div>}
    </section>
    {showProgress && <ProgressDialog task={task} saving={busy} onClose={() => setShowProgress(false)} onSave={async (values) => { await onProgress(values); setShowProgress(false); }} />}
  </div></TaskDialog>;
}

function ProgressDialog({ task, saving, onClose, onSave }) {
  const [values, setValues] = useState({
    accomplished: '',
    quantityAdded: '',
    durationAdded: '',
    percentComplete: task.targetType === 'percentage' ? String(task.completionPercent || 0) : '',
    difficulty: '3', focus: '3', notes: '', needsRevision: false,
    status: ['Not Started', 'Postponed', 'Skipped'].includes(taskStatus(task)) ? 'In Progress' : taskStatus(task),
  });
  const [error, setError] = useState('');
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (task.targetType === 'quantity' && Number(values.quantityAdded) <= 0) { setError(`Enter the additional ${task.targetUnit || 'quantity'} completed.`); return; }
    if (task.targetType === 'duration' && Number(values.durationAdded) <= 0) { setError('Enter the actual minutes studied.'); return; }
    if (task.targetType === 'percentage' && (values.percentComplete === '' || Number(values.percentComplete) < 0 || Number(values.percentComplete) > 100)) { setError('Enter a completion percentage from 0 to 100.'); return; }
    if (task.targetType === 'none' && !values.accomplished.trim() && values.percentComplete === '') { setError('Describe what you accomplished or enter a completion percentage.'); return; }
    setError('');
    await onSave({ ...values, quantityAdded: values.quantityAdded || 0, durationAdded: values.durationAdded || 0 });
  };
  return <TaskDialog title="Record study progress" onClose={saving ? () => {} : onClose} className="task-progress-dialog"><form className="task-form" onSubmit={submit}>
    <div className="progress-form-context"><strong>{task.title}</strong><span>{task.targetType === 'quantity' ? `Add to ${formatNumber(task.completedQuantity)} ${task.targetUnit} completed` : task.targetType === 'duration' ? `${formatDuration(task.actualDurationMinutes)} recorded so far` : task.targetType === 'percentage' ? `Current target achieved: ${taskAchievement(task)}%` : 'Qualitative progress'}</span></div>
    <label>What did you accomplish?<textarea rows="2" maxLength="1200" value={values.accomplished} onChange={(event) => update('accomplished', event.target.value)} placeholder="A brief note about your work" /></label>
    {task.targetType === 'quantity' && <label><span className="form-field-heading">Additional {task.targetUnit} completed <span className="required-star">*</span></span><input type="number" min="0.1" step="any" required value={values.quantityAdded} onChange={(event) => update('quantityAdded', event.target.value)} /></label>}
    {task.targetType === 'duration' && <label><span className="form-field-heading">Actual study duration <span className="required-star">*</span></span><input type="number" min="1" step="1" required value={values.durationAdded} onChange={(event) => update('durationAdded', event.target.value)} /></label>}
    {(task.targetType === 'percentage' || task.targetType === 'none') && <label><span className="form-field-heading">Completion percentage {task.targetType === 'percentage' ? <span className="required-star">*</span> : <span className="optional-label">(optional · qualitative progress)</span>}</span><input type="number" min="0" max="100" step="1" value={values.percentComplete} onChange={(event) => update('percentComplete', event.target.value)} placeholder="0–100" /></label>}
    {task.targetType !== 'duration' && task.targetType !== 'quantity' && <label><span className="form-field-heading">Actual study duration <span className="optional-label">(optional · minutes for this update)</span></span><input type="number" min="0" step="1" value={values.durationAdded} onChange={(event) => update('durationAdded', event.target.value)} placeholder="Minutes" /></label>}
    <div className="task-form-row"><label>How difficult was it?<RatingSelect value={values.difficulty} onChange={(value) => update('difficulty', value)} low="Easy" high="Hard" /></label><label>How focused were you?<RatingSelect value={values.focus} onChange={(value) => update('focus', value)} low="Low" high="High" /></label></div>
    <label>Task status<select value={values.status} onChange={(event) => update('status', event.target.value)}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
    {task.topicId && <label className="task-revision-check"><input type="checkbox" checked={values.needsRevision} onChange={(event) => update('needsRevision', event.target.checked)} />Mark the related topic as needing revision</label>}
    <label>Additional notes<textarea rows="2" maxLength="1600" value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Anything you want to remember" /></label>
    {error && <div className="task-form-error" role="alert">{error}</div>}
    <div className="task-modal-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="tasks-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save progress'}</button></div>
  </form></TaskDialog>;
}

function SplitTaskDialog({ task, saving, onClose, onSave }) {
  const [title, setTitle] = useState(`${task.title} · Part 2`);
  const [targetQuantity, setTargetQuantity] = useState('');
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim()) { setError('Enter a name for the smaller task.'); return; }
    if (task.targetType === 'quantity' && Number(targetQuantity) <= 0) { setError('Enter a smaller planned quantity.'); return; }
    await onSave({ title, targetType: task.targetType, targetQuantity: task.targetType === 'quantity' ? targetQuantity : task.targetType === 'duration' ? targetQuantity : task.targetType === 'percentage' ? 100 : '', targetUnit: task.targetUnit || '', priority: task.priority, deadline: task.deadline, scheduledDate: '' });
  };
  return <TaskDialog title="Split into a smaller task" onClose={onClose}><form className="task-form" onSubmit={submit}><p className="task-split-context">This creates a separate task linked to the original. Existing progress history stays on the original task.</p><label><span className="form-field-heading">New task name <span className="required-star">*</span></span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} /></label>{task.targetType !== 'none' && <label>{task.targetType === 'quantity' ? <span className="form-field-heading">New target ({task.targetUnit}) <span className="required-star">*</span></span> : task.targetType === 'duration' ? 'New target in minutes' : 'Qualitative target'}<input type="number" min="0.1" step="any" value={task.targetType === 'percentage' ? '100' : targetQuantity} onChange={(event) => setTargetQuantity(event.target.value)} disabled={task.targetType === 'percentage'} /></label>}{error && <div className="task-form-error" role="alert">{error}</div>}<div className="task-modal-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="tasks-primary" disabled={saving}>Create smaller task</button></div></form></TaskDialog>;
}

function RatingSelect({ value, onChange, low, high }) {
  return <select value={value} onChange={(event) => onChange(event.target.value)}><option value="1">1 · {low}</option><option value="2">2</option><option value="3">3 · Average</option><option value="4">4</option><option value="5">5 · {high}</option></select>;
}

function CompareLine({ label, planned, actual, remaining }) {
  return <div className="task-compare-line"><strong>{label}</strong><span><small>Planned</small>{planned}</span><span><small>Actual</small>{actual}</span><span><small>Remaining</small>{remaining}</span></div>;
}

function HistoryEntry({ entry, task }) {
  const date = entry.createdAt?.toDate ? entry.createdAt.toDate() : new Date();
  if (entry.type === 'status') return <article className="task-history-entry"><span className="task-history-date">{formatDateTime(date)}</span><strong>Status changed to {entry.status}</strong><small>Previously {entry.previousStatus}</small></article>;
  return <article className="task-history-entry"><span className="task-history-date">{formatDateTime(date)}</span><strong>{entry.accomplished || 'Progress recorded'}</strong><div className="task-history-metrics">{task.targetType === 'quantity' && entry.quantityAdded > 0 && <span>+{formatNumber(entry.quantityAdded)} {entry.targetUnit} · {formatNumber(entry.quantityAfter)} total</span>}{entry.durationAdded > 0 && <span>+{formatDuration(entry.durationAdded)} · {formatDuration(entry.durationAfter)} total</span>}{entry.percentRecorded != null && <span>{entry.percentRecorded}% recorded</span>}{entry.achievementAfter > 0 && <span>{entry.achievementAfter}% achieved</span>}{entry.difficulty != null && <span>Difficulty {entry.difficulty}/5</span>}{entry.focus != null && <span>Focus {entry.focus}/5</span>}{entry.statusAfter && <span>{entry.statusAfter}</span>}</div>{entry.needsRevision && <small className="task-revision-label">Related topic marked for revision</small>}{entry.notes && <p>{entry.notes}</p>}</article>;
}

function TaskDialog({ title, onClose, className = '', children }) {
  useEffect(() => {
    const close = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  return <div className="task-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`task-modal ${className}`} role="dialog" aria-modal="true" aria-label={title}><header><div><span className="eyebrow">MY TASKS</span><h2>{title}</h2></div><button type="button" className="task-modal-close" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></header>{children}</section></div>;
}

function TaskLoading() { return <div className="tasks-loading"><LoaderCircle size={21} className="auth-spinner" /><span>Loading your tasks…</span></div>; }
function TaskError({ message }) { return <div className="tasks-load-error"><AlertTriangle size={18} /><p>{message}</p></div>; }
function TaskEmpty({ query, filter, onAdd }) { return <div className="tasks-empty"><span><CircleHelp size={20} /></span><strong>{query ? 'No tasks match these filters' : filter === 'completed' ? 'No completed tasks yet' : filter === 'all' ? 'No tasks yet' : 'Nothing here yet'}</strong><p>{query ? 'Try a different search or filter.' : filter === 'all' ? 'Add a task or schedule an activity in the Study Planner.' : 'Tasks will appear here when they match this view.'}</p>{filter === 'all' && <button className="tasks-primary" onClick={onAdd}><Plus size={15} /> Add a task</button>}</div>; }

function filterCount(id, tasks, today) {
  if (id === 'all') return tasks.length;
  if (id === 'today') return tasks.filter((task) => task.scheduledDate === today).length;
  if (id === 'upcoming') return tasks.filter((task) => isTaskOpen(task) && ((task.scheduledDate && task.scheduledDate >= today) || (task.deadline && task.deadline >= today))).length;
  if (id === 'in-progress') return tasks.filter((task) => taskStatus(task) === 'In Progress').length;
  if (id === 'completed') return tasks.filter(isTaskCompleted).length;
  if (id === 'partial') return tasks.filter((task) => taskStatus(task) === 'Partially Completed').length;
  return tasks.filter((task) => isTaskOverdue(task, today)).length;
}

function dateSort(a, b) {
  return `${a.scheduledDate || a.deadline || '9999-12-31'}T${a.startTime || '23:59'}`.localeCompare(`${b.scheduledDate || b.deadline || '9999-12-31'}T${b.startTime || '23:59'}`);
}
function statusClass(status) { return String(status || 'Not Started').toLowerCase().replaceAll(' ', '-'); }
function localDateKey(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function completedOnDate(task, dateKey) { const value = task.completedAt; if (value) { const date = value?.toDate ? value.toDate() : new Date(value); if (!Number.isNaN(date.getTime())) return localDateKey(date) === dateKey; } return task.scheduledDate === dateKey; }
function completionDateKey(task) { const value = task.completedAt; if (!value) return ''; const date = value?.toDate ? value.toDate() : new Date(value); return Number.isNaN(date.getTime()) ? '' : localDateKey(date); }
function parseLocalDate(value) { const [year, month, day] = String(value || '').split('-').map(Number); return new Date(year || 2020, (month || 1) - 1, day || 1); }
function formatDate(value) { return value ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(parseLocalDate(value)) : 'No date'; }
function formatDateTime(date) { return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date); }
function formatTime(value) { const [hour, minute] = String(value || '00:00').split(':').map(Number); return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(2020, 0, 1, hour, minute)); }
function formatNumber(value) { return new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(Number(value || 0)); }
function formatDuration(minutes) { const value = Number(minutes || 0); const hours = Math.floor(value / 60); const remainder = Math.round(value % 60); return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${remainder} min`; }
function remainingTarget(task) { return task.targetType === 'quantity' ? `${formatNumber(Math.max(0, Number(task.targetQuantity) - Number(task.completedQuantity || 0)))} ${task.targetUnit} remaining` : task.targetType === 'duration' ? `${formatDuration(Math.max(0, Number(task.targetQuantity) - Number(task.actualDurationMinutes || 0)))} remaining` : task.targetType === 'percentage' ? `${Math.max(0, Number(task.targetQuantity || 100) - Number(task.completionPercent || 0))}% remaining` : `${formatDuration(Math.max(0, Number(task.durationMinutes) - Number(task.actualDurationMinutes || 0)))} remaining`; }
function timestampNumber(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : value ? new Date(value).getTime() : 0; }
