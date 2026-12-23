import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowRight, BarChart3, BookMarked, BookOpen,
  CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, Clock3,
  Download, Edit3, FileUp, Flag, Layers3, LoaderCircle, Pause, Play,
  Plus, Repeat2, RotateCcw, Search, Shuffle, Sparkles, Target, Trash2, X,
} from 'lucide-react';
import { addLocalDays, localDateKey, nextReviewSchedule, recallRatings, revisionConsistency, topicRecallSummary } from './revisionLogic.js';
import {
  archiveFlashcardDeck, completeTopicRevision, deleteFlashcard, importFlashcards,
  recordFlashcardReview, rescheduleTopicRevision, saveFlashcard, saveFlashcardDeck,
  scheduleTopicRevision, skipTopicRevision, subscribeFlashcardDecks,
  subscribeFlashcardReviews, subscribeFlashcards, subscribeRevisionRecords,
} from './revisionStore.js';
import { navigate } from './navigation.js';
import './revision.css';

const todayKey = () => localDateKey();
const dueDate = () => addLocalDays(todayKey(), 1);
const emptyDeck = () => ({ name: '', description: '', subjectId: '', subjectName: '', chapterId: '', chapterName: '', topicId: '', topicName: '' });
const emptyCard = () => ({ deckId: '', deckName: '', question: '', answer: '', explanation: '', hint: '', subjectId: '', subjectName: '', chapterId: '', chapterName: '', topicId: '', topicName: '' });

