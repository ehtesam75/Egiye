import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowDownRight, ArrowRight, ArrowUpRight, Award, Bell, BookOpen,
  CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Download, Edit3,
  Flag, GraduationCap, LoaderCircle, MapPin, Plus, Search, Sparkles, Target,
  Trash2, X,
} from 'lucide-react';
import {
  addExamDays, analyzeExamResults, defaultGradeScale, examDateKey, examDaysRemaining,
  examStatuses, examSyllabusProgress, examTypes, gradeForPercentage, resultPercentage,
  syllabusStatuses, suggestExamPreparation,
} from './examLogic.js';
import {
  deleteExam, deleteExamResult, saveExam, saveExamResult, saveExamSettings,
  saveExamSyllabus, subscribeExamResults, subscribeExams, subscribeExamSettings,
  subscribeExamSyllabus, updateExamSyllabusStatus,
} from './examStore.js';
import { scheduleTopicRevision } from './revisionStore.js';
import './examinations.css';

const emptyExam = () => ({ title: '', examType: examTypes[0], subjectId: '', subjectName: '', description: '', examDate: examDateKey(), examTime: '09:00', totalMarks: '', targetMarks: '', durationMinutes: '', venue: '', priority: 'Medium', status: 'upcoming', term: '', semester: '', preparationTargetPercent: 100, reminderEnabled: false, reminderMinutesBefore: 1440 });
const examWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ExaminationsPage({ user, profile }) {
  const [exams, setExams] = useState([]);
  const [results, setResults] = useState([]);
  const [syllabus, setSyllabus] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [plans, setPlans] = useState([]);
  const [gradingScale, setGradingScale] = useState(defaultGradeScale);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState(() => {
    const requested = new URLSearchParams(window.location.hash.split('?')[1] || '').get('tab');
    return ['exams', 'calendar', 'results', 'performance'].includes(requested) ? requested : 'exams';
  });
  const [search, setSearch] = useState('');
  const [examFilter, setExamFilter] = useState('upcoming');
  const [selectedExamId, setSelectedExamId] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] || '').get('exam') || '');
  const [calendarDate, setCalendarDate] = useState(examDateKey());
  const [calendarView, setCalendarView] = useState('month');
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(Date.now());
  const [notificationsAllowed, setNotificationsAllowed] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted');

  useEffect(() => {
    let active = true;
    let stops = [];
    let loadedCount = 0;
    const loaded = () => { loadedCount += 1; if (active && loadedCount >= 6) { setReady(true); setLoadError(''); } };
    const onError = (error) => { if (active) { setReady(true); setLoadError(error?.code === 'permission-denied' ? 'Publish the examination collection rules in firestore.rules before using this workspace.' : 'Some examination records could not be loaded. Check your connection and try again.'); } };
    Promise.all([import('./examStore.js'), import('./subjectStore.js'), import('./studyPlanStore.js')]).then(([store, subjectStore, planStore]) => {
      if (!active) return;
      stops = [
        store.subscribeExams(user.uid, (items) => { if (active) setExams(items); loaded(); }, onError),
        store.subscribeExamResults(user.uid, (items) => { if (active) setResults(items); loaded(); }, onError),
        store.subscribeExamSyllabus(user.uid, (items) => { if (active) setSyllabus(items); loaded(); }, onError),
        store.subscribeExamSettings(user.uid, (value) => { if (active) setGradingScale(value.gradingScale); loaded(); }, onError),
        subjectStore.subscribeSubjects(user.uid, (items) => { if (active) setSubjects(items); loaded(); }, onError),
        planStore.subscribeStudyPlans(user.uid, (items) => { if (active) setPlans(items); loaded(); }, onError),
      ];
    }).catch(onError);
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);

  useEffect(() => {
    let active = true;
    const availableSubjects = subjects.filter((item) => item.status !== 'archived');
    if (!availableSubjects.length) { setSubjectDetails({}); return undefined; }
    import('./subjectStore.js').then(({ getSubjectDetails }) => Promise.all(subjects.map((subject) => getSubjectDetails(user.uid, subject.id)))).then((items) => {
      if (active) setSubjectDetails(Object.fromEntries(items.filter(Boolean).map((item) => [item.id, item])));
    }).catch(() => { if (active) setLoadError('Subject and topic details could not be loaded.'); });
    return () => { active = false; };
  }, [subjects, user.uid]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notificationsAllowed || typeof Notification === 'undefined') return undefined;
    const firedKey = `egiye-exam-reminders-${user.uid}`;
    const check = () => {
      const current = Date.now();
      let fired = {};
      try { fired = JSON.parse(localStorage.getItem(firedKey) || '{}'); } catch { fired = {}; }
      exams.filter((exam) => exam.reminderEnabled && !['completed', 'cancelled'].includes(exam.status)).forEach((exam) => {
        const starts = new Date(`${exam.examDate}T${exam.examTime || '09:00'}:00`).getTime();
        const reminderAt = starts - Number(exam.reminderMinutesBefore || 1440) * 60_000;
        const key = `${exam.id}-${exam.examDate}-${exam.examTime || '09:00'}`;
        if (Number.isFinite(starts) && current >= reminderAt && current <= starts && !fired[key]) {
          try {
            const remaining = Math.max(0, Math.ceil((starts - current) / 86_400_000));
            new Notification(remaining ? `Examination in ${remaining} day${remaining === 1 ? '' : 's'}` : 'Examination coming up', { body: exam.title, tag: `exam-${key}` });
            fired[key] = true;
          } catch { /* Browser notifications can be unavailable in a private window. */ }
        }
      });
      try { localStorage.setItem(firedKey, JSON.stringify(fired)); } catch { /* Notifications still work during this visit. */ }
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => window.clearInterval(timer);
  }, [exams, notificationsAllowed, user.uid]);

  const today = examDateKey(new Date(now));
  const allTopics = useMemo(() => Object.values(subjectDetails).flatMap((subject) => (subject.chapters || []).flatMap((chapter) => (chapter.topics || []).map((topic) => ({
    id: topic.id, topicId: topic.id, name: topic.name, topicName: topic.name,
    subjectId: subject.id, subjectName: subject.name, subjectColor: subject.color,
    chapterId: chapter.id, chapterName: chapter.name, status: topic.status,
    difficulty: topic.difficulty, priority: topic.priority, estimatedMinutes: topic.estimatedMinutes,
  })))), [subjectDetails]);
  const topicsById = useMemo(() => Object.fromEntries(allTopics.map((item) => [item.topicId, item])), [allTopics]);
  const syllabusByExam = useMemo(() => groupBy(syllabus, 'examId'), [syllabus]);
  const resultsByExam = useMemo(() => Object.fromEntries(results.map((item) => [item.examId, item])), [results]);
  const progressByExam = useMemo(() => Object.fromEntries(exams.map((exam) => [exam.id, examSyllabusProgress(syllabusByExam[exam.id] || [])])), [exams, syllabusByExam]);
  const performance = useMemo(() => analyzeExamResults(results), [results]);
  const selectedExam = exams.find((item) => item.id === selectedExamId);
  const selectedSyllabus = selectedExam ? syllabusByExam[selectedExam.id] || [] : [];
  const suggestions = selectedExam ? suggestExamPreparation(selectedExam, selectedSyllabus, allTopics, plans, profile, today) : [];
  const activeSubjects = subjects.filter((item) => item.status !== 'archived');
  const examFormSubjects = modal?.type === 'exam' && modal.value.subjectId && !activeSubjects.some((item) => item.id === modal.value.subjectId)
    ? [...activeSubjects, subjects.find((item) => item.id === modal.value.subjectId) || { id: modal.value.subjectId, name: modal.value.subjectName || 'Previously linked subject', color: modal.value.subjectColor }]
    : activeSubjects;
  const upcoming = exams.filter((exam) => !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today).sort(compareExamDate);
  const subjectsNeedingPreparation = useMemo(() => {
    const upcomingIds = new Set(upcoming.map((exam) => exam.id));
    const bySubject = new Map();
    syllabus.filter((item) => upcomingIds.has(item.examId) && item.status !== 'prepared').forEach((item) => {
      const key = item.subjectId || item.subjectName || 'unlinked';
      const group = bySubject.get(key) || { subjectId: item.subjectId || '', subjectName: item.subjectName || 'No subject', remaining: 0, inProgress: 0, exams: new Map() };
      group.remaining += 1;
      if (item.status === 'in-progress') group.inProgress += 1;
      const exam = exams.find((entry) => entry.id === item.examId);
      group.exams.set(item.examId, exam?.title || item.examTitle || 'Examination');
      bySubject.set(key, group);
    });
    return [...bySubject.values()].sort((a, b) => b.remaining - a.remaining || a.subjectName.localeCompare(b.subjectName));
  }, [exams, syllabus, today]);
  const completed = exams.filter((exam) => exam.status === 'completed');
  const filteredExams = exams.filter((exam) => {
    const query = search.trim().toLowerCase();
    if (query && !`${exam.title} ${exam.examType} ${exam.subjectName} ${exam.term} ${exam.semester}`.toLowerCase().includes(query)) return false;
    if (examFilter === 'upcoming') return !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today;
    if (examFilter === 'past') return exam.examDate < today || exam.status === 'completed';
    if (examFilter === 'cancelled') return exam.status === 'cancelled';
    return true;
  }).sort(compareExamDate);
  const nextExam = upcoming[0];
  const nowDate = new Date(now);

  const run = async (action, message) => {
    setBusy(true); setFeedback('');
    try { const value = await action(); setFeedback(typeof message === 'function' ? message(value) : message); setModal(null); return value; }
    catch (error) { setFeedback(error?.message || 'That change could not be saved.'); return null; }
    finally { setBusy(false); }
  };
  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') { setFeedback('This browser does not support notifications.'); return; }
    const permission = await Notification.requestPermission();
    setNotificationsAllowed(permission === 'granted');
    setFeedback(permission === 'granted' ? 'Examination reminders are enabled while Egiye is open.' : 'Browser permission was not granted. You can change it in browser settings.');
  };
  const saveExamForm = (values) => run(async () => {
    const subject = subjects.find((item) => item.id === values.subjectId);
    return saveExam(user.uid, modal.value.id, { ...values, subjectName: subject?.name || values.subjectName || '', subjectColor: subject?.color || values.subjectColor || '#4f8060' });
  }, modal.value.id ? 'Examination updated.' : 'Examination created.');
  const saveSyllabus = (items) => run(() => saveExamSyllabus(user.uid, selectedExam, items), (count) => `${count} topic${count === 1 ? '' : 's'} linked to this examination.`);
  const openPlannerSuggestion = (item) => {
    const params = new URLSearchParams({ exam: '1', examId: item.examId, examTitle: item.examTitle, date: item.scheduledDate, subject: item.subjectId, chapter: item.chapterId || '', topic: item.topicId || '', title: item.title });
    window.location.hash = `#/planner?${params.toString()}`;
  };
  const addRevision = (item) => run(() => scheduleTopicRevision(user.uid, {
    subjectId: item.subjectId, subjectName: item.subjectName, chapterId: item.chapterId,
    chapterName: item.chapterName, topicId: item.topicId, topicName: item.topicName,
    scheduledDate: today, source: 'exam-preparation',
  }), (result) => result.created ? 'Topic added to today’s revision queue.' : 'A revision for this topic is already scheduled today.');
  const saveResult = (values) => run(() => saveExamResult(user.uid, modal.exam, values, progressByExam[modal.exam.id], gradingScale), 'Result saved with its preparation snapshot.');
  const changeSyllabusStatus = (item, status) => run(() => updateExamSyllabusStatus(user.uid, item.id, status), 'Preparation status updated.');
  const exportHistory = () => downloadCsv(results, exams);

  return <div className="exam-page">
    <header className="exam-heading"><div><div className="eyebrow">DATES · PREPARATION · RESULTS</div><h1>Examinations</h1><p>Plan for exam dates, track the topics you prepare, and keep results grounded in saved marks.</p></div><div className="exam-heading-actions"><button className="exam-secondary" onClick={enableNotifications}><Bell size={15} /> {notificationsAllowed ? 'Reminders enabled' : 'Enable reminders'}</button><button className="exam-primary" onClick={() => setModal({ type: 'exam', value: emptyExam() })}><Plus size={15} /> New examination</button></div></header>
    {feedback && <div className="exam-feedback" role="status">{feedback}<button aria-label="Dismiss" onClick={() => setFeedback('')}><X size={15} /></button></div>}
    {loadError && <div className="exam-error"><strong>Some examination data is unavailable.</strong><span>{loadError}</span></div>}

    <section className="exam-stats" aria-label="Examination overview"><ExamStat icon={CalendarDays} label="Upcoming" value={ready ? upcoming.length : '…'} note="Not cancelled or completed" /><ExamStat icon={Clock3} label="Next countdown" value={ready ? nextExam ? countdownText(examDaysRemaining(nextExam.examDate, today)) : '—' : '…'} note={nextExam?.title || 'No upcoming examination'} /><ExamStat icon={Check} label="Completed" value={ready ? completed.length : '…'} note="Saved examination status" /><ExamStat icon={Award} label="Recorded average" value={ready ? performance.average == null ? '—' : `${performance.average.toFixed(1)}%` : '…'} note={`${performance.count} result${performance.count === 1 ? '' : 's'} with saved marks`} /><ExamStat icon={Target} label="Preparation progress" value={ready ? `${averagePreparation(exams, progressByExam)}%` : '…'} note="Average across linked syllabuses" /></section>

    <nav className="exam-tabs" aria-label="Examination workspace sections">{[['exams', 'Examinations', GraduationCap], ['calendar', 'Calendar', CalendarDays], ['results', 'Results', Award], ['performance', 'Performance', ArrowUpRight]].map(([id, label, Icon]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={16} />{label}</button>)}</nav>
    {!ready ? <div className="exam-loading"><LoaderCircle size={20} className="exam-spin" />Loading examinations, results and linked topics…</div> : tab === 'exams' ? <>
      <section className="exam-next panel"><div className="exam-next-icon"><CalendarDays size={19} /></div><div className="exam-next-copy"><small>NEXT UP</small><strong>{nextExam?.title || 'No upcoming examination'}</strong><span>{nextExam ? `${nextExam.subjectName || 'No subject'} · ${formatDate(nextExam.examDate)}${nextExam.examTime ? ` · ${formatTime(nextExam.examTime)}` : ''}` : 'Add an exam to see your countdown and preparation progress.'}</span></div>{nextExam && <><div className="exam-countdown"><strong>{examDaysRemaining(nextExam.examDate, today)}</strong><small>days left</small></div><button className="exam-secondary" onClick={() => setSelectedExamId(nextExam.id)}>Open details <ArrowRight size={14} /></button></>}</section>
      <div className="exam-section-head"><div><h2>Your examinations</h2><p>Preparation status is calculated from the topics linked to each exam.</p></div><div className="exam-filters"><label>View<select value={examFilter} onChange={(event) => setExamFilter(event.target.value)}><option value="upcoming">Upcoming</option><option value="past">Past and completed</option><option value="cancelled">Cancelled</option><option value="all">All examinations</option></select></label><label className="exam-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, subject or term" /></label></div></div>
      {filteredExams.length ? <div className="exam-card-grid">{filteredExams.map((exam) => <ExamCard key={exam.id} exam={exam} progress={progressByExam[exam.id]} result={resultsByExam[exam.id]} selected={selectedExamId === exam.id} today={today} onSelect={() => setSelectedExamId((current) => current === exam.id ? '' : exam.id)} onEdit={() => setModal({ type: 'exam', value: exam })} onSyllabus={() => { setSelectedExamId(exam.id); setModal({ type: 'syllabus', exam }); }} onResult={() => setModal({ type: 'result', exam, value: resultsByExam[exam.id] || { marksObtained: '', totalMarks: exam.totalMarks || '', grade: '', remarks: '' } })} onDelete={() => { if (window.confirm(`Delete “${exam.title}”? Its saved result will remain in examination history.`)) run(() => deleteExam(user.uid, exam.id), 'Examination deleted. Any recorded result remains in history.'); }} />)}</div> : <ExamEmpty icon={GraduationCap} title={examFilter === 'upcoming' ? 'No upcoming examinations' : 'No examinations in this view'} detail="Create an examination, then link the topics you want to prepare." action="Create examination" onClick={() => setModal({ type: 'exam', value: emptyExam() })} />}
      <section className="exam-subject-preparation panel"><div className="exam-section-head"><div><h2>Subjects needing more preparation</h2><p>Remaining linked topics across upcoming examinations.</p></div><Flag size={17} /></div>{subjectsNeedingPreparation.length ? <div className="exam-subject-preparation-list">{subjectsNeedingPreparation.slice(0, 5).map((item) => <article key={item.subjectId || item.subjectName}><span><strong>{item.subjectName}</strong><small>{item.exams.size} upcoming exam{item.exams.size === 1 ? '' : 's'} · {item.inProgress} in progress · {item.remaining - item.inProgress} not started</small><small>{[...item.exams.values()].join(' · ')}</small></span><b>{item.remaining} topic{item.remaining === 1 ? '' : 's'} left</b>{item.subjectId && <a href={`#/subjects?subject=${encodeURIComponent(item.subjectId)}`}>Open subject <ArrowRight size={12} /></a>}</article>)}</div> : <p className="exam-subject-preparation-empty">No remaining syllabus topics are linked to upcoming examinations.</p>}</section>
      {selectedExam && <ExamDetails exam={selectedExam} syllabus={selectedSyllabus} topicsById={topicsById} progress={progressByExam[selectedExam.id]} result={resultsByExam[selectedExam.id]} suggestions={suggestions} busy={busy} onAddSyllabus={() => setModal({ type: 'syllabus', exam: selectedExam })} onStatus={changeSyllabusStatus} onPlan={openPlannerSuggestion} onRevision={addRevision} onResult={() => setModal({ type: 'result', exam: selectedExam, value: resultsByExam[selectedExam.id] || { marksObtained: '', totalMarks: selectedExam.totalMarks || '', grade: '', remarks: '' } })} onEdit={() => setModal({ type: 'exam', value: selectedExam })} />}
      {results.length > 0 && <RecentResults results={results.slice(0, 4)} onOpen={() => setTab('results')} />}
    </> : tab === 'calendar' ? <ExamCalendar exams={exams} selectedDate={calendarDate} view={calendarView} onDate={setCalendarDate} onView={setCalendarView} onOpen={(exam) => { setSelectedExamId(exam.id); setTab('exams'); }} /> : tab === 'results' ? <ResultsPanel results={results} exams={exams} onRecord={(exam) => setModal({ type: 'result', exam, value: resultsByExam[exam.id] || { marksObtained: '', totalMarks: exam.totalMarks || '', grade: '', remarks: '' } })} onEdit={(result) => { const linked = exams.find((exam) => exam.id === result.examId); setModal({ type: 'result', exam: linked || { id: result.examId, title: result.examTitle, examType: result.examType, subjectId: result.subjectId, subjectName: result.subjectName, examDate: result.examDate, examTime: result.examTime, totalMarks: result.totalMarks, targetMarks: result.targetMarks }, value: result }); }} onGradeScale={() => setModal({ type: 'grade-scale', value: gradingScale })} onExport={exportHistory} onDelete={(result) => { if (window.confirm(`Delete the recorded result for “${result.examTitle}”?`)) run(() => deleteExamResult(user.uid, result.examId), 'Result deleted.'); }} /> : <PerformancePanel performance={performance} results={results} />}

    {modal?.type === 'exam' && <ExamFormModal initial={modal.value} subjects={examFormSubjects} busy={busy} onClose={() => setModal(null)} onSave={saveExamForm} />}
    {modal?.type === 'syllabus' && <SyllabusModal exam={modal.exam} allTopics={allTopics} initial={syllabusByExam[modal.exam.id] || []} subjects={activeSubjects} busy={busy} onClose={() => setModal(null)} onSave={saveSyllabus} />}
    {modal?.type === 'result' && <ResultModal exam={modal.exam} initial={modal.value} gradingScale={gradingScale} busy={busy} onClose={() => setModal(null)} onSave={saveResult} />}
    {modal?.type === 'grade-scale' && <GradeScaleModal initial={modal.value} busy={busy} onClose={() => setModal(null)} onSave={(items) => run(() => saveExamSettings(user.uid, items), (value) => { setGradingScale(value); return 'Grade scale saved.'; })} />}
  </div>;
}

