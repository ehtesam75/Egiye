import { useEffect, useMemo, useState } from 'react';
import {
  Archive, ArrowDown, ArrowLeft, ArrowRight, Atom, BookOpen, BookMarked,
  CalendarDays, Calculator, Check, ChevronDown, ChevronUp, CircleHelp,
  Code2, FlaskConical, Globe2, LoaderCircle, Palette, Pencil, Plus,
  RotateCcw, Search, Trash2, X, ArrowUp, TrendingUp,
} from 'lucide-react';
import { navigate } from './navigation.js';
import './subjects.css';
import { isTopicComplete, progressForCounts, syllabusProgress } from './subjectProgress.js';

const subjectIcons = { BookOpen, Calculator, FlaskConical, Atom, Code2, Palette, Globe2, BookMarked };
const subjectColors = ['#4f8060', '#6580a4', '#b17d54', '#9b6d87', '#738149', '#568d8d', '#866aa5'];
const statusOptions = ['Not Started', 'In Progress', 'Completed', 'Needs Revision', 'Mastered'];
const priorityOptions = ['Low', 'Medium', 'High'];
const difficultyOptions = ['Easy', 'Medium', 'Hard'];

export default function SubjectsPage({ user, subjectId, chapterId, topicId }) {
  const openList = () => { navigate('/subjects'); };
  return subjectId
    ? <SubjectDetails user={user} subjectId={subjectId} chapterId={chapterId} topicId={topicId} onBack={openList} />
    : <SubjectsIndex user={user} />;
}

function SubjectsIndex({ user }) {
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    setLoading(true);
    setError('');
    import('./subjectStore.js').then(({ subscribeSubjects }) => {
      if (!active) return;
      unsubscribe = subscribeSubjects(user.uid, (items) => {
        setSubjects(items);
        setLoading(false);
      }, (loadError) => {
        setError(subjectErrorText(loadError));
        setLoading(false);
      });
    }).catch((loadError) => {
      if (!active) return;
      setError(subjectErrorText(loadError));
      setLoading(false);
    });
    return () => { active = false; unsubscribe(); };
  }, [user.uid, reloadKey]);

  const activeSubjects = subjects.filter((subject) => subject.status !== 'archived');
  const archivedSubjects = subjects.filter((subject) => subject.status === 'archived');
  const visibleSubjects = useMemo(() => {
    const source = filter === 'archived' ? archivedSubjects : activeSubjects;
    const needle = search.trim().toLocaleLowerCase();
    return source.filter((subject) => !needle || `${subject.name} ${subject.description || ''}`.toLocaleLowerCase().includes(needle));
  }, [activeSubjects, archivedSubjects, filter, search]);
  const totals = syllabusProgress(subjects);

  const create = async (values) => {
    setSaving(true);
    setError('');
    try {
      const { createSubject } = await import('./subjectStore.js');
      await createSubject(user.uid, values);
      setShowCreate(false);
      setFilter('active');
      setSearch('');
      setFeedback('Subject added to your learning space.');
    } catch (saveError) {
      setError(subjectErrorText(saveError));
    } finally {
      setSaving(false);
    }
  };

  return <div className="subjects-page">
    <div className="subjects-page-heading"><div><div className="eyebrow">YOUR LEARNING SPACE</div><h1>My Subjects</h1><p>Organise each subject into chapters and topics, then follow your syllabus progress.</p></div><button className="primary-button subjects-add-button" onClick={() => setShowCreate(true)}><Plus size={17} /> Add subject</button></div>

    <section className="subjects-summary" aria-label="Active syllabus summary">
      <SummaryCard label="Active subjects" value={activeSubjects.length} icon={BookOpen} />
      <SummaryCard label="Chapters" value={totals.chapters} icon={BookMarked} />
      <SummaryCard label="Topics completed" value={`${totals.completed} / ${totals.topics}`} icon={Check} />
      <SummaryCard label="Syllabus progress" value={totals.percentage == null ? 'Not started' : `${totals.percentage}%`} icon={TrendingUp} />
    </section>

    <section className="subjects-browser panel">
      <div className="subjects-browser-heading"><div><h2>Your subjects</h2><p>Progress is based on completed, revision and mastered topics.</p></div><label className="subjects-search"><Search size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search subjects" aria-label="Search subjects" /></label></div>
      <div className="subjects-filter-tabs" role="tablist" aria-label="Subject status filter">
        <button type="button" role="tab" aria-selected={filter === 'active'} className={filter === 'active' ? 'subjects-tab-active' : ''} onClick={() => setFilter('active')}>Active <span>{activeSubjects.length}</span></button>
        <button type="button" role="tab" aria-selected={filter === 'archived'} className={filter === 'archived' ? 'subjects-tab-active' : ''} onClick={() => setFilter('archived')}>Archived <span>{archivedSubjects.length}</span></button>
      </div>

      {error && <InlineError message={error} onDismiss={() => setError('')} onRetry={() => setReloadKey((key) => key + 1)} />}
      {feedback && <div className="subjects-feedback" role="status"><Check size={15} />{feedback}<button aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={14} /></button></div>}
      {loading ? <SubjectsLoading /> : visibleSubjects.length ? <div className="subject-card-grid">{visibleSubjects.map((subject) => <SubjectCard key={subject.id} subject={subject} onRestore={filter === 'archived' ? async () => {
        try { const { setSubjectArchived } = await import('./subjectStore.js'); await setSubjectArchived(user.uid, subject.id, false); setFeedback(`${subject.name} restored.`); }
        catch (restoreError) { setError(subjectErrorText(restoreError)); }
      } : undefined} />)}</div> : <SubjectsEmpty filter={filter} searched={Boolean(search.trim())} onAdd={() => setShowCreate(true)} />}
    </section>
    {showCreate && <SubjectFormModal title="Add a subject" saving={saving} error={error} clearError={() => setError('')} onClose={() => setShowCreate(false)} onSave={create} />}
  </div>;
}