export default function RevisionPage({ user }) {
  const [records, setRecords] = useState([]);
  const [decks, setDecks] = useState([]);
  const [cards, setCards] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'flashcards' ? 'flashcards' : 'revisions');
  const [statusFilter, setStatusFilter] = useState('due');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [selectedDeckId, setSelectedDeckId] = useState('all');
  const [cardFilter, setCardFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [study, setStudy] = useState(null);
  const [shuffleMode, setShuffleMode] = useState(true);
  const importRef = useRef(null);

  useEffect(() => {
    let active = true;
    let stops = [];
    let count = 0;
    const loaded = () => { count += 1; if (active && count >= 5) { setReady(true); setLoadError(''); } };
    const onError = (error) => { if (active) { setReady(true); setLoadError(error?.code === 'permission-denied' ? 'Publish the revision and flashcard rules in firestore.rules before using this workspace.' : 'Some revision and flashcard records could not be loaded. Check your connection and try again.'); } };
    Promise.all([import('./revisionStore.js'), import('./subjectStore.js')]).then(([store, subjectStore]) => {
      if (!active) return;
      stops = [
        store.subscribeRevisionRecords(user.uid, (items) => { if (active) setRecords(items); loaded(); }, onError),
        store.subscribeFlashcardDecks(user.uid, (items) => { if (active) setDecks(items); loaded(); }, onError),
        store.subscribeFlashcards(user.uid, (items) => { if (active) setCards(items); loaded(); }, onError),
        store.subscribeFlashcardReviews(user.uid, (items) => { if (active) setReviews(items); loaded(); }, onError),
        subjectStore.subscribeSubjects(user.uid, (items) => { if (active) setSubjects(items.filter((item) => item.status !== 'archived')); loaded(); }, onError),
      ];
    }).catch(onError);
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);

  useEffect(() => {
    let active = true;
    if (!subjects.length) { setSubjectDetails({}); return undefined; }
    import('./subjectStore.js').then(({ getSubjectDetails }) => Promise.all(subjects.map((subject) => getSubjectDetails(user.uid, subject.id)))).then((items) => {
      if (active) setSubjectDetails(Object.fromEntries(items.filter(Boolean).map((subject) => [subject.id, subject])));
    }).catch(() => { if (active) setLoadError('Subject topics could not be loaded. Revision records are still available.'); });
    return () => { active = false; };
  }, [subjects, user.uid]);

  const topicItems = useMemo(() => Object.values(subjectDetails).flatMap((subject) => (subject.chapters || []).flatMap((chapter) => (chapter.topics || []).map((topic) => ({
    ...topic, subjectId: subject.id, subjectName: subject.name, subjectColor: subject.color,
    chapterId: chapter.id, chapterName: chapter.name,
  })))), [subjectDetails]);
  const topicMap = useMemo(() => Object.fromEntries(topicItems.map((topic) => [topic.id, topic])), [topicItems]);
  const recallByTopic = useMemo(() => topicRecallSummary(records.filter((item) => item.kind === 'topic'), reviews), [records, reviews]);
  const today = todayKey();
  const scheduled = records.filter((item) => item.kind === 'topic' && item.status === 'scheduled');
  const due = scheduled.filter((item) => item.scheduledDate === today);
  const overdue = scheduled.filter((item) => item.scheduledDate < today);
  const upcoming = scheduled.filter((item) => item.scheduledDate > today).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  const completedRecent = records.filter((item) => item.kind === 'topic' && item.status === 'completed' && item.completedDate >= addLocalDays(today, -29));
  const flaggedTopics = topicItems.filter((topic) => topic.status === 'Needs Revision');
  const activeDecks = decks.filter((deck) => deck.status !== 'archived');
  const activeDeckIds = new Set(activeDecks.map((deck) => deck.id));
  const activeCards = cards.filter((card) => card.status !== 'archived' && activeDeckIds.has(card.deckId));
  const cardDue = activeCards.filter((card) => !card.dueDate || card.dueDate <= today);
  const consistency = revisionConsistency(records, 30, today);
  const subjectTopics = topicItems.filter((topic) => subjectFilter === 'all' || topic.subjectId === subjectFilter);
  const filteredTopics = subjectTopics.filter((topic) => topicFilter === 'all' || topic.id === topicFilter);
  const filteredRecords = records.filter((record) => {
    if (record.kind !== 'topic') return false;
    if (subjectFilter !== 'all' && record.subjectId !== subjectFilter) return false;
    if (topicFilter !== 'all' && record.topicId !== topicFilter) return false;
    if (statusFilter === 'due') return record.status === 'scheduled' && record.scheduledDate === today;
    if (statusFilter === 'overdue') return record.status === 'scheduled' && record.scheduledDate < today;
    if (statusFilter === 'upcoming') return record.status === 'scheduled' && record.scheduledDate > today;
    if (statusFilter === 'date') return record.scheduledDate === selectedDate;
    if (statusFilter === 'completed') return record.status === 'completed';
    return ['scheduled', 'completed', 'skipped', 'rescheduled'].includes(record.status);
  }).sort((a, b) => (a.status === 'scheduled' ? 0 : 1) - (b.status === 'scheduled' ? 0 : 1) || String(a.scheduledDate || '').localeCompare(String(b.scheduledDate || '')));
  const visibleDeckCards = activeCards.filter((card) => selectedDeckId === 'all' || card.deckId === selectedDeckId).filter((card) => {
    const query = search.trim().toLowerCase();
    if (query && !`${card.question} ${card.answer} ${card.explanation} ${card.topicName}`.toLowerCase().includes(query)) return false;
    if (cardFilter === 'due') return !card.dueDate || card.dueDate <= today;
    if (cardFilter === 'needs-practice') return card.lastRating === 'again' || card.lastRating === 'hard';
    return true;
  });

  const run = async (action, success) => {
    setBusy(true); setFeedback('');
    try { const result = await action(); setFeedback(typeof success === 'function' ? success(result) : success); setModal(null); return result; }
    catch (error) { setFeedback(error?.message || 'That change could not be saved.'); return null; }
    finally { setBusy(false); }
  };
  const scheduleTopic = (topic, date = dueDate(), source = 'manual') => run(() => scheduleTopicRevision(user.uid, {
    subjectId: topic.subjectId, subjectName: topic.subjectName, chapterId: topic.chapterId, chapterName: topic.chapterName,
    topicId: topic.id, topicName: topic.name, scheduledDate: date, source,
    stage: topicRecallStage(records, reviews, topic.id), intervalDays: 1,
  }), (result) => result.created ? `Revision scheduled for ${formatDate(date)}.` : 'A revision for this topic already exists on that date.');
  const openStudyMode = (recordOrTopic) => {
    const topic = recordOrTopic.topicId ? topicMap[recordOrTopic.topicId] : recordOrTopic;
    if (!topic) return;
    navigate(`/study-mode?subject=${encodeURIComponent(topic.subjectId)}&chapter=${encodeURIComponent(topic.chapterId)}&topic=${encodeURIComponent(topic.id)}`);
  };
  const openPlanner = (record) => {
    const params = new URLSearchParams({ revision: '1', date: record.scheduledDate < today ? today : record.scheduledDate, subject: record.subjectId || '', chapter: record.chapterId || '', topic: record.topicId || '', title: `Revise ${record.topicName || 'topic'}` });
    params.set('topicName', record.topicName || 'topic');
    navigate(`/planner?${params.toString()}`);
  };
  const addTask = async (record) => {
    const result = await run(() => import('./studyPlanStore.js').then(({ createRevisionTask }) => createRevisionTask(user.uid, record)), (saved) => saved.created ? 'Revision task added to My Tasks.' : 'A task for this revision already exists.');
    if (result?.id) navigate(`/tasks?task=${encodeURIComponent(result.id)}`);
  };
  const startFlashcardStudy = (onlyDue) => {
    let pool = visibleDeckCards.filter((card) => !onlyDue || !card.dueDate || card.dueDate <= today);
    if (shuffleMode) pool = shuffle(pool);
    if (!pool.length) { setFeedback(onlyDue ? 'There are no cards due in this deck right now.' : 'Add a few cards to this deck before practising.'); return; }
    setStudy({ id: sessionId(), cards: pool, index: 0, flipped: false, responses: {}, complete: false });
  };
  const rateFlashcard = async (card, rating) => {
    if (study.responses[card.id]) return;
    const result = await run(() => recordFlashcardReview(user.uid, card, rating, study.id), (saved) => saved?.duplicate ? 'This card already has a rating in this session.' : `Rating saved. Next review: ${formatDate(saved?.dueDate)}.`);
    if (result && !result.duplicate) setStudy((current) => ({ ...current, responses: { ...current.responses, [card.id]: rating }, reviewDueDates: { ...(current.reviewDueDates || {}), [card.id]: result.dueDate } }));
  };
  const importFile = async (file) => {
    if (!file || selectedDeckId === 'all') { setFeedback('Choose one deck before importing cards.'); return; }
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('Import a JSON file containing a list of cards.');
      const deck = activeDecks.find((item) => item.id === selectedDeckId);
      await run(() => importFlashcards(user.uid, deck, parsed), (count) => `${count} flashcards imported.`);
    } catch (error) { setFeedback(error?.message || 'The selected file could not be read.'); }
    if (importRef.current) importRef.current.value = '';
  };
  const exportCards = () => {
    const blob = new Blob([JSON.stringify(visibleDeckCards.map(({ question, answer, explanation, hint, topicId, topicName }) => ({ question, answer, explanation, hint, topicId, topicName })), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `egiye-flashcards-${selectedDeckId === 'all' ? 'all-decks' : 'deck'}.json`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div className="revision-page">
    <header className="revision-heading"><div><div className="eyebrow">REVISIT · RECALL · BUILD</div><h1>Revision &amp; flashcards</h1><p>Bring topics back at useful intervals and practise recalling them in your own words.</p></div><div className="revision-heading-actions"><button className="revision-secondary" onClick={() => { setTab('flashcards'); setModal({ type: 'deck', value: emptyDeck() }); }}><Layers3 size={15} /> New deck</button><button className="revision-primary" onClick={() => { setTab('revisions'); setModal({ type: 'schedule', value: { topicId: '', scheduledDate: dueDate() } }); }}><Plus size={15} /> Schedule revision</button></div></header>
    {feedback && <div className={`revision-feedback ${feedback.includes('could not') || feedback.includes('already exists') || feedback.includes('Choose') ? 'revision-feedback-error' : ''}`} role="status">{feedback}<button aria-label="Dismiss" onClick={() => setFeedback('')}><X size={15} /></button></div>}
    {loadError && <div className="revision-error"><strong>Some records are unavailable.</strong><span>{loadError}</span></div>}
    <section className="revision-stats" aria-label="Revision overview"><RevisionStat icon={CalendarDays} label="Due today" value={ready ? due.length : '…'} note="Topic reviews" /><RevisionStat icon={AlertCircle} label="Overdue" value={ready ? overdue.length : '…'} note="Past-due reviews" /><RevisionStat icon={CalendarDays} label="Upcoming" value={ready ? upcoming.length : '…'} note="Future reviews" /><RevisionStat icon={Check} label="Done this month" value={ready ? completedRecent.length : '…'} note="Topic reviews" /><RevisionStat icon={BookMarked} label="Cards due" value={ready ? cardDue.length : '…'} note={`${activeDecks.length} deck${activeDecks.length === 1 ? '' : 's'}`} /><RevisionStat icon={BarChart3} label="30-day consistency" value={ready ? `${Math.round(consistency.percentage)}%` : '…'} note={`${consistency.completed}/${consistency.scheduled} reviews`} /></section>
    <nav className="revision-tabs" aria-label="Revision workspace sections">{[['revisions', 'Revision queue', CalendarDays], ['flashcards', 'Flashcards', Layers3], ['retention', 'Recall indicators', BarChart3]].map(([id, title, Icon]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={16} />{title}</button>)}</nav>
    {!ready ? <div className="revision-loading"><LoaderCircle size={20} className="revision-spin" /> Loading your topics, revisions, decks and cards…</div> : tab === 'revisions' ? <>
      <section className="revision-attention panel"><div className="revision-section-heading"><div><h2>Topics asking for another look</h2><p>These topics are marked Needs Revision in your existing subject records.</p></div><span><Flag size={17} /></span></div>{flaggedTopics.length ? <div className="revision-flagged-list">{flaggedTopics.slice(0, 6).map((topic) => <TopicAttention key={topic.id} topic={topic} recall={recallByTopic[topic.id]} onSchedule={() => scheduleTopic(topic, dueDate(), 'topic-needs-revision')} onStudy={() => openStudyMode(topic)} />)}</div> : <RevisionEmpty icon={Check} title="No topics are flagged right now" detail="When a task or study session marks a topic for revision, it will appear here. You can also schedule any topic below." compact />}</section>
      <div className="revision-layout"><section className="revision-queue panel"><div className="revision-section-heading"><div><h2>Topic revision queue</h2><p>Rate each review to schedule the next one.</p></div><span><Repeat2 size={17} /></span></div><div className="revision-filters"><label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="due">Due today</option><option value="overdue">Overdue</option><option value="upcoming">Upcoming</option><option value="date">Selected calendar date</option><option value="completed">Completed</option><option value="all">All history</option></select></label><label>Subject<select value={subjectFilter} onChange={(event) => { setSubjectFilter(event.target.value); setTopicFilter('all'); }}><option value="all">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label>Topic<select value={topicFilter} onChange={(event) => setTopicFilter(event.target.value)}><option value="all">All topics</option>{filteredTopics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label></div>{filteredRecords.length ? <div className="revision-record-list">{filteredRecords.map((record) => <RevisionRecordCard key={record.id} record={record} topic={topicMap[record.topicId]} recall={recallByTopic[record.topicId]} onStart={() => setModal({ type: 'complete', record, notes: '' })} onStudy={() => openStudyMode(record)} onPlanner={() => openPlanner(record)} onTask={() => addTask(record)} onReschedule={() => setModal({ type: 'reschedule', record, date: addLocalDays(today, 1) })} onSkip={() => run(() => skipTopicRevision(user.uid, record), 'Revision skipped and kept in history.')} />)}</div> : <RevisionEmpty icon={CalendarDays} title={statusFilter === 'due' ? 'No topic reviews due today' : 'No revisions in this view'} detail="You can schedule a topic manually or start with a topic that needs revision." action="Schedule a topic" onClick={() => setModal({ type: 'schedule', value: { topicId: '', scheduledDate: dueDate() } })} compact />}</section><RevisionCalendar records={records} month={month} selectedDate={selectedDate} onMonth={setMonth} onSelect={(date) => { setSelectedDate(date); setStatusFilter('date'); }} /></div>
    </> : tab === 'flashcards' ? <>
      <div className="revision-section-heading revision-deck-title"><div><h2>Flashcard decks</h2><p>Create cards, link them to topics, then practise due cards without seeing the answer first.</p></div><div><button className="revision-secondary" onClick={exportCards} disabled={!visibleDeckCards.length}><Download size={14} /> Export JSON</button><button className="revision-secondary" onClick={() => importRef.current?.click()} disabled={selectedDeckId === 'all'}><FileUp size={14} /> Import JSON</button><input ref={importRef} hidden type="file" accept="application/json,.json" onChange={(event) => importFile(event.target.files?.[0])} /><button className="revision-primary" onClick={() => setModal({ type: 'deck', value: emptyDeck() })}><Plus size={15} /> New deck</button></div></div>
      <div className="revision-deck-toolbar"><label>Deck<select value={selectedDeckId} onChange={(event) => setSelectedDeckId(event.target.value)}><option value="all">All active decks</option>{activeDecks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label><label>Cards<select value={cardFilter} onChange={(event) => setCardFilter(event.target.value)}><option value="all">All cards</option><option value="due">Due now</option><option value="needs-practice">Needs more practice</option></select></label><label className="revision-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search questions, answers or topics" /></label><label className="revision-shuffle-toggle"><input type="checkbox" checked={shuffleMode} onChange={(event) => setShuffleMode(event.target.checked)} /><Shuffle size={14} /> Shuffle study order</label></div>
      {activeDecks.length ? <div className="revision-deck-grid">{activeDecks.filter((deck) => selectedDeckId === 'all' || selectedDeckId === deck.id).map((deck) => <DeckCard key={deck.id} deck={deck} cards={activeCards.filter((card) => card.deckId === deck.id)} reviews={reviews.filter((item) => item.deckId === deck.id)} onEdit={() => setModal({ type: 'deck', value: deck })} onArchive={() => run(() => archiveFlashcardDeck(user.uid, deck.id), 'Deck archived. Its cards and review history are preserved.')} onAdd={() => setModal({ type: 'card', value: { ...emptyCard(), deckId: deck.id, deckName: deck.name, subjectId: deck.subjectId || '', subjectName: deck.subjectName || '', chapterId: deck.chapterId || '', chapterName: deck.chapterName || '', topicId: deck.topicId || '', topicName: deck.topicName || '' } })} onPractice={(onlyDue) => { setSelectedDeckId(deck.id); let pool = activeCards.filter((card) => card.deckId === deck.id && (!onlyDue || !card.dueDate || card.dueDate <= today)); if (shuffleMode) pool = shuffle(pool); if (pool.length) setStudy({ id: sessionId(), cards: pool, index: 0, flipped: false, responses: {}, complete: false }); else setFeedback(onlyDue ? 'No cards in this deck are due yet.' : 'Add a few cards before starting a practice session.'); }} />)}</div> : <RevisionEmpty icon={Layers3} title="Create your first deck" detail="Group flashcards by subject, chapter, course or any way that helps you practise." action="Create a deck" onClick={() => setModal({ type: 'deck', value: emptyDeck() })} />}
      {visibleDeckCards.length > 0 && <section className="revision-card-browser"><div><h3>Cards in this view <span>{visibleDeckCards.length}</span></h3><button className="revision-primary" onClick={() => startFlashcardStudy(cardFilter === 'due')}><Play size={14} /> Practice {cardFilter === 'due' ? 'due cards' : 'cards'}</button><button className="revision-secondary" onClick={() => setModal({ type: 'card', value: { ...emptyCard(), deckId: selectedDeckId !== 'all' ? selectedDeckId : activeDecks[0]?.id, deckName: activeDecks.find((item) => item.id === selectedDeckId)?.name || activeDecks[0]?.name || '' } })}><Plus size={14} /> Add card</button></div>{visibleDeckCards.slice(0, 12).map((card) => <FlashcardRow key={card.id} card={card} onEdit={() => setModal({ type: 'card', value: card })} onDelete={() => setModal({ type: 'delete-card', card })} />)}{visibleDeckCards.length > 12 && <p className="revision-list-note">Showing 12 cards. Use search to narrow the list.</p>}</section>}
    </> : <RetentionPanel topics={topicItems} records={records} reviews={reviews} recallByTopic={recallByTopic} cards={activeCards} />}

    {study && <FlashcardStudy study={study} setStudy={setStudy} busy={busy} onRate={rateFlashcard} />}
    {modal?.type === 'deck' && <DeckModal initial={modal.value} subjects={subjects} details={subjectDetails} busy={busy} onClose={() => setModal(null)} onSave={(values) => run(() => saveFlashcardDeck(user.uid, modal.value.id, values), modal.value.id ? 'Deck updated.' : 'Deck created.')} />}
    {modal?.type === 'card' && <CardModal initial={modal.value} decks={activeDecks} subjects={subjects} details={subjectDetails} busy={busy} onClose={() => setModal(null)} onSave={(values) => run(() => saveFlashcard(user.uid, modal.value.id, values), modal.value.id ? 'Flashcard updated.' : 'Flashcard created.')} />}
    {modal?.type === 'schedule' && <ScheduleModal topics={topicItems} initial={modal.value} busy={busy} onClose={() => setModal(null)} onSave={(topic, date) => run(() => scheduleTopicRevision(user.uid, { subjectId: topic.subjectId, subjectName: topic.subjectName, chapterId: topic.chapterId, chapterName: topic.chapterName, topicId: topic.id, topicName: topic.name, scheduledDate: date, stage: topicRecallStage(records, reviews, topic.id), intervalDays: 1, source: 'manual' }), (result) => result.created ? `Revision scheduled for ${formatDate(date)}.` : 'A revision for this topic already exists on that date.')} />}
    {modal?.type === 'complete' && <CompleteRevisionModal record={modal.record} topic={topicMap[modal.record.topicId]} notes={modal.notes} busy={busy} onClose={() => setModal(null)} setNotes={(notes) => setModal({ ...modal, notes })} onRate={(rating) => run(() => completeTopicRevision(user.uid, modal.record, rating, modal.notes), (result) => result?.alreadyCompleted ? 'This revision was already completed.' : `Revision saved. Next review due ${formatDate(result?.nextDate)}.`)} />}
    {modal?.type === 'reschedule' && <RescheduleModal record={modal.record} date={modal.date} busy={busy} onClose={() => setModal(null)} setDate={(date) => setModal({ ...modal, date })} onSave={() => run(() => rescheduleTopicRevision(user.uid, modal.record, modal.date), (result) => result?.moved ? `Revision moved to ${formatDate(modal.date)}.` : 'This revision is already on that date.')} />}
    {modal?.type === 'delete-card' && <ConfirmModal title="Delete flashcard?" detail={`Remove “${modal.card.question}”? Its review history will remain available.`} busy={busy} onClose={() => setModal(null)} onConfirm={() => run(() => deleteFlashcard(user.uid, modal.card.id), 'Flashcard deleted. Its review history is preserved.')} />}
  </div>;
}

function RevisionStat({ icon: Icon, label, value, note }) { return <article className="revision-stat"><span><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong><p>{note}</p></div></article>; }
function RevisionEmpty({ icon: Icon, title, detail, action, onClick, compact = false }) { return <div className={`revision-empty ${compact ? 'compact' : ''}`}><span><Icon size={20} /></span><strong>{title}</strong><p>{detail}</p>{action && <button className="revision-primary" onClick={onClick}><Plus size={14} />{action}</button>}</div>; }

function TopicAttention({ topic, recall, onSchedule, onStudy }) {
  return <article className="revision-topic-attention"><span className="revision-topic-dot" style={{ '--topic-color': topic.subjectColor || '#719274' }} /><div><strong>{topic.name}</strong><small>{topic.subjectName} · {topic.chapterName}</small><small>{recall?.indicator || 'No recall ratings yet'}</small></div><button className="revision-secondary" onClick={onStudy}><BookOpen size={13} /> Study</button><button className="revision-primary" onClick={onSchedule}><Plus size={13} /> Schedule</button></article>;
}

function RevisionRecordCard({ record, topic, recall, onStart, onStudy, onPlanner, onTask, onReschedule, onSkip }) {
  const status = record.status === 'scheduled' && record.scheduledDate < todayKey() ? 'overdue' : record.status;
  const subjectId = topic?.subjectId || record.subjectId;
  const chapterId = topic?.chapterId || record.chapterId;
  const topicId = topic?.id || record.topicId;
  const resourcesHref = subjectId ? `/resources?subject=${encodeURIComponent(subjectId)}${chapterId ? `&chapter=${encodeURIComponent(chapterId)}` : ''}${topicId ? `&topic=${encodeURIComponent(topicId)}` : ''}` : '/resources';
  return <article className={`revision-record revision-record-${status}`}><span className="revision-record-icon">{record.status === 'completed' ? <Check size={15} /> : status === 'overdue' ? <AlertCircle size={15} /> : <BookMarked size={15} />}</span><div className="revision-record-content"><div className="revision-record-title"><strong>{topic?.name || record.topicName || 'Topic revision'}</strong><span className={`revision-status ${status}`}>{status}</span></div><small>{topic?.subjectName || record.subjectName || 'Subject'} · {topic?.chapterName || record.chapterName || 'Chapter'} · {formatDate(record.scheduledDate)}</small>{record.status === 'completed' ? <p><b>{labelRating(record.rating)}</b>{record.notes ? ` · ${record.notes}` : ''}{record.nextDueDate ? ` · Next review ${formatDate(record.nextDueDate)}` : ''}</p> : <p>{recall?.indicator || 'A short recall check can guide your next interval.'}</p>}</div><div className="revision-record-actions"><a className="revision-secondary revision-resources-link" href={resourcesHref}>Resources &amp; notes</a>{record.status === 'scheduled' && <><button className="revision-small-primary" onClick={onStart}><Check size={13} /> Rate review</button><button className="revision-secondary" onClick={onPlanner}><CalendarDays size={13} /> Plan</button><button className="revision-secondary" onClick={onTask}><Check size={13} /> Add task</button><button className="revision-icon-button" title="Reschedule" aria-label="Reschedule revision" onClick={onReschedule}><CalendarDays size={14} /></button><button className="revision-icon-button" title="Study this topic" aria-label="Study this topic" onClick={onStudy}><BookOpen size={14} /></button><button className="revision-icon-button" title="Skip this occurrence" aria-label="Skip this revision" onClick={onSkip}><X size={14} /></button></>}</div></article>;
}

function RevisionCalendar({ records, month, selectedDate, onMonth, onSelect }) {
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const first = new Date(year, monthIndex, 1);
  const start = new Date(year, monthIndex, 1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, index) => { const date = new Date(start); date.setDate(date.getDate() + index); return date; });
  const countFor = (key) => records.filter((item) => item.kind === 'topic' && item.scheduledDate === key && ['scheduled', 'completed'].includes(item.status)).length;
  const selected = records.filter((item) => item.kind === 'topic' && item.scheduledDate === selectedDate);
  return <section className="revision-calendar panel"><div className="revision-section-heading"><div><h2>Revision calendar</h2><p>Scheduled and completed topic reviews</p></div><span><CalendarDays size={16} /></span></div><div className="revision-month-nav"><button aria-label="Previous month" onClick={() => onMonth(new Date(year, monthIndex - 1, 1))}><ChevronLeft size={16} /></button><strong>{month.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</strong><button aria-label="Next month" onClick={() => onMonth(new Date(year, monthIndex + 1, 1))}><ChevronRight size={16} /></button></div><div className="revision-calendar-grid"><div className="revision-calendar-weekdays">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <span key={day}>{day}</span>)}</div><div className="revision-calendar-days">{cells.map((date) => { const key = localDateKey(date); const count = countFor(key); return <button key={key} className={`${date.getMonth() !== monthIndex ? 'outside' : ''} ${key === selectedDate ? 'selected' : ''} ${key === todayKey() ? 'today' : ''}`} onClick={() => onSelect(key)}><strong>{date.getDate()}</strong>{count > 0 && <small>{count}</small>}</button>; })}</div></div><div className="revision-calendar-day"><strong>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</strong>{selected.length ? selected.slice(0, 4).map((item) => <span key={item.id}><i className={item.status === 'completed' ? 'complete' : item.scheduledDate < todayKey() ? 'overdue' : ''} />{item.topicName || 'Topic revision'} · {item.status}</span>) : <small>No revisions scheduled on this date.</small>}</div></section>;
}

function DeckCard({ deck, cards, reviews, onEdit, onArchive, onAdd, onPractice }) {
  const due = cards.filter((card) => !card.dueDate || card.dueDate <= todayKey()).length;
  const correct = reviews.filter((item) => item.correct).length;
  const accuracy = reviews.length ? Math.round(correct / reviews.length * 100) : 0;
  const resourcesHref = deck.subjectId ? `/resources?subject=${encodeURIComponent(deck.subjectId)}${deck.chapterId ? `&chapter=${encodeURIComponent(deck.chapterId)}` : ''}${deck.topicId ? `&topic=${encodeURIComponent(deck.topicId)}` : ''}` : '/resources';
  return <article className="revision-deck-card"><div className="revision-deck-card-heading"><span><Layers3 size={17} /></span><div><strong>{deck.name}</strong><small>{[deck.subjectName, deck.chapterName, deck.topicName].filter(Boolean).join(' · ') || 'Not linked to a subject'}</small></div><button className="revision-icon-button" aria-label={`Edit ${deck.name}`} onClick={onEdit}><Edit3 size={14} /></button></div>{deck.description && <p>{deck.description}</p>}<div className="revision-deck-metrics"><div><small>Cards</small><strong>{cards.length}</strong></div><div><small>Due</small><strong>{due}</strong></div><div><small>Recorded accuracy</small><strong>{reviews.length ? `${accuracy}%` : '—'}</strong></div></div><div className="revision-deck-actions"><button className="revision-small-primary" onClick={() => onPractice(true)}><Play size={13} /> Practice due</button><button onClick={() => onPractice(false)}><BookOpen size={13} /> Study all</button><button onClick={onAdd}><Plus size={13} /> Add card</button><a className="revision-secondary revision-resources-link" href={resourcesHref}>Resources</a><button className="revision-icon-button" aria-label={`Archive ${deck.name}`} title="Archive deck" onClick={onArchive}><Pause size={14} /></button></div></article>;
}

function FlashcardRow({ card, onEdit, onDelete }) {
  const due = !card.dueDate || card.dueDate <= todayKey();
  return <article className="revision-flashcard-row"><span><CircleHelp size={15} /></span><div><strong>{card.question}</strong><small>{[card.deckName, card.topicName].filter(Boolean).join(' · ') || 'No topic linked'} · {card.attempts || 0} review{Number(card.attempts || 0) === 1 ? '' : 's'}</small></div><b className={due ? 'due' : ''}>{due ? 'Due' : `Next ${formatDate(card.dueDate)}`}</b><button className="revision-icon-button" aria-label="Edit flashcard" onClick={onEdit}><Edit3 size={14} /></button><button className="revision-icon-button danger" aria-label="Delete flashcard" onClick={onDelete}><Trash2 size={14} /></button></article>;
}

function RetentionPanel({ topics, records, reviews, recallByTopic, cards }) {
  const repeatedDifficulty = topics.filter((topic) => recallByTopic[topic.id]?.recentDifficulty >= 2).sort((a, b) => recallByTopic[b.id].recentDifficulty - recallByTopic[a.id].recentDifficulty);
  const strongRecall = topics.filter((topic) => recallByTopic[topic.id]?.reviews >= 3 && ['good', 'easy'].includes(recallByTopic[topic.id].latestRating));
  const totalCorrect = reviews.filter((item) => item.correct).length;
  const accuracy = reviews.length ? Math.round(totalCorrect / reviews.length * 100) : null;
  return <>
    <div className="revision-retention-note"><Sparkles size={17} /><p>These are learning indicators from your own recall ratings and flashcard answers. They describe recorded practice, not a scientific measurement of memory.</p></div>
    <div className="revision-retention-stats"><RevisionStat icon={Target} label="Rated topic reviews" value={records.filter((item) => item.status === 'completed' && item.rating).length} note="Again, Hard, Good and Easy ratings" /><RevisionStat icon={Layers3} label="Flashcards reviewed" value={reviews.length} note={`${cards.length} current cards`} /><RevisionStat icon={Check} label="Flashcard accuracy" value={accuracy == null ? '—' : `${accuracy}%`} note={`${totalCorrect} recalled correctly`} /><RevisionStat icon={Flag} label="Topics needing practice" value={repeatedDifficulty.length} note="Two or more recent Again/Hard ratings" /></div>
    <div className="revision-retention-columns"><section className="revision-retention-panel"><h2>More practice may help</h2>{repeatedDifficulty.length ? repeatedDifficulty.slice(0, 8).map((topic) => <RetentionTopic key={topic.id} topic={topic} summary={recallByTopic[topic.id]} />) : <RevisionEmpty icon={Check} title="No repeated difficulty flags" detail="Topics with repeated Again or Hard ratings will appear here." compact />}</section><section className="revision-retention-panel"><h2>Recorded recall looks steady</h2>{strongRecall.length ? strongRecall.slice(0, 8).map((topic) => <RetentionTopic key={topic.id} topic={topic} summary={recallByTopic[topic.id]} />) : <RevisionEmpty icon={BookMarked} title="Keep building a recall record" detail="Topics with several Good or Easy ratings will appear here." compact />}</section></div>
    <section className="revision-retention-panel revision-review-history"><h2>Recent flashcard reviews</h2>{reviews.length ? reviews.slice(0, 10).map((item) => <article key={item.id}><span className={item.correct ? 'review-correct' : 'review-again'}>{item.correct ? <Check size={14} /> : <AlertCircle size={14} />}</span><div><strong>{item.question || 'Flashcard no longer in this deck'}</strong><small>{item.deckName || 'Flashcards'} · {formatDate(item.reviewedAt)}</small></div><b className={`rating-${item.rating}`}>{labelRating(item.rating)}</b></article>) : <RevisionEmpty icon={Layers3} title="No flashcard reviews yet" detail="Rate cards during practice to build your review history." compact />}</section>
  </>;
}
function RetentionTopic({ topic, summary }) { return <article className="revision-retention-topic"><span className="revision-topic-dot" style={{ '--topic-color': topic.subjectColor || '#719274' }} /><div><strong>{topic.name}</strong><small>{topic.subjectName} · {summary.reviews} rated reviews · latest {labelRating(summary.latestRating)}</small></div><b>{summary.indicator}</b></article>; }

function FlashcardStudy({ study, setStudy, busy, onRate }) {
  const card = study.cards[study.index];
  const rated = study.responses[card?.id];
  const responseValues = Object.values(study.responses);
  const correct = responseValues.filter((rating) => rating !== 'again').length;
  const total = study.cards.length;
  const finish = () => setStudy((current) => ({ ...current, complete: true }));
  if (study.complete) return <div className="revision-study-backdrop"><section className="revision-study-summary"><button className="revision-icon-button" aria-label="Close summary" onClick={() => setStudy(null)}><X size={18} /></button><span className="revision-study-summary-icon"><Check size={22} /></span><div className="eyebrow">PRACTICE SESSION SAVED</div><h2>Nice work staying with it.</h2><p>{responseValues.length} of {total} cards rated · {correct} recalled correctly{responseValues.length ? ` · ${Math.round(correct / responseValues.length * 100)}% recorded accuracy` : ''}</p><div className="revision-summary-breakdown">{recallRatings.map((item) => <span key={item.id}><strong>{responseValues.filter((value) => value === item.id).length}</strong>{item.label}</span>)}</div><button className="revision-primary" onClick={() => setStudy(null)}>Back to flashcards</button></section></div>;
  return <div className="revision-study-backdrop"><section className="revision-study-dialog"><header><div><div className="eyebrow">FLASHCARD PRACTICE · {study.index + 1} OF {total}</div><h2>{card.deckName || 'Flashcards'}</h2></div><button className="revision-icon-button" aria-label="Exit practice" onClick={finish}><X size={18} /></button></header><div className="revision-study-progress"><i><em style={{ width: `${(study.index + (rated ? 1 : 0)) / total * 100}%` }} /></i><small>{Object.keys(study.responses).length} rated</small></div><button className={`revision-flip-card ${study.flipped ? 'flipped' : ''}`} onClick={() => setStudy((current) => ({ ...current, flipped: !current.flipped }))}><span>{study.flipped ? 'ANSWER' : 'QUESTION'}</span><strong>{study.flipped ? card.answer : card.question}</strong>{!study.flipped && card.hint && <small>Hint: {card.hint}</small>}{study.flipped && card.explanation && <p>{card.explanation}</p>}<em>{study.flipped ? 'Click to return to question' : 'Think of your answer, then reveal'}</em></button>{rated ? <div className="revision-rated-note"><Check size={15} /> Saved as {labelRating(rated)} · next review {formatDate(study.reviewDueDates?.[card.id] || card.dueDate)}</div> : study.flipped ? <div className="revision-rating-choices"><strong>How well did you recall it?</strong><div>{recallRatings.map((item) => <button key={item.id} disabled={busy} className={`rating-${item.id}`} onClick={() => onRate(card, item.id)}><b>{item.label}</b><small>{item.detail}</small></button>)}</div></div> : <p className="revision-reveal-hint">Try to recall the answer before turning the card over.</p>}<footer><button className="revision-secondary" disabled={study.index === 0} onClick={() => setStudy((current) => ({ ...current, index: current.index - 1, flipped: false }))}><ArrowLeft size={14} /> Previous</button><span>{study.index + 1} / {total}</span>{study.index < total - 1 ? <button className="revision-primary" onClick={() => setStudy((current) => ({ ...current, index: current.index + 1, flipped: false }))}>Next <ArrowRight size={14} /></button> : <button className="revision-primary" onClick={finish}>Session summary <Check size={14} /></button>}</footer></section></div>;
}

function DeckModal({ initial, subjects, details, busy, onClose, onSave }) {
  const [value, setValue] = useState({ ...emptyDeck(), ...initial });
  const chapters = details[value.subjectId]?.chapters || [];
  const topicOptions = chapters.filter((chapter) => !value.chapterId || chapter.id === value.chapterId).flatMap((chapter) => (chapter.topics || []).map((topic) => ({ ...topic, chapterId: chapter.id, chapterName: chapter.name })));
  return <Dialog title={initial.id ? 'Edit deck' : 'Create a deck'} onClose={onClose}><form className="revision-form" onSubmit={(event) => { event.preventDefault(); onSave(value); }}>
    <label><span className="form-field-heading">Deck name <span className="required-star">*</span></span><input required maxLength="100" value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} placeholder="e.g. Biology · Cell structure" /></label>
    <label>Description<textarea value={value.description} onChange={(event) => setValue({ ...value, description: event.target.value })} /></label>
    <div className="revision-form-row"><label>Subject<select value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); setValue({ ...value, subjectId: event.target.value, subjectName: subject?.name || '', chapterId: '', chapterName: '', topicId: '', topicName: '' }); }}><option value="">No subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
      <label>Chapter<select value={value.chapterId || ''} onChange={(event) => { const chapter = chapters.find((item) => item.id === event.target.value); setValue({ ...value, chapterId: event.target.value, chapterName: chapter?.name || '', topicId: '', topicName: '' }); }}><option value="">Any chapter</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select></label></div>
    <label>Topic<select value={value.topicId || ''} onChange={(event) => { const topic = topicOptions.find((item) => item.id === event.target.value); setValue({ ...value, topicId: event.target.value, topicName: topic?.name || '', chapterId: topic?.chapterId || value.chapterId, chapterName: topic?.chapterName || value.chapterName }); }}><option value="">No topic</option>{topicOptions.map((topic) => <option key={topic.id} value={topic.id}>{topic.chapterName} · {topic.name}</option>)}</select></label>
    <DialogActions busy={busy} onClose={onClose} label={initial.id ? 'Save deck' : 'Create deck'} />
  </form></Dialog>;
}
function CardModal({ initial, decks, subjects, details, busy, onClose, onSave }) {
  const [value, setValue] = useState({ ...emptyCard(), ...initial });
  const chapters = details[value.subjectId]?.chapters || [];
  const selectedDeck = decks.find((deck) => deck.id === value.deckId);
  return <Dialog title={initial.id ? 'Edit flashcard' : 'Create flashcard'} onClose={onClose}><form className="revision-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...value, deckName: selectedDeck?.name || value.deckName }); }}><label><span className="form-field-heading">Deck <span className="required-star">*</span></span><select required value={value.deckId || ''} onChange={(event) => { const deck = decks.find((item) => item.id === event.target.value); setValue({ ...value, deckId: event.target.value, deckName: deck?.name || '', subjectId: deck?.subjectId || '', subjectName: deck?.subjectName || '', chapterId: deck?.chapterId || '', chapterName: deck?.chapterName || '', topicId: deck?.topicId || '', topicName: deck?.topicName || '' }); }}><option value="">Choose a deck</option>{decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label><label><span className="form-field-heading">Question <span className="required-star">*</span></span><input required maxLength="1200" value={value.question} onChange={(event) => setValue({ ...value, question: event.target.value })} placeholder="What should you recall?" /></label><label><span className="form-field-heading">Answer <span className="required-star">*</span></span><textarea required maxLength="2400" value={value.answer} onChange={(event) => setValue({ ...value, answer: event.target.value })} /></label><label><span className="form-field-heading">Hint <span className="optional-label">(optional)</span></span><input maxLength="500" value={value.hint} onChange={(event) => setValue({ ...value, hint: event.target.value })} /></label><label>Explanation<textarea maxLength="1600" value={value.explanation} onChange={(event) => setValue({ ...value, explanation: event.target.value })} /></label><div className="revision-form-row"><label>Subject<select value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); setValue({ ...value, subjectId: event.target.value, subjectName: subject?.name || '', chapterId: '', chapterName: '', topicId: '', topicName: '' }); }}><option value="">No subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label>Chapter<select value={value.chapterId || ''} onChange={(event) => { const chapter = chapters.find((item) => item.id === event.target.value); setValue({ ...value, chapterId: event.target.value, chapterName: chapter?.name || '', topicId: '', topicName: '' }); }}><option value="">Any chapter</option>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select></label></div><label>Topic<select value={value.topicId || ''} onChange={(event) => { const topic = chapters.flatMap((chapter) => chapter.topics || []).find((item) => item.id === event.target.value); setValue({ ...value, topicId: event.target.value, topicName: topic?.name || '' }); }}><option value="">No topic</option>{chapters.flatMap((chapter) => (chapter.topics || []).map((topic) => ({ ...topic, chapterName: chapter.name }))).map((topic) => <option key={topic.id} value={topic.id}>{topic.chapterName} · {topic.name}</option>)}</select></label><DialogActions busy={busy} onClose={onClose} label={initial.id ? 'Save card' : 'Create card'} /></form></Dialog>;
}

function ScheduleModal({ topics, initial, busy, onClose, onSave }) {
  const [topicId, setTopicId] = useState(initial.topicId || '');
  const [date, setDate] = useState(initial.scheduledDate || dueDate());
  return <Dialog title="Schedule topic revision" onClose={onClose}><form className="revision-form" onSubmit={(event) => { event.preventDefault(); const topic = topics.find((item) => item.id === topicId); if (topic) onSave(topic, date); }}><label><span className="form-field-heading">Topic <span className="required-star">*</span></span><select required value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">Choose a topic</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.subjectName} · {topic.chapterName} · {topic.name}</option>)}</select></label><label><span className="form-field-heading">Revision date <span className="required-star">*</span></span><input required type="date" min={todayKey()} value={date} onChange={(event) => setDate(event.target.value)} /></label><p className="revision-form-note">After each review, your rating sets the next spaced-repetition interval.</p><DialogActions busy={busy} onClose={onClose} label="Schedule revision" /></form></Dialog>;
}

function CompleteRevisionModal({ record, topic, notes, setNotes, busy, onClose, onRate }) { return <Dialog title="Complete topic revision" onClose={onClose}><div className="revision-rate-form"><div className="revision-rate-topic"><span><BookMarked size={16} /></span><div><strong>{topic?.name || record.topicName}</strong><small>{topic?.subjectName || record.subjectName} · scheduled {formatDate(record.scheduledDate)}</small></div></div><label><span className="form-field-heading">Notes <span className="optional-label">(optional)</span></span><textarea maxLength="1200" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What was clear, or what needs another look?" /></label><strong className="revision-rate-heading">How well could you recall this topic?</strong><div className="revision-rate-choices">{recallRatings.map((item) => <button key={item.id} className={`rating-${item.id}`} disabled={busy} onClick={() => onRate(item.id)}><b>{item.label}</b><small>{item.detail}</small><span>Next interval: {intervalFor(record, item.id)} day{intervalFor(record, item.id) === 1 ? '' : 's'}</span></button>)}</div><button className="revision-secondary revision-modal-cancel" onClick={onClose}>Cancel</button></div></Dialog>; }

function RescheduleModal({ record, date, busy, onClose, setDate, onSave }) { return <Dialog title="Reschedule revision" onClose={onClose}><div className="revision-form"><p className="revision-form-note">Move the occurrence for <strong>{record.topicName}</strong>. The original date stays in revision history.</p><label>New date<input type="date" min={todayKey()} value={date} onChange={(event) => setDate(event.target.value)} /></label><DialogActions busy={busy} onClose={onClose} label="Move revision" onSave={onSave} /></div></Dialog>; }
function ConfirmModal({ title, detail, busy, onClose, onConfirm }) { return <Dialog title={title} onClose={onClose}><div className="revision-form"><p>{detail}</p><div className="revision-dialog-actions"><button className="revision-secondary" onClick={onClose}>Cancel</button><button className="revision-danger" disabled={busy} onClick={onConfirm}>{busy ? 'Deleting…' : 'Delete card'}</button></div></div></Dialog>; }
function Dialog({ title, onClose, children }) { return <div className="revision-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="revision-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><div className="eyebrow">EGIYE · REVISION</div><h2>{title}</h2></div><button className="revision-icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></header>{children}</section></div>; }
function DialogActions({ busy, onClose, label, onSave }) { return <div className="revision-dialog-actions"><button type="button" className="revision-secondary" onClick={onClose}>Cancel</button><button type={onSave ? 'button' : 'submit'} className="revision-primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : label}</button></div>; }

function topicRecallStage(records, reviews, topicId) {
  const items = [...records.filter((record) => record.topicId === topicId), ...reviews.filter((review) => review.topicId === topicId)];
  const latest = items.sort((a, b) => revisionTimestamp(a.completedAt || a.reviewedAt || a.createdAt) - revisionTimestamp(b.completedAt || b.reviewedAt || b.createdAt)).at(-1);
  return latest?.nextStage ?? latest?.stage ?? 0;
}
function intervalFor(record, rating) {
  return nextReviewSchedule(record.stage, record.intervalDays, rating).intervalDays;
}
function revisionTimestamp(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
function labelRating(value) { return recallRatings.find((item) => item.id === String(value || '').toLowerCase())?.label || 'Not rated'; }
function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) { if (!value) return 'No date'; if (typeof value?.toDate === 'function') return value.toDate().toLocaleDateString(undefined, options); if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000).toLocaleDateString(undefined, options); if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, options); const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Saved' : date.toLocaleDateString(undefined, options); }
function sessionId() { return globalThis.crypto?.randomUUID?.() || `review_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`; }
function shuffle(items) { const result = [...items]; for (let index = result.length - 1; index > 0; index -= 1) { const swap = Math.floor(Math.random() * (index + 1)); [result[index], result[swap]] = [result[swap], result[index]]; } return result; }