function ExamStat({ icon: Icon, label, value, note }) { return <article className="exam-stat"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong><p>{note}</p></div></article>; }
function ExamEmpty({ icon: Icon, title, detail, action, onClick }) { return <div className="exam-empty"><span><Icon size={21} /></span><strong>{title}</strong><p>{detail}</p>{action && <button className="exam-primary" onClick={onClick}><Plus size={14} />{action}</button>}</div>; }

function ExamCard({ exam, progress, result, selected, today, onSelect, onEdit, onSyllabus, onResult, onDelete }) {
  const days = examDaysRemaining(exam.examDate, today);
  const past = days < 0 && !['completed', 'cancelled'].includes(exam.status);
  return <article className={`exam-card ${selected ? 'selected' : ''} ${past ? 'exam-card-past' : ''}`}><button className="exam-card-main" onClick={onSelect}><span className="exam-card-mark" style={{ '--exam-color': exam.subjectColor || '#648965' }}><GraduationCap size={17} /></span><span className="exam-card-copy"><strong>{exam.title}</strong><small>{[exam.examType, exam.subjectName, exam.term, exam.semester].filter(Boolean).join(' · ') || 'Custom examination'}</small><small><CalendarDays size={13} /> {formatDate(exam.examDate)}{exam.examTime ? ` · ${formatTime(exam.examTime)}` : ''}</small></span><span className={`exam-countdown-pill ${days < 0 ? 'past' : days <= 7 ? 'soon' : ''}`}>{exam.status === 'completed' ? 'Completed' : exam.status === 'cancelled' ? 'Cancelled' : days < 0 ? 'Past date' : days === 0 ? 'Today' : `${days}d`}</span><ChevronRight size={16} className="exam-card-chevron" /></button><div className="exam-card-progress"><div><span>Preparation</span><strong>{progress?.percentage || 0}%</strong></div><i><em style={{ width: `${progress?.percentage || 0}%` }} /></i><small>{progress?.prepared || 0} prepared · {progress?.total || 0} syllabus topics</small></div>{result && <div className="exam-card-result"><Award size={14} /><span>Result recorded</span><strong>{Number(result.percentage).toFixed(1)}%</strong>{result.grade && <b>{result.grade}</b>}</div>}<div className="exam-card-actions"><button onClick={onSyllabus}><BookOpen size={13} /> Syllabus</button><button onClick={onResult}><Award size={13} /> {result ? 'Edit result' : 'Record result'}</button><button onClick={onEdit}><Edit3 size={13} /> Edit</button><button className="exam-icon-action danger" title={`Delete ${exam.title}`} aria-label={`Delete ${exam.title}`} onClick={onDelete}><Trash2 size={14} /></button></div></article>;
}