function SubjectCard({ subject, onRestore }) {
  const Icon = subjectIcons[subject.icon] || BookOpen;
  const topics = Number(subject.topicCount || 0);
  const completed = Number(subject.completedTopicCount || 0);
  const progress = progressForCounts(topics, completed).percentage || 0;
  return <article className="subject-card" style={{ '--subject-color': subject.color || subjectColors[0] }}>
    <div className="subject-card-top"><span className="subject-card-icon"><Icon size={20} /></span><span className={`subject-priority priority-${(subject.priority || 'Medium').toLowerCase()}`}>{subject.priority || 'Medium'} priority</span></div>
    <a className="subject-card-main" href={`/subjects?subject=${encodeURIComponent(subject.id)}`}><h3>{subject.name}</h3><p>{subject.description || 'No description added.'}</p></a>
    <div className="subject-card-progress"><div><span>Syllabus progress</span><strong>{topics ? `${progress}%` : 'No topics yet'}</strong></div><div className="subject-progress-track"><span style={{ width: `${progress}%` }} /></div><small>{completed} of {topics} topics complete · {Number(subject.chapterCount || 0)} chapters</small></div>
    <div className="subject-card-bottom"><span><CalendarDays size={14} />{subject.targetCompletionDate ? `Target ${formatDate(subject.targetCompletionDate)}` : 'No target date'}</span>{onRestore ? <button type="button" className="subject-card-restore" onClick={onRestore}><RotateCcw size={14} /> Restore</button> : <a href={`/subjects?subject=${encodeURIComponent(subject.id)}`}>Open subject <ArrowRight size={14} /></a>}</div>
  </article>;
}