function ExamDetails({ exam, syllabus, topicsById, progress, result, suggestions, busy, onAddSyllabus, onStatus, onPlan, onRevision, onResult, onEdit }) {
  const remaining = syllabus.filter((item) => item.status !== 'prepared');
  return <section className="exam-detail panel"><div className="exam-detail-header"><div><div className="eyebrow">EXAM PREPARATION</div><h2>{exam.title}</h2><p>{[exam.subjectName, exam.term, exam.semester].filter(Boolean).join(' · ') || `${exam.examType} · ${formatDate(exam.examDate)}`}</p></div><div><button className="exam-secondary" onClick={onEdit}><Edit3 size={14} /> Edit exam</button><button className="exam-secondary" onClick={onResult}><Award size={14} /> {result ? 'Edit result' : 'Record result'}</button></div></div><div className="exam-detail-progress"><div><span>Preparation</span><strong>{progress?.percentage || 0}% / target {exam.preparationTargetPercent ?? 100}%</strong></div><i><em style={{ width: `${Math.min(100, progress?.percentage || 0)}%` }} /></i><small>{progress?.prepared || 0} prepared · {progress?.inProgress || 0} in progress · {progress?.remaining || 0} remaining</small></div>
    <div className="exam-detail-columns"><section><div className="exam-subhead"><div><h3>Syllabus topics</h3><p>Topic links reference your existing subject records.</p></div><button className="exam-primary" onClick={onAddSyllabus}><Plus size={14} /> Manage topics</button></div>{syllabus.length ? <div className="exam-syllabus-list">{syllabus.map((item) => { const topic = topicsById[item.topicId]; const resourceHref = item.subjectId ? `#/resources?subject=${encodeURIComponent(item.subjectId)}${item.chapterId ? `&chapter=${encodeURIComponent(item.chapterId)}` : ''}${item.topicId ? `&topic=${encodeURIComponent(item.topicId)}` : ''}` : '#/resources'; return <article key={item.id}><span className="exam-syllabus-dot" style={{ '--exam-color': topic?.subjectColor || '#648965' }} /><div><strong>{item.topicName || topic?.name || 'Topic no longer available'}</strong><small>{item.subjectName} · {item.chapterName}</small></div><a className="exam-resource-link" href={resourceHref}>Resources</a><button className="exam-revision-action" disabled={busy || item.status === 'prepared'} onClick={() => onRevision(item)} title="Schedule a revision"><Clock3 size={14} /> Revise</button><select aria-label={`Preparation status for ${item.topicName}`} value={item.status} disabled={busy} onChange={(event) => onStatus(item, event.target.value)}>{syllabusStatuses.map((status) => <option key={status} value={status}>{syllabusLabel(status)}</option>)}</select></article>; })}</div> : <ExamEmpty icon={BookOpen} title="No topics linked yet" detail="Choose existing chapters and topics to track this exam’s preparation." action="Add syllabus topics" onClick={onAddSyllabus} />}</section>
      <section className="exam-suggestion-panel"><div className="exam-subhead"><div><h3>Preparation planner</h3><p>Editable topic activities before the exam date</p></div><Sparkles size={17} /></div>{suggestions.length ? <div className="exam-suggestion-list">{suggestions.slice(0, 8).map((item) => <article key={`${item.topicId}-${item.scheduledDate}`}><div><strong>{item.topicName}</strong><small>{item.subjectName} · {formatDate(item.scheduledDate)} · {item.durationMinutes} min</small></div><button className="exam-secondary" onClick={() => onPlan(item)}><CalendarDays size={13} /> Review plan</button></article>)}{suggestions.length > 8 && <small className="exam-more-suggestions">{suggestions.length - 8} more topic suggestions available after these.</small>}</div> : <p className="exam-suggestion-empty">{remaining.length ? 'No suitable days remain before this examination, or the remaining topics already have Planner activities.' : 'Link topics and mark them as prepared to finish the preparation plan.'}</p>}</section></div>
  </section>;
}

function ExamFormModal({ initial, subjects, busy, onClose, onSave }) {
  const [value, setValue] = useState({ ...emptyExam(), ...initial });
  const [customType, setCustomType] = useState(examTypes.includes(initial.examType) ? '' : initial.examType || '');
  const [error, setError] = useState('');
  const set = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  return <ExamDialog title={initial.id ? 'Edit examination' : 'Create examination'} onClose={onClose}><form className="exam-form" onSubmit={(event) => { event.preventDefault(); if (!value.subjectId) { setError('Choose a subject for this examination.'); return; } onSave({ ...value, examType: value.examType === 'Custom' ? customType || 'Custom examination' : value.examType }); }}>
    <label>Title<input required maxLength="140" value={value.title} onChange={(event) => set('title', event.target.value)} placeholder="e.g. Biology final examination" /></label>
    <div className="exam-form-row"><label>Type<select value={examTypes.includes(value.examType) ? value.examType : 'Custom'} onChange={(event) => set('examType', event.target.value)}>{examTypes.map((type) => <option key={type}>{type}</option>)}</select></label><label>Subject<select required value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); setValue((current) => ({ ...current, subjectId: event.target.value, subjectName: subject?.name || '', subjectColor: subject?.color || '#4f8060' })); }}><option value="">Choose a subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label></div>
    {value.examType === 'Custom' && <label>Custom examination type<input value={customType} onChange={(event) => setCustomType(event.target.value)} placeholder="Type of examination" /></label>}
    <label>Description<textarea maxLength="1600" value={value.description} onChange={(event) => set('description', event.target.value)} /></label>
    <div className="exam-form-row"><label>Examination date<input required type="date" value={value.examDate} onChange={(event) => set('examDate', event.target.value)} /></label><label>Time <small>Optional</small><input type="time" value={value.examTime || ''} onChange={(event) => set('examTime', event.target.value)} /></label></div>
    <div className="exam-form-row exam-form-three"><label>Total marks<input type="number" min="0" step="any" value={value.totalMarks} onChange={(event) => set('totalMarks', event.target.value)} /></label><label>Target marks<input type="number" min="0" step="any" value={value.targetMarks} onChange={(event) => set('targetMarks', event.target.value)} /></label><label>Duration (minutes)<input type="number" min="0" max="720" step="1" value={value.durationMinutes} onChange={(event) => set('durationMinutes', event.target.value)} /></label></div>
    <div className="exam-form-row"><label>Academic term<input maxLength="100" value={value.term || ''} onChange={(event) => set('term', event.target.value)} placeholder="e.g. 2026–27" /></label><label>Semester<input maxLength="100" value={value.semester || ''} onChange={(event) => set('semester', event.target.value)} placeholder="Optional" /></label></div>
    <div className="exam-form-row"><label>Venue <small>Optional</small><input maxLength="180" value={value.venue || ''} onChange={(event) => set('venue', event.target.value)} placeholder="Room or location" /></label><label>Priority<select value={value.priority} onChange={(event) => set('priority', event.target.value)}>{['High', 'Medium', 'Low'].map((item) => <option key={item}>{item}</option>)}</select></label></div>
    <div className="exam-form-row"><label>Status<select value={value.status} onChange={(event) => set('status', event.target.value)}>{examStatuses.map((status) => <option key={status} value={status}>{status.replace('-', ' ')}</option>)}</select></label><label>Preparation target (%)<input type="number" min="0" max="100" value={value.preparationTargetPercent ?? 100} onChange={(event) => set('preparationTargetPercent', event.target.value)} /></label></div>
    <label className="exam-check-label"><input type="checkbox" checked={Boolean(value.reminderEnabled)} onChange={(event) => set('reminderEnabled', event.target.checked)} /> Remind me before this examination</label>{value.reminderEnabled && <label>Reminder lead time<select value={Number(value.reminderMinutesBefore || 1440)} onChange={(event) => set('reminderMinutesBefore', Number(event.target.value))}><option value="60">1 hour</option><option value="1440">1 day</option><option value="10080">1 week</option></select><small>Browser notifications run while Egiye is open on this device.</small></label>}
    {error && <div className="exam-form-error">{error}</div>}<ExamDialogActions busy={busy} onClose={onClose} label={initial.id ? 'Save changes' : 'Create examination'} />
  </form></ExamDialog>;
}