function SubjectDetails({ user, subjectId, chapterId, topicId, onBack }) {
  const [subject, setSubject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [chapterEditor, setChapterEditor] = useState(null);
  const [topicEditor, setTopicEditor] = useState(null);
  const [editSubject, setEditSubject] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    import('./subjectStore.js').then(({ getSubjectDetails }) => getSubjectDetails(user.uid, subjectId)).then((data) => {
      if (!active) return;
      setSubject(data);
      setLoading(false);
    }).catch((loadError) => {
      if (!active) return;
      setError(subjectErrorText(loadError));
      setLoading(false);
    });
    return () => { active = false; };
  }, [user.uid, subjectId, refreshKey]);

  useEffect(() => {
    if (!subject || !topicId) return undefined;
    const timer = window.setTimeout(() => {
      const target = [...document.querySelectorAll('[data-topic-id]')].find((item) => item.dataset.topicId === topicId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.classList.add('subject-topic-highlight');
      window.setTimeout(() => target?.classList.remove('subject-topic-highlight'), 1800);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [subject, topicId, chapterId]);

  const chapters = subject?.chapters || [];
  const topicCount = chapters.reduce((sum, chapter) => sum + chapter.topics.length, 0);
  const completedCount = chapters.reduce((sum, chapter) => sum + chapter.topics.filter((topic) => isTopicComplete(topic.status)).length, 0);
  const revisionCount = chapters.reduce((sum, chapter) => sum + chapter.topics.filter((topic) => topic.status === 'Needs Revision').length, 0);
  const progress = progressForCounts(topicCount, completedCount).percentage;

  const perform = async (action, successMessage, refresh = true) => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await action();
      if (refresh) setRefreshKey((key) => key + 1);
      setFeedback(successMessage);
      return true;
    } catch (actionError) {
      setError(subjectErrorText(actionError));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SubjectsLoading detail />;
  if (error && !subject) return <div className="subjects-page"><PageBack onClick={onBack} /><InlineError message={error} onDismiss={() => setError('')} onRetry={() => setRefreshKey((key) => key + 1)} /></div>;
  if (!subject) return <div className="subjects-page"><PageBack onClick={onBack} /><section className="subjects-not-found"><span><CircleHelp size={22} /></span><h1>Subject not found</h1><p>It may have been deleted or moved to another account.</p><button className="primary-button" onClick={onBack}>Back to My Subjects</button></section></div>;

  const Icon = subjectIcons[subject.icon] || BookOpen;
  const editSubjectValues = async (values) => {
    const ok = await perform(async () => {
      const { updateSubject } = await import('./subjectStore.js');
      await updateSubject(user.uid, subjectId, values);
    }, 'Subject details updated.');
    if (ok) setEditSubject(false);
  };
  const saveChapter = async (values) => {
    const editing = chapterEditor?.mode === 'edit';
    const ok = await perform(async () => {
      const store = await import('./subjectStore.js');
      if (editing) await store.updateChapter(user.uid, subjectId, chapterEditor.chapter.id, values);
      else await store.createChapter(user.uid, subjectId, values);
    }, editing ? 'Chapter updated.' : 'Chapter added.');
    if (ok) setChapterEditor(null);
  };
  const saveTopic = async (values) => {
    const editing = topicEditor?.mode === 'edit';
    const ok = await perform(async () => {
      const store = await import('./subjectStore.js');
      if (editing) await store.updateTopic(user.uid, subjectId, topicEditor.chapterId, topicEditor.topic.id, values);
      else await store.createTopic(user.uid, subjectId, topicEditor.chapterId, values);
    }, editing ? 'Topic updated.' : 'Topic added.');
    if (ok) setTopicEditor(null);
  };
  const archive = async () => {
    const archived = subject.status !== 'archived';
    await perform(async () => {
      const { setSubjectArchived } = await import('./subjectStore.js');
      await setSubjectArchived(user.uid, subjectId, archived);
    }, archived ? 'Subject archived.' : 'Subject restored.');
  };
  const removeSubject = async () => {
    if (!window.confirm(`Delete “${subject.name}” and all of its chapters and topics? This cannot be undone.`)) return;
    const ok = await perform(async () => {
      const { deleteSubjectTree } = await import('./subjectStore.js');
      await deleteSubjectTree(user.uid, subjectId);
    }, 'Subject deleted.', false);
    if (ok) onBack();
  };
  const removeChapter = async (chapter) => {
    if (!window.confirm(`Delete “${chapter.name}” and its ${chapter.topics.length} topic${chapter.topics.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    await perform(async () => {
      const { deleteChapterTree } = await import('./subjectStore.js');
      await deleteChapterTree(user.uid, subjectId, chapter.id);
    }, 'Chapter deleted.');
  };
  const moveChapter = async (index, direction) => {
    const next = [...chapters];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    await perform(async () => {
      const { reorderChapters } = await import('./subjectStore.js');
      await reorderChapters(user.uid, subjectId, next.map((chapter) => chapter.id));
    }, 'Chapter order updated.');
  };

  return <div className="subjects-page subject-detail-page">
    <button className="subjects-back-link" onClick={onBack}><ArrowLeft size={16} /> My Subjects</button>
    {error && <InlineError message={error} onDismiss={() => setError('')} />}
    {feedback && <div className="subjects-feedback" role="status"><Check size={15} />{feedback}<button aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={14} /></button></div>}
    <section className="subject-detail-hero" style={{ '--subject-color': subject.color || subjectColors[0] }}>
      <div className="subject-detail-main"><span className="subject-detail-icon"><Icon size={25} /></span><div><div className="subject-detail-kicker">{subject.status === 'archived' ? 'ARCHIVED SUBJECT' : 'SUBJECT'}</div><h1>{subject.name}</h1><p>{subject.description || 'Add a description to keep the purpose of this subject clear.'}</p><div className="subject-detail-tags"><span className={`subject-priority priority-${(subject.priority || 'Medium').toLowerCase()}`}>{subject.priority || 'Medium'} priority</span><span><CalendarDays size={14} />{subject.targetCompletionDate ? `Target ${formatDate(subject.targetCompletionDate)}` : 'No target completion date'}</span></div></div></div>
      <div className="subject-detail-actions"><a className="subject-resource-link" href={`/resources?subject=${encodeURIComponent(subjectId)}`}>Resources &amp; notes</a><button type="button" onClick={() => setEditSubject(true)} disabled={busy}><Pencil size={15} /> Edit</button><button type="button" onClick={archive} disabled={busy}>{subject.status === 'archived' ? <><RotateCcw size={15} /> Restore</> : <><Archive size={15} /> Archive</>}</button><button type="button" className="subject-delete-button" onClick={removeSubject} disabled={busy}><Trash2 size={15} /> Delete</button></div>
    </section>

    <section className="subject-detail-stats" aria-label="Subject progress summary">
      <SummaryCard label="Chapters" value={chapters.length} icon={BookMarked} />
      <SummaryCard label="Topics" value={topicCount} icon={BookOpen} />
      <SummaryCard label="Completed" value={completedCount} icon={Check} />
      <SummaryCard label="Remaining" value={topicCount - completedCount} icon={ArrowDown} />
    </section>

    <section className="subject-progress-panel panel"><div className="subject-progress-heading"><div><h2>Overall subject progress</h2><p>{revisionCount ? `${revisionCount} topic${revisionCount === 1 ? '' : 's'} marked for revision still count as complete.` : 'Based on topics marked Completed, Needs Revision or Mastered.'}</p></div><strong>{progress == null ? 'No topics yet' : `${progress}%`}</strong></div><div className="subject-progress-track subject-progress-track-large"><span style={{ width: `${progress || 0}%` }} /></div></section>

    <section className="subject-chapters-section"><div className="subject-chapters-title"><div><div className="eyebrow">YOUR SYLLABUS</div><h2>Chapters and topics</h2><p>Add chapters in order, then break each one into topics you can work through.</p></div><button className="primary-button" onClick={() => setChapterEditor({ mode: 'create' })} disabled={busy}><Plus size={16} /> Add chapter</button></div>
      {chapters.length ? <div className="subject-chapter-list">{chapters.map((chapter, index) => <ChapterCard key={chapter.id} chapter={chapter} subjectId={subjectId} index={index} total={chapters.length} collapsed={collapsed.has(chapter.id)} busy={busy} onToggle={() => setCollapsed((current) => { const next = new Set(current); next.has(chapter.id) ? next.delete(chapter.id) : next.add(chapter.id); return next; })} onEdit={() => setChapterEditor({ mode: 'edit', chapter })} onDelete={() => removeChapter(chapter)} onMove={(direction) => moveChapter(index, direction)} onAddTopic={() => setTopicEditor({ mode: 'create', chapterId: chapter.id })} onEditTopic={(topic) => setTopicEditor({ mode: 'edit', chapterId: chapter.id, topic })} onDeleteTopic={(topic) => {
        if (!window.confirm(`Delete topic “${topic.name}”? This cannot be undone.`)) return;
        perform(async () => { const { deleteTopic } = await import('./subjectStore.js'); await deleteTopic(user.uid, subjectId, chapter.id, topic.id); }, 'Topic deleted.');
      }} onTopicStatus={(topic, status) => perform(async () => { const { updateTopic } = await import('./subjectStore.js'); await updateTopic(user.uid, subjectId, chapter.id, topic.id, { ...topic, status }); }, 'Topic status updated.')} />)}</div> : <div className="subject-empty-chapters"><span><BookMarked size={21} /></span><div><strong>No chapters yet</strong><p>Add your first chapter to start building this subject’s syllabus.</p></div><button className="primary-button" onClick={() => setChapterEditor({ mode: 'create' })} disabled={busy}><Plus size={15} /> Add chapter</button></div>}
    </section>

    {editSubject && <SubjectFormModal title="Edit subject" initial={subject} saving={busy} error={error} clearError={() => setError('')} onClose={() => setEditSubject(false)} onSave={editSubjectValues} />}
    {chapterEditor && <ChapterFormModal title={chapterEditor.mode === 'edit' ? 'Edit chapter' : 'Add a chapter'} initial={chapterEditor.chapter} saving={busy} error={error} clearError={() => setError('')} onClose={() => setChapterEditor(null)} onSave={saveChapter} />}
    {topicEditor && <TopicFormModal title={topicEditor.mode === 'edit' ? 'Edit topic' : 'Add a topic'} initial={topicEditor.topic} saving={busy} error={error} clearError={() => setError('')} onClose={() => setTopicEditor(null)} onSave={saveTopic} />}
  </div>;
}

function ChapterCard({ chapter, subjectId, index, total, collapsed, busy, onToggle, onEdit, onDelete, onMove, onAddTopic, onEditTopic, onDeleteTopic, onTopicStatus }) {
  const topics = chapter.topics || [];
  const complete = topics.filter((topic) => isTopicComplete(topic.status)).length;
  const progress = progressForCounts(topics.length, complete).percentage || 0;
  return <article className="subject-chapter-card">
    <div className="subject-chapter-head"><button className="subject-chapter-toggle" aria-expanded={!collapsed} onClick={onToggle}><span className="subject-chapter-number">{String(index + 1).padStart(2, '0')}</span><span className="subject-chapter-name"><strong>{chapter.name}</strong><small>{topics.length} topic{topics.length === 1 ? '' : 's'} · {topics.length ? `${complete} complete` : 'No topics yet'}</small></span>{collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button><div className="subject-chapter-controls"><button aria-label={`Move ${chapter.name} up`} title="Move up" onClick={() => onMove(-1)} disabled={busy || index === 0}><ArrowUp size={15} /></button><button aria-label={`Move ${chapter.name} down`} title="Move down" onClick={() => onMove(1)} disabled={busy || index === total - 1}><ArrowDown size={15} /></button><button aria-label={`Edit ${chapter.name}`} title="Edit chapter" onClick={onEdit} disabled={busy}><Pencil size={15} /></button><button aria-label={`Delete ${chapter.name}`} title="Delete chapter" className="chapter-delete" onClick={onDelete} disabled={busy}><Trash2 size={15} /></button></div></div>
    {!collapsed && <div className="subject-chapter-body"><p className="subject-chapter-description">{chapter.description || 'No chapter description.'}</p><div className="chapter-progress"><div><span>Chapter progress</span><strong>{topics.length ? `${progress}%` : 'No topics yet'}</strong></div><div className="subject-progress-track"><span style={{ width: `${progress}%` }} /></div></div>
      {topics.length ? <div className="subject-topic-list">{topics.map((topic) => <TopicRow key={topic.id} topic={topic} subjectId={subjectId} chapterId={chapter.id} busy={busy} onEdit={() => onEditTopic(topic)} onDelete={() => onDeleteTopic(topic)} onStatusChange={(status) => onTopicStatus(topic, status)} />)}</div> : <div className="subject-empty-topics">No topics in this chapter yet.</div>}
      <button className="subject-add-topic" onClick={onAddTopic} disabled={busy}><Plus size={15} /> Add topic</button>
    </div>}
  </article>;
}

function TopicRow({ topic, subjectId, chapterId, busy, onEdit, onDelete, onStatusChange }) {
  const context = `subject=${encodeURIComponent(subjectId)}&chapter=${encodeURIComponent(chapterId)}&topic=${encodeURIComponent(topic.id)}`;
  return <article className="subject-topic-row" data-topic-id={topic.id}><span className={`topic-status-dot topic-status-${statusClass(topic.status)}`} aria-hidden="true" /><div className="subject-topic-main"><strong>{topic.name}</strong>{topic.description && <p>{topic.description}</p>}<div className="subject-topic-tags"><span>{topic.difficulty || 'Medium'}</span><span>{topic.priority || 'Medium'} priority</span>{topic.estimatedMinutes && <span>{topic.estimatedMinutes} min</span>}{topic.targetCompletionDate && <span>Target {formatDate(topic.targetCompletionDate)}</span>}</div><div className="subject-topic-resource-actions"><a href={`/resources?${context}`}>Linked materials</a><a href={`/resources?${context}&action=create-note`}>Create note</a></div></div><label className="topic-status-select"><span className="sr-only">Status for {topic.name}</span><select value={statusOptions.includes(topic.status) ? topic.status : 'Not Started'} onChange={(event) => onStatusChange(event.target.value)} disabled={busy}>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select></label><button className="topic-icon-action" aria-label={`Edit ${topic.name}`} onClick={onEdit} disabled={busy}><Pencil size={15} /></button><button className="topic-icon-action topic-delete" aria-label={`Delete ${topic.name}`} onClick={onDelete} disabled={busy}><Trash2 size={15} /></button></article>;
}

function SummaryCard({ label, value, icon: Icon }) {
  return <article className="subject-summary-card"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong></div></article>;
}

function SubjectsEmpty({ filter, searched, onAdd }) {
  return <div className="subjects-empty"><span><BookOpen size={23} /></span><h3>{searched ? 'No subjects match your search' : filter === 'archived' ? 'No archived subjects' : 'Start with one subject'}</h3><p>{searched ? 'Try a different subject name or description.' : filter === 'archived' ? 'Archived subjects will appear here. You can restore them whenever you need.' : 'Add a subject, then build its syllabus with chapters and topics.'}</p>{!searched && filter === 'active' && <button className="primary-button" onClick={onAdd}><Plus size={16} /> Add your first subject</button>}</div>;
}

function SubjectsLoading({ detail = false }) {
  return <div className="subjects-loading" role="status"><span><LoaderCircle size={21} className="auth-spinner" /></span><p>{detail ? 'Loading subject details…' : 'Loading your subjects…'}</p></div>;
}

function PageBack({ onClick }) {
  return <button className="subjects-back-link" onClick={onClick}><ArrowLeft size={16} /> My Subjects</button>;
}

function InlineError({ message, onRetry, onDismiss }) {
  return <div className="subjects-inline-error" role="alert"><CircleHelp size={17} /><p>{message}</p>{onRetry && <button onClick={onRetry}>Retry</button>}{onDismiss && <button aria-label="Dismiss error" onClick={onDismiss}><X size={15} /></button>}</div>;
}

function SubjectFormModal({ title, initial, saving, error: saveError, clearError, onClose, onSave }) {
  const [values, setValues] = useState(() => ({ name: initial?.name || '', description: initial?.description || '', color: initial?.color || subjectColors[0], icon: initial?.icon || 'BookOpen', priority: initial?.priority || 'Medium', targetCompletionDate: initial?.targetCompletionDate || '' }));
  const [error, setError] = useState('');
  const set = (key, value) => { setValues((current) => ({ ...current, [key]: value })); setError(''); clearError(); };
  const submit = async (event) => {
    event.preventDefault();
    if (!values.name.trim()) { setError('Enter a subject name.'); return; }
    await onSave(values);
  };
  return <EditorModal title={title} onClose={onClose}><form className="subject-editor-form" onSubmit={submit}>
    <label><span className="form-field-heading">Subject name <span className="required-star">*</span></span><input autoFocus maxLength="120" required value={values.name} onChange={(event) => set('name', event.target.value)} placeholder="For example, Biology" /></label>
    <label><span className="form-field-heading">Description <span className="optional-label">(optional)</span></span><textarea maxLength="1200" rows="3" value={values.description} onChange={(event) => set('description', event.target.value)} placeholder="What are you learning in this subject?" /></label>
    <div className="subject-form-row"><label>Priority<select value={values.priority} onChange={(event) => set('priority', event.target.value)}>{priorityOptions.map((value) => <option key={value}>{value}</option>)}</select></label><label><span className="form-field-heading">Target completion date <span className="optional-label">(optional)</span></span><input type="date" value={values.targetCompletionDate} onChange={(event) => set('targetCompletionDate', event.target.value)} /></label></div>
    <div className="subject-form-row"><label>Icon<select value={values.icon} onChange={(event) => set('icon', event.target.value)}>{Object.keys(subjectIcons).map((value) => <option key={value}>{value}</option>)}</select></label><label>Colour <input className="subject-color-input" type="color" value={values.color} onChange={(event) => set('color', event.target.value)} /></label></div>
    {(error || saveError) && <div className="subject-form-error" role="alert">{error || saveError}</div>}
    <ModalActions saving={saving} onClose={onClose} submitLabel={initial ? 'Save changes' : 'Add subject'} />
  </form></EditorModal>;
}

function ChapterFormModal({ title, initial, saving, error: saveError, clearError, onClose, onSave }) {
  const [values, setValues] = useState({ name: initial?.name || '', description: initial?.description || '' });
  const [error, setError] = useState('');
  const update = (key, value) => { setValues((current) => ({ ...current, [key]: value })); setError(''); clearError(); };
  const submit = async (event) => { event.preventDefault(); if (!values.name.trim()) { setError('Enter a chapter name.'); return; } await onSave(values); };
  return <EditorModal title={title} onClose={onClose}><form className="subject-editor-form" onSubmit={submit}>
    <label><span className="form-field-heading">Chapter name <span className="required-star">*</span></span><input autoFocus maxLength="120" required value={values.name} onChange={(event) => update('name', event.target.value)} placeholder="For example, Cell structure" /></label>
    <label><span className="form-field-heading">Description <span className="optional-label">(optional)</span></span><textarea rows="3" maxLength="1200" value={values.description} onChange={(event) => update('description', event.target.value)} placeholder="A short note about this chapter" /></label>
    {(error || saveError) && <div className="subject-form-error" role="alert">{error || saveError}</div>}
    <ModalActions saving={saving} onClose={onClose} submitLabel={initial ? 'Save changes' : 'Add chapter'} />
  </form></EditorModal>;
}

function TopicFormModal({ title, initial, saving, error: saveError, clearError, onClose, onSave }) {
  const [values, setValues] = useState(() => ({ name: initial?.name || '', description: initial?.description || '', difficulty: initial?.difficulty || 'Medium', priority: initial?.priority || 'Medium', estimatedMinutes: initial?.estimatedMinutes ?? '', targetCompletionDate: initial?.targetCompletionDate || '', status: initial?.status || 'Not Started' }));
  const [error, setError] = useState('');
  const set = (key, value) => { setValues((current) => ({ ...current, [key]: value })); setError(''); clearError(); };
  const submit = async (event) => { event.preventDefault(); if (!values.name.trim()) { setError('Enter a topic name.'); return; } await onSave(values); };
  return <EditorModal title={title} onClose={onClose}><form className="subject-editor-form" onSubmit={submit}>
    <label><span className="form-field-heading">Topic name <span className="required-star">*</span></span><input autoFocus maxLength="120" required value={values.name} onChange={(event) => set('name', event.target.value)} placeholder="For example, Differentiation" /></label>
    <label><span className="form-field-heading">Description <span className="optional-label">(optional)</span></span><textarea rows="3" maxLength="1200" value={values.description} onChange={(event) => set('description', event.target.value)} placeholder="What should you understand or practise?" /></label>
    <div className="subject-form-row"><label>Difficulty<select value={values.difficulty} onChange={(event) => set('difficulty', event.target.value)}>{difficultyOptions.map((value) => <option key={value}>{value}</option>)}</select></label><label>Priority<select value={values.priority} onChange={(event) => set('priority', event.target.value)}>{priorityOptions.map((value) => <option key={value}>{value}</option>)}</select></label></div>
    <div className="subject-form-row"><label><span className="form-field-heading">Estimated study time <span className="optional-label">(optional · minutes)</span></span><input type="number" min="0" max="1440" value={values.estimatedMinutes} onChange={(event) => set('estimatedMinutes', event.target.value)} placeholder="30" /></label><label><span className="form-field-heading">Target completion date <span className="optional-label">(optional)</span></span><input type="date" value={values.targetCompletionDate} onChange={(event) => set('targetCompletionDate', event.target.value)} /></label></div>
    <label>Learning status<select value={values.status} onChange={(event) => set('status', event.target.value)}>{statusOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
    {(error || saveError) && <div className="subject-form-error" role="alert">{error || saveError}</div>}
    <ModalActions saving={saving} onClose={onClose} submitLabel={initial ? 'Save changes' : 'Add topic'} />
  </form></EditorModal>;
}

function EditorModal({ title, onClose, children }) {
  useEffect(() => {
    const closeOnEscape = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  return <div className="subject-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="subject-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><span className="eyebrow">MY SUBJECTS</span><h2>{title}</h2></div><button className="subject-modal-close" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></header>{children}</section></div>;
}

function ModalActions({ saving, onClose, submitLabel }) {
  return <div className="subject-modal-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? <><LoaderCircle size={15} className="auth-spinner" /> Saving…</> : submitLabel}</button></div>;
}

function subjectErrorText(error) {
  if (error?.code === 'permission-denied') return 'Firestore rules blocked this request. Confirm the subject, chapter and topic rules are published for your account.';
  if (error?.code === 'unavailable' || /client is offline/i.test(error?.message || '')) return 'Egiye could not reach Firestore. Check your connection and retry.';
  return error?.message || 'Something went wrong. Please try again.';
}

function statusClass(status = '') {
  return status.toLowerCase().replace(/\s+/g, '-');
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}