function SyllabusModal({ exam, allTopics, initial, subjects, busy, onClose, onSave }) {
  const [subjectId, setSubjectId] = useState(exam.subjectId || subjects[0]?.id || '');
  const [chosen, setChosen] = useState(() => new Set(initial.map((item) => topicLinkKey(item.subjectId, item.topicId))));
  const [query, setQuery] = useState('');
  const visible = allTopics.filter((item) => item.subjectId === subjectId && (!query.trim() || `${item.name} ${item.chapterName}`.toLowerCase().includes(query.trim().toLowerCase())));
  const toggle = (topic) => setChosen((current) => { const key = topicLinkKey(topic.subjectId, topic.topicId); const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const selectedItems = allTopics.filter((item) => chosen.has(topicLinkKey(item.subjectId, item.topicId))).map(({ topicId, topicName, subjectId: linkedSubjectId, subjectName, chapterId, chapterName }) => ({ topicId, topicName, subjectId: linkedSubjectId, subjectName, chapterId, chapterName }));
  return <ExamDialog title={`Syllabus · ${exam.title}`} onClose={onClose}><div className="exam-syllabus-editor"><p>Choose existing topics. Preparation status stays with this exam and does not alter your subject syllabus.</p><div className="exam-form-row"><label>Subject<select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label><label className="exam-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a chapter or topic" /></label></div><div className="exam-topic-picker">{visible.length ? visible.map((topic) => <label key={`${topic.subjectId}-${topic.topicId}`}><input type="checkbox" checked={chosen.has(topicLinkKey(topic.subjectId, topic.topicId))} onChange={() => toggle(topic)} /><span><strong>{topic.name}</strong><small>{topic.chapterName} · Subject status: {topic.status}</small></span><b>{topic.estimatedMinutes ? `${topic.estimatedMinutes} min` : topic.priority || 'Topic'}</b></label>) : <ExamEmpty icon={BookOpen} title="No topics found" detail="Add chapters and topics in My Subjects first." />}</div><div className="exam-syllabus-selection"><span>{selectedItems.length} topic{selectedItems.length === 1 ? '' : 's'} selected</span><ExamDialogActions busy={busy} onClose={onClose} label="Save syllabus" onSave={() => onSave(selectedItems)} /></div></div></ExamDialog>;
}

function ResultModal({ exam, initial, gradingScale, busy, onClose, onSave }) {
  const [value, setValue] = useState({ marksObtained: '', totalMarks: exam.totalMarks || '', grade: '', remarks: '', ...initial });
  const percentage = resultPercentage(value.marksObtained, value.totalMarks);
  const grade = percentage == null ? '' : gradeForPercentage(percentage, gradingScale) || value.grade || '';
  const targetTotal = exam.totalMarks || value.totalMarks;
  return <ExamDialog title={initial.id ? 'Edit result' : 'Record examination result'} onClose={onClose}><form className="exam-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...value, grade }); }}><div className="exam-result-context"><GraduationCap size={17} /><div><strong>{exam.title}</strong><small>{exam.subjectName || 'No subject'} · {formatDate(exam.examDate)}</small></div></div><div className="exam-form-row"><label>Obtained marks<input required type="number" min="0" max={value.totalMarks || undefined} step="any" value={value.marksObtained} onChange={(event) => setValue({ ...value, marksObtained: event.target.value })} /></label><label>Total marks<input required type="number" min="0.01" step="any" value={value.totalMarks} onChange={(event) => setValue({ ...value, totalMarks: event.target.value })} /></label></div><div className="exam-result-preview"><div><small>Calculated percentage</small><strong>{percentage == null ? '—' : `${percentage.toFixed(2)}%`}</strong></div><div><small>Grade</small><strong>{grade || 'No grade band'}</strong></div><div><small>Target</small><strong>{exam.targetMarks ? `${resultPercentage(exam.targetMarks, targetTotal)?.toFixed(1)}%` : 'Not set'}</strong></div></div><label>Grade override <small>Optional · automatic grade scale takes precedence</small><input maxLength="24" value={value.grade || ''} onChange={(event) => setValue({ ...value, grade: event.target.value })} /></label><label>Remarks<textarea maxLength="1500" value={value.remarks || ''} onChange={(event) => setValue({ ...value, remarks: event.target.value })} /></label><p className="exam-form-note">The result will save the current syllabus completion percentage separately from the obtained marks.</p><ExamDialogActions busy={busy} onClose={onClose} label="Save result" /></form></ExamDialog>;
}

function GradeScaleModal({ initial, busy, onClose, onSave }) {
  const [rows, setRows] = useState(() => initial.map((item) => ({ ...item })));
  const update = (index, key, value) => setRows((current) => current.map((item, i) => i === index ? { ...item, [key]: value } : item));
  return <ExamDialog title="Configure grade scale" onClose={onClose}><div className="exam-grade-editor"><p>Percent thresholds are inclusive. Add a band starting at 0% so every result has a grade.</p>{rows.map((item, index) => <div key={`${index}-${item.grade}`}><label>Grade<input maxLength="24" value={item.grade} onChange={(event) => update(index, 'grade', event.target.value)} /></label><label>Minimum percentage<input type="number" min="0" max="100" value={item.minPercent} onChange={(event) => update(index, 'minPercent', Number(event.target.value))} /></label><button className="exam-icon-action danger" aria-label={`Remove ${item.grade} grade`} onClick={() => setRows((current) => current.filter((_, i) => i !== index))}><Trash2 size={14} /></button></div>)}<button className="exam-secondary" onClick={() => setRows((current) => [...current, { grade: '', minPercent: 0 }])}><Plus size={14} /> Add grade band</button><ExamDialogActions busy={busy} onClose={onClose} label="Save grade scale" onSave={() => onSave(rows)} /></div></ExamDialog>;
}

function ExamCalendar({ exams, selectedDate, view, onDate, onView, onOpen }) {
  const anchor = new Date(`${selectedDate}T12:00:00`);
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const start = view === 'month' ? new Date(year, month, 1 - new Date(year, month, 1).getDay()) : view === 'week' ? weekStart(anchor) : anchor;
  const count = view === 'month' ? 42 : view === 'week' ? 7 : 1;
  const days = Array.from({ length: count }, (_, index) => { const day = new Date(start); day.setDate(day.getDate() + index); return day; });
  const dates = days.map(examDateKey);
  const events = exams.filter((exam) => dates.includes(exam.examDate));
  const selected = exams.filter((exam) => exam.examDate === selectedDate).sort(compareExamDate);
  const move = (delta) => onDate(view === 'month' ? examDateKey(new Date(year, month + delta, 1)) : addExamDays(selectedDate, delta * (view === 'week' ? 7 : 1)));
  return <section className={`exam-calendar panel exam-calendar-${view}`}><div className="exam-calendar-header"><div><h2>Examination calendar</h2><p>Browse upcoming dates and past examination history.</p></div><div className="exam-calendar-views">{['day', 'week', 'month'].map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => onView(item)}>{item}</button>)}</div></div><div className="exam-calendar-navigation"><button aria-label="Previous period" onClick={() => move(-1)}><ChevronLeft size={17} /></button><strong>{view === 'month' ? anchor.toLocaleString(undefined, { month: 'long', year: 'numeric' }) : view === 'week' ? `${formatDate(dates[0], { month: 'short', day: 'numeric' })} – ${formatDate(dates.at(-1), { month: 'short', day: 'numeric', year: 'numeric' })}` : formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</strong><button aria-label="Next period" onClick={() => move(1)}><ChevronRight size={17} /></button></div>{view === 'month' && <div className="exam-calendar-weekdays">{examWeekdays.map((day) => <span key={day}>{day}</span>)}</div>}{view === 'week' && <div className="exam-calendar-weekdays">{days.map((date) => { const key = examDateKey(date); return <button key={key} className={selectedDate === key ? 'selected' : ''} onClick={() => onDate(key)}><small>{date.toLocaleString(undefined, { weekday: 'short' })}</small><strong>{date.getDate()}</strong></button>; })}</div>}{view === 'month' && <div className="exam-calendar-grid">{days.map((date) => { const key = examDateKey(date); const matches = exams.filter((exam) => exam.examDate === key); return <button key={key} className={`${date.getMonth() !== month ? 'outside' : ''} ${key === selectedDate ? 'selected' : ''} ${key === examDateKey() ? 'today' : ''}`} onClick={() => onDate(key)}><strong>{date.getDate()}</strong>{matches.slice(0, 2).map((exam) => <span key={exam.id} title={exam.title} style={{ '--exam-color': exam.subjectColor || '#648965' }}>{exam.title}</span>)}{matches.length > 2 && <small>+{matches.length - 2} more</small>}</button>; })}</div>}{view === 'week' && <div className="exam-calendar-week-list">{days.map((date) => { const key = examDateKey(date); return <div key={key} className={key === selectedDate ? 'selected' : ''} onClick={() => onDate(key)}><strong>{date.toLocaleString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</strong>{exams.filter((exam) => exam.examDate === key).map((exam) => <button key={exam.id} onClick={(event) => { event.stopPropagation(); onOpen(exam); }}><span style={{ '--exam-color': exam.subjectColor || '#648965' }} />{exam.title}<small>{exam.examTime ? formatTime(exam.examTime) : 'Time not set'}</small></button>)}{!exams.some((exam) => exam.examDate === key) && <small>No examinations</small>}</div>; })}</div>}{view === 'day' && <div className="exam-calendar-week-list"><div className="selected"><strong>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</strong>{selected.map((exam) => <button key={exam.id} onClick={() => onOpen(exam)}><span style={{ '--exam-color': exam.subjectColor || '#648965' }} />{exam.title}<small>{exam.examTime ? formatTime(exam.examTime) : 'Time not set'} · {exam.subjectName || 'No subject'}</small></button>)}{!selected.length && <small>No examinations on this date.</small>}</div></div>}</section>;
}

function ResultsPanel({ results, exams, onRecord, onEdit, onGradeScale, onExport, onDelete }) {
  const [query, setQuery] = useState('');
  const filtered = results.filter((item) => `${item.examTitle} ${item.subjectName} ${item.grade}`.toLowerCase().includes(query.trim().toLowerCase()));
  const withoutResults = exams.filter((exam) => !results.some((item) => item.examId === exam.id) && exam.status !== 'cancelled');
  return <><div className="exam-section-head"><div><h2>Examination results</h2><p>{results.length} saved result{results.length === 1 ? '' : 's'} · preparation snapshots stay separate from marks.</p></div><div className="exam-results-actions"><label className="exam-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search results" /></label><button className="exam-secondary" onClick={onGradeScale}><Award size={14} /> Grade scale</button><button className="exam-secondary" onClick={onExport} disabled={!results.length}><Download size={14} /> Export CSV</button></div></div>{withoutResults.length > 0 && <section className="exam-unrecorded panel"><strong>Ready to record</strong>{withoutResults.slice(0, 4).map((exam) => <span key={exam.id}>{exam.title}<button onClick={() => onRecord(exam)}>Add result <ArrowRight size={13} /></button></span>)}</section>}{filtered.length ? <section className="exam-results-table panel"><div className="exam-table-head"><span>Examination</span><span>Date</span><span>Marks</span><span>Percentage</span><span>Grade</span><span>Preparation at result</span><span /></div>{filtered.map((item) => <article key={item.id}><span><strong>{item.examTitle}</strong><small>{item.subjectName || 'No subject'}</small></span><span>{formatDate(item.examDate)}</span><span>{formatNumber(item.marksObtained)} / {formatNumber(item.totalMarks)}</span><strong className={item.targetPercentage != null && item.percentage >= item.targetPercentage ? 'target-met' : ''}>{Number(item.percentage).toFixed(1)}%</strong><b>{item.grade || '—'}</b><span>{Number(item.preparationProgressPercent || 0)}% · {item.preparedTopics || 0}/{item.totalSyllabusTopics || 0} topics</span><div className="exam-result-actions"><button className="exam-icon-action" aria-label={`Edit result for ${item.examTitle}`} onClick={() => onEdit(item)}><Edit3 size={14} /></button><button className="exam-icon-action danger" aria-label={`Delete result for ${item.examTitle}`} onClick={() => onDelete(item)}><Trash2 size={14} /></button></div></article>)}</section> : <ExamEmpty icon={Award} title="No results recorded yet" detail="After an examination, enter the marks you obtained to build your performance history." />}</>;
}

function PerformancePanel({ performance, results }) {
  return <div className="exam-performance"><section className="exam-performance-stats"><ExamStat icon={Award} label="Average" value={performance.average == null ? '—' : `${performance.average.toFixed(1)}%`} note={`${performance.count} result${performance.count === 1 ? '' : 's'} with percentages`} /><ExamStat icon={ArrowUpRight} label="Highest" value={performance.highest ? `${Number(performance.highest.percentage).toFixed(1)}%` : '—'} note={performance.highest?.examTitle || 'No result recorded'} /><ExamStat icon={ArrowDownRight} label="Lowest" value={performance.lowest ? `${Number(performance.lowest.percentage).toFixed(1)}%` : '—'} note={performance.lowest?.examTitle || 'No result recorded'} /><ExamStat icon={performance.latestChange == null ? Target : performance.latestChange >= 0 ? ArrowUpRight : ArrowDownRight} label="Latest change" value={performance.latestChange == null ? '—' : `${performance.latestChange >= 0 ? '+' : ''}${performance.latestChange.toFixed(1)}%`} note="Compared with the prior recorded exam" /></section>
    <section className="exam-performance-chart panel"><div className="exam-section-head"><div><h2>Performance over time</h2><p>Each bar uses a recorded result percentage. No missing scores are estimated.</p></div><Award size={17} /></div>{performance.trend.length ? <div className="exam-trend-list">{performance.trend.map((item) => <article key={item.id}><div><strong>{item.examTitle}</strong><small>{item.subjectName || 'No subject'} · {formatDate(item.examDate)}</small></div><div className="exam-trend-bar"><i><em style={{ width: `${Math.min(100, Math.max(0, Number(item.percentage)))}%` }} /></i><b>{Number(item.percentage).toFixed(1)}%</b></div>{item.targetPercentage != null && <small className={item.percentage >= item.targetPercentage ? 'target-met' : 'target-missed'}>Target {Number(item.targetPercentage).toFixed(1)}%</small>}{item.change != null && <small className={item.change >= 0 ? 'trend-up' : 'trend-down'}>{item.change >= 0 ? '+' : ''}{item.change.toFixed(1)} points vs prior</small>}</article>)}</div> : <ExamEmpty icon={Award} title="Add a recorded result to see trends" detail="Performance views only use marks you have saved." />}</section>
    <section className="exam-performance-chart panel"><div className="exam-section-head"><div><h2>Subject-wise results</h2><p>Average marks and percentages from saved results by subject.</p></div><BookOpen size={17} /></div>{performance.subjectStats.length ? <div className="exam-subject-results">{performance.subjectStats.sort((a, b) => b.average - a.average).map((item) => <article key={item.subjectId || item.subjectName}><span><strong>{item.subjectName}</strong><small>{item.count} result{item.count === 1 ? '' : 's'} · {item.targetCount}/{item.targets} targets met · Avg marks {formatNumber(item.averageMarks)} / {formatNumber(item.averageTotalMarks)}</small></span><i><em style={{ width: `${Math.min(100, item.average)}%` }} /></i><b>{item.average.toFixed(1)}%</b></article>)}</div> : <ExamEmpty icon={BookOpen} title="No subject results yet" detail="Recorded exam marks will be grouped by subject here." />}</section>
    <section className="exam-performance-chart panel"><div className="exam-section-head"><div><h2>Compare examinations</h2><p>Actual marks, target marks, and saved preparation snapshot.</p></div></div>{results.length ? <div className="exam-comparison-list">{results.map((item) => <article key={item.id}><div><strong>{item.examTitle}</strong><small>{item.subjectName || 'No subject'} · {formatDate(item.examDate)}</small></div><span>Actual <b>{formatNumber(item.marksObtained)} / {formatNumber(item.totalMarks)}</b></span><span>Target <b>{item.targetMarks ? formatNumber(item.targetMarks) : 'Not set'}</b></span><span>Prepared <b>{item.preparationProgressPercent || 0}%</b></span></article>)}</div> : <ExamEmpty icon={Target} title="Nothing to compare yet" detail="Each result will be kept with its own exam and preparation snapshot." />}</section>
  </div>;
}

function RecentResults({ results, onOpen }) { return <section className="exam-recent-results panel"><div className="exam-subhead"><div><h2>Recently recorded results</h2><p>Saved marks and preparation snapshots</p></div><button className="exam-secondary" onClick={onOpen}>All results <ArrowRight size={13} /></button></div><div>{results.map((item) => <article key={item.id}><span><Award size={15} /></span><strong>{item.examTitle}</strong><small>{item.subjectName || 'No subject'} · {formatDate(item.examDate)}</small><b>{Number(item.percentage).toFixed(1)}%{item.grade ? ` · ${item.grade}` : ''}</b></article>)}</div></section>; }

function ExamDialog({ title, onClose, children }) { return <div className="exam-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="exam-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><div className="eyebrow">EGIYE · EXAMINATIONS</div><h2>{title}</h2></div><button className="exam-icon-action" aria-label="Close" onClick={onClose}><X size={18} /></button></header>{children}</section></div>; }
function ExamDialogActions({ busy, onClose, label, onSave }) { return <div className="exam-dialog-actions"><button type="button" className="exam-secondary" onClick={onClose}>Cancel</button><button type={onSave ? 'button' : 'submit'} className="exam-primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : label}</button></div>; }

function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) { if (!value) return 'Date not set'; const date = typeof value?.toDate === 'function' ? value.toDate() : typeof value?.seconds === 'number' ? new Date(value.seconds * 1000) : /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value); return Number.isNaN(date.getTime()) ? 'Date not set' : date.toLocaleDateString(undefined, options); }
function formatTime(value) { if (!value) return ''; const [hour, minute] = value.split(':').map(Number); return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
function countdownText(days) { return days == null ? '—' : days < 0 ? `${Math.abs(days)}d past` : days === 0 ? 'Today' : `${days}d`; }
function formatNumber(value) { return Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'; }
function syllabusLabel(value) { return ({ 'not-started': 'Not started', 'in-progress': 'In progress', prepared: 'Prepared' })[value] || value; }
function compareExamDate(a, b) { return String(a.examDate || '').localeCompare(String(b.examDate || '')) || String(a.examTime || '').localeCompare(String(b.examTime || '')); }
function topicLinkKey(subjectId, topicId) { return `${encodeURIComponent(subjectId)}::${encodeURIComponent(topicId)}`; }
function averagePreparation(exams, progressByExam) { const values = exams.filter((exam) => !['cancelled', 'completed'].includes(exam.status)).map((exam) => progressByExam[exam.id]?.percentage).filter(Number.isFinite); return values.length ? Math.round(values.reduce((sum, item) => sum + item, 0) / values.length) : 0; }
function groupBy(items, field) { return items.reduce((result, item) => { (result[item[field]] ||= []).push(item); return result; }, {}); }
function weekStart(date) { const value = new Date(date); value.setDate(value.getDate() - value.getDay()); return value; }
function downloadCsv(results, exams) { const rows = [['Examination', 'Type', 'Subject', 'Exam date', 'Marks obtained', 'Total marks', 'Percentage', 'Grade', 'Target marks', 'Preparation progress (%)', 'Prepared topics', 'Syllabus topics', 'Remarks']]; results.forEach((item) => rows.push([item.examTitle, item.examType, item.subjectName, item.examDate, item.marksObtained, item.totalMarks, item.percentage, item.grade, item.targetMarks, item.preparationProgressPercent, item.preparedTopics, item.totalSyllabusTopics, item.remarks])); exams.filter((exam) => !results.some((item) => item.examId === exam.id)).forEach((exam) => rows.push([exam.title, exam.examType, exam.subjectName, exam.examDate, '', exam.totalMarks, '', '', exam.targetMarks, '', '', '', exam.description])); const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n'); const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'egiye-examination-history.csv'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
