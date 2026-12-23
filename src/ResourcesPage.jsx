import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowRight, Bookmark, BookOpen, Check, ChevronRight, Clock3,
  Code2, ExternalLink, File, FileImage, FileText, Folder, FolderPlus, HardDrive,
  Heading1, Heading2, Image, Italic, Link2, List, ListChecks, ListOrdered,
  LoaderCircle, Pencil, Pin, Plus, Search, Sparkles, Star, Table2, Trash2, X,
} from 'lucide-react';
import {
  acceptedResourceExtensions, deleteFolder, deleteNote, deleteResource, getResourceBytes,
  isSupabaseFileResource, legacyResourceUnavailableMessage, resourceStorageAvailable, resourceStorageUnavailableMessage, saveFolder, saveNote,
  saveResourceDetails, subscribeFolders, subscribeNotes, subscribeResources,
  toggleNoteFlag, toggleResourceBookmark, uploadResource,
} from './resourcesStore.js';
import { getActiveWorkspaceId } from './workspaceContext.js';
import './resources.css';

const emptyResource = (type = 'link', folderId = '') => ({ type, name: '', url: '', description: '', tags: '', folderId, bookmarked: false, subjectId: '', subjectName: '', chapterId: '', chapterName: '', topicId: '', topicName: '' });
const emptyNote = () => ({ title: '', description: '', content: '', tags: '', folderId: '', bookmarked: false, pinned: false, subjectId: '', subjectName: '', chapterId: '', chapterName: '', topicId: '', topicName: '' });
const canAccessResourceFile = (item) => isSupabaseFileResource(item) && resourceStorageAvailable() && (!item.storageStatus || item.storageStatus === 'ready');

export default function ResourcesPage({ user, subjectId = '', chapterId = '', topicId = '', action = '', folderId = '' }) {
  const params = new URLSearchParams(window.location.search);
  const requestedView = ['all', 'resources', 'notes'].includes(params.get('view')) ? params.get('view') : '';
  const requestedFolderId = params.get('folder') || folderId || '';
  const [resources, setResources] = useState([]);
  const [folders, setFolders] = useState([]);
  const [notes, setNotes] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectDetails, setSubjectDetails] = useState({});
  const [subjectDetailsReady, setSubjectDetailsReady] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [tab, setTab] = useState(() => action === 'create-note' ? 'notes' : requestedView || (requestedFolderId ? 'resources' : 'all'));
  const [selectedFolder, setSelectedFolder] = useState(folderId || 'all');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [noteFilter, setNoteFilter] = useState('all');
  const [fileType, setFileType] = useState('all');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInput = useRef(null);
  const handledAction = useRef('');

  useEffect(() => {
    setTab(action === 'create-note' ? 'notes' : requestedView || (requestedFolderId ? 'resources' : 'all'));
  }, [action, requestedFolderId, requestedView]);

  useEffect(() => {
    setSelectedFolder(requestedFolderId || 'all');
  }, [requestedFolderId]);

  useEffect(() => {
    let active = true;
    let stops = [];
    const loadedSources = new Set();
    const loadedOne = (source) => {
      if (!active) return;
      loadedSources.add(source);
      if (loadedSources.size === 4) setReady(true);
    };
    const onError = (loadError) => {
      if (!active) return;
      setError(loadError?.code === 'permission-denied' ? 'Publish the resource, folder and note Firestore rules before using this workspace.' : loadError?.message || 'Some resource data could not be loaded.');
      setReady(true);
    };
    Promise.all([import('./resourcesStore.js'), import('./subjectStore.js')]).then(([store, subjectStore]) => {
      if (!active) return;
      stops = [
        store.subscribeResources(user.uid, (items) => { if (active) setResources(items); loadedOne('resources'); }, onError),
        store.subscribeFolders(user.uid, (items) => { if (active) setFolders(items); loadedOne('folders'); }, onError),
        store.subscribeNotes(user.uid, (items) => { if (active) setNotes(items); loadedOne('notes'); }, onError),
        subjectStore.subscribeSubjects(user.uid, (items) => { if (active) setSubjects(items); loadedOne('subjects'); }, onError),
      ];
    }).catch(onError);
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);

  useEffect(() => {
    let active = true;
    if (!subjects.length) { setSubjectDetails({}); setSubjectDetailsReady(true); return undefined; }
    setSubjectDetailsReady(false);
    import('./subjectStore.js').then(({ getSubjectDetails }) => Promise.all(subjects.map((subject) => getSubjectDetails(user.uid, subject.id))))
      .then((items) => { if (active) { setSubjectDetails(Object.fromEntries(items.filter(Boolean).map((item) => [item.id, item]))); setSubjectDetailsReady(true); } })
      .catch(() => { if (active) { setSubjectDetails({}); setSubjectDetailsReady(true); } });
    return () => { active = false; };
  }, [subjects, user.uid]);

  useEffect(() => {
    if (action !== 'create-note') {
      handledAction.current = '';
      return;
    }
    if (!ready || !subjectDetailsReady) return;
    const actionKey = JSON.stringify([subjectId, chapterId, topicId]);
    if (handledAction.current === actionKey) return;
    handledAction.current = actionKey;
    const subject = subjects.find((item) => item.id === subjectId);
    const detail = subjectDetails[subjectId];
    const chapter = detail?.chapters?.find((item) => item.id === chapterId);
    const topic = chapter?.topics?.find((item) => item.id === topicId);
    setTab('notes');
    setModal({ type: 'note', value: { ...emptyNote(), subjectId, subjectName: subject?.name || '', chapterId, chapterName: chapter?.name || '', topicId, topicName: topic?.name || '' } });
  }, [action, chapterId, ready, subjectDetails, subjectDetailsReady, subjectId, subjects, topicId]);

  const topicOptions = useMemo(() => Object.values(subjectDetails).flatMap((subject) => (subject.chapters || []).flatMap((chapter) => (chapter.topics || []).map((topic) => ({ ...topic, subjectId: subject.id, subjectName: subject.name, chapterId: chapter.id, chapterName: chapter.name })))), [subjectDetails]);
  const folderNames = useMemo(() => Object.fromEntries(folders.map((item) => [item.id, item.name])), [folders]);
  const folderTrail = useMemo(() => getFolderTrail(folders, selectedFolder), [folders, selectedFolder]);
  const needle = search.trim().toLocaleLowerCase();
  const matchedResources = useMemo(() => resources.filter((item) => {
    const haystack = `${item.name} ${item.originalFileName || ''} ${item.description || ''} ${item.subjectName || ''} ${item.chapterName || ''} ${item.topicName || ''} ${tagList(item.tags).join(' ')} ${item.extension || ''} ${item.mimeType || ''}`.toLocaleLowerCase();
    return !needle || haystack.includes(needle);
  }), [needle, resources]);
  const matchedNotes = useMemo(() => notes.filter((item) => {
    const haystack = `${item.title} ${item.description || ''} ${item.content || ''} ${item.subjectName || ''} ${item.chapterName || ''} ${item.topicName || ''} ${tagList(item.tags).join(' ')}`.toLocaleLowerCase();
    return !needle || haystack.includes(needle);
  }), [needle, notes]);
  const hasContextFilter = Boolean(subjectId || chapterId || topicId);
  const matchesContext = (item) => (!subjectId || item.subjectId === subjectId) && (!chapterId || item.chapterId === chapterId) && (!topicId || item.topicId === topicId);
  const contextResources = hasContextFilter ? matchedResources.filter(matchesContext) : matchedResources;
  const contextNotes = hasContextFilter ? matchedNotes.filter(matchesContext) : matchedNotes;
  const now = Date.now();
  const filteredResources = contextResources.filter((item) => {
    if (selectedFolder === 'root' && item.folderId) return false;
    if (selectedFolder !== 'all' && selectedFolder !== 'root' && item.folderId !== selectedFolder) return false;
    if (resourceFilter === 'bookmarks' && !item.bookmarked) return false;
    if (resourceFilter === 'recent' && now - timestampMillis(item.uploadedAt) > 30 * 86400000) return false;
    const extension = item.extension || extensionOf(item.name);
    if (fileType === 'image' && (item.type === 'link' || !['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension))) return false;
    if (fileType !== 'all' && fileType !== 'image' && (item.type === 'link' ? 'link' : extension) !== fileType) return false;
    return true;
  });
  const filteredNotes = contextNotes.filter((item) => {
    if (noteFilter === 'bookmarks' && !item.bookmarked) return false;
    if (noteFilter === 'pinned' && !item.pinned) return false;
    if (noteFilter === 'recent' && now - timestampMillis(item.updatedAt) > 30 * 86400000) return false;
    if (selectedFolder === 'root' && item.folderId) return false;
    if (selectedFolder !== 'all' && selectedFolder !== 'root' && item.folderId !== selectedFolder) return false;
    return true;
  });
  const storedFileCount = resources.filter((item) => item.type === 'file').length;
  const legacyFileCount = resources.filter((item) => item.type === 'file' && !isSupabaseFileResource(item)).length;
  const contextSubject = subjects.find((item) => item.id === subjectId);
  const contextSubjectDetail = subjectDetails[subjectId];
  const contextChapter = contextSubjectDetail?.chapters?.find((item) => item.id === chapterId);
  const contextTopic = contextSubjectDetail?.chapters?.flatMap((item) => item.topics || []).find((item) => item.id === topicId);

  const run = async (operation, successMessage) => {
    setBusy(true); setError(''); setFeedback('');
    try {
      const result = await operation();
      if (successMessage) setFeedback(typeof successMessage === 'function' ? successMessage(result) : successMessage);
      setModal(null);
      return result;
    } catch (actionError) {
      setError(actionError?.message || 'That change could not be saved.');
      return null;
    } finally { setBusy(false); }
  };
  const uploadSelected = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setUploadProgress(0);
    setModal({ type: 'resource', file, value: { ...emptyResource('file', selectedFolder === 'all' || selectedFolder === 'root' ? '' : selectedFolder), name: file.name, subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } });
  };
  const saveResource = (values, file) => {
    if (file) return run(() => uploadResource(user.uid, file, values, setUploadProgress), (id) => `Resource uploaded to your private library.`);
    return run(() => saveResourceDetails(user.uid, modal.value.id, values), modal.value.id ? 'Resource details updated.' : 'Link added to your library.');
  };
  const saveFolderAction = (values) => run(() => saveFolder(user.uid, modal.value.id, values), modal.value.id ? 'Folder updated.' : 'Folder created.');
  const saveNoteAction = async (id, values) => saveNote(user.uid, id, values);
  const download = async (item) => {
    try {
      const bytes = await getResourceBytes(user.uid, item);
      const blob = new Blob([bytes], { type: item.mimeType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = item.originalFileName || item.name; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (downloadError) { setError(downloadError?.message || 'The private file could not be downloaded.'); }
  };
  const deleteResourceAction = (item) => {
    if (!window.confirm(`Delete “${item.name}” and its uploaded file? This cannot be undone.`)) return;
    run(() => deleteResource(user.uid, item), 'Resource and private file deleted.');
  };
  const deleteFolderAction = (folder) => {
    if (!window.confirm(`Delete the empty folder “${folder.name}”?`)) return;
    run(async () => {
      await deleteFolder(user.uid, folder.id);
      if (selectedFolder === folder.id) setSelectedFolder(folder.parentId || 'all');
    }, 'Folder deleted.');
  };
  const exportMetadata = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      folders: folders.map(({ id, name, parentId, createdAt, updatedAt }) => ({ id, name, parentId, createdAt: exportTimestamp(createdAt), updatedAt: exportTimestamp(updatedAt) })),
      resources: resources.map(({ id, type, name, url, description, tags, subjectId, subjectName, chapterId, chapterName, topicId, topicName, folderId, bookmarked, extension, mimeType, fileSize, uploadedAt }) => ({ id, type, name, url: type === 'link' ? url : '', description, tags, subjectId, subjectName, chapterId, chapterName, topicId, topicName, folderId, bookmarked, extension, mimeType, fileSize, uploadedAt: exportTimestamp(uploadedAt), fileStoredSeparately: type === 'file' })),
      notes: notes.map(({ id, ...note }) => ({ id, ...note, createdAt: exportTimestamp(note.createdAt), updatedAt: exportTimestamp(note.updatedAt) })),
    };
    downloadTextFile('egiye-resource-backup.json', JSON.stringify(backup, null, 2), 'application/json');
    setFeedback('Resource metadata and note backup exported. Stored file contents are not included.');
  };

  return <div className="resources-page">
    <header className="resources-heading"><div><div className="eyebrow">YOUR LEARNING MATERIALS</div><h1>Resources &amp; Notes</h1><p>Keep links, saved file details, and study notes close to the subjects and topics they support.</p></div><div className="resources-heading-actions"><button className="resource-secondary" onClick={exportMetadata}><ArrowDownToLine size={15} /> Export backup</button><button className="resource-secondary" onClick={() => setModal({ type: 'folder', value: { name: '', parentId: selectedFolder !== 'all' && selectedFolder !== 'root' ? selectedFolder : '' } })}><FolderPlus size={15} /> New folder</button><button className="resource-secondary" onClick={() => setModal({ type: 'resource', value: { ...emptyResource('link', selectedFolder !== 'all' && selectedFolder !== 'root' ? selectedFolder : ''), subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } })}><Link2 size={15} /> Add link</button><button className="resource-primary" onClick={() => fileInput.current?.click()} disabled={!resourceStorageAvailable()} title={resourceStorageAvailable() ? 'Upload file' : resourceStorageUnavailableMessage}><Plus size={15} /> Upload file</button><input ref={fileInput} className="resource-file-input" type="file" accept={acceptedResourceExtensions.map((item) => `.${item}`).join(',')} onChange={uploadSelected} disabled={!resourceStorageAvailable()} /></div></header>
    {feedback && <div className="resource-feedback" role="status"><Check size={15} />{feedback}<button aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={14} /></button></div>}
    {error && <div className="resource-error" role="alert"><FileText size={16} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button></div>}
    {(!resourceStorageAvailable() || legacyFileCount > 0) && <div className="resource-storage-notice"><HardDrive size={15} /><span>{!resourceStorageAvailable() ? resourceStorageUnavailableMessage : `${legacyFileCount} existing file record${legacyFileCount === 1 ? '' : 's'} still reference Firebase Storage. Their Firestore metadata is preserved; old file contents have not been migrated.`} Links, notes, folders, and file details remain available.</span></div>}
    {hasContextFilter && <div className="resource-context-banner"><div><strong>Materials linked to this study context</strong><span>{[contextSubjectDetail?.name || contextSubject?.name, contextChapter?.name, contextTopic?.name].filter(Boolean).join(' · ') || 'Selected subject or topic'}</span></div><a href="/resources">Show all materials</a><button className="resource-small-primary" onClick={() => { setTab('notes'); setModal({ type: 'note', value: { ...emptyNote(), subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } }); }}><FileText size={14} /> Create note</button></div>}
    <section className="resource-overview" aria-label="Resources overview"><div><span><File size={16} /></span><small>Resources</small><strong>{resources.length}</strong></div><div><span><FileText size={16} /></span><small>Notes</small><strong>{notes.length}</strong></div><div><span><Bookmark size={16} /></span><small>Bookmarked items</small><strong>{resources.filter((item) => item.bookmarked).length + notes.filter((item) => item.bookmarked).length}</strong></div><div><span><HardDrive size={16} /></span><small>Saved file records</small><strong>{storedFileCount}</strong></div></section>
    <div className="resource-toolbar"><label className="resource-search"><Search size={16} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search resources, notes, subjects, topics and tags" aria-label="Search resources and notes" />{search && <button aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</label><div className="resource-tabs" role="tablist" aria-label="Resource views">{[['all', 'All items'], ['resources', 'Resource library'], ['notes', 'Notes']].map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</div></div>
    {!ready ? <div className="resource-loading"><LoaderCircle size={19} className="resource-spin" /> Loading your resources and notes…</div> : tab === 'all' ? <AllItemsView resources={contextResources} notes={contextNotes} folders={folderNames} searching={Boolean(needle || hasContextFilter)} onResource={(item) => item.type === 'link' ? window.open(item.url, '_blank', 'noopener,noreferrer') : setPreview(item)} onDownload={download} onToggleResource={(item) => run(() => toggleResourceBookmark(user.uid, item))} onNote={(item) => setModal({ type: 'note', value: item })} onToggleNote={(item, key) => run(() => toggleNoteFlag(user.uid, item, key))} /> : tab === 'resources' ? <div className="resource-library-layout"><aside className="resource-folder-sidebar"><div className="resource-folder-side-head"><strong>Folders</strong><button aria-label="Create folder" title="Create folder" onClick={() => setModal({ type: 'folder', value: { name: '', parentId: selectedFolder !== 'all' && selectedFolder !== 'root' ? selectedFolder : '' } })}><Plus size={15} /></button></div><FolderNavigation folders={folders} resources={resources} notes={notes} selected={selectedFolder} onSelect={setSelectedFolder} onEdit={(folder) => setModal({ type: 'folder', value: folder })} onDelete={deleteFolderAction} /></aside><section className="resource-library-main"><div className="resource-section-head"><div><div className="resource-breadcrumbs"><button onClick={() => setSelectedFolder('all')}>All resources</button>{selectedFolder === 'root' && <><ChevronRight size={12} /><span>Unfiled</span></>}{folderTrail.map((folder) => <span key={folder.id}><ChevronRight size={12} /><button onClick={() => setSelectedFolder(folder.id)}>{folder.name}</button></span>)}</div><h2>{selectedFolder === 'all' ? 'Resource library' : selectedFolder === 'root' ? 'Unfiled resources' : folderTrail.at(-1)?.name || 'Folder'}</h2><p>{filteredResources.length} resource{filteredResources.length === 1 ? '' : 's'} · {filteredNotes.length} note{filteredNotes.length === 1 ? '' : 's'} in this location</p></div><button className="resource-small-primary" onClick={() => setModal({ type: 'note', value: { ...emptyNote(), folderId: selectedFolder !== 'all' && selectedFolder !== 'root' ? selectedFolder : '', subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } })}><FileText size={14} /> New note</button></div><div className="resource-filter-row"><div className="resource-filter-pills">{[['all', 'All files'], ['bookmarks', 'Bookmarked'], ['recent', 'Recently added']].map(([id, label]) => <button key={id} className={resourceFilter === id ? 'active' : ''} onClick={() => setResourceFilter(id)}>{label}</button>)}</div><label>File type<select value={fileType} onChange={(event) => setFileType(event.target.value)}><option value="all">All types</option><option value="link">External links</option>{['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'image'].map((item) => <option key={item} value={item}>{item === 'image' ? 'Images' : item.toUpperCase()}</option>)}</select></label></div><div className="resource-content-grid">{filteredResources.map((item) => <ResourceCard key={item.id} item={item} folderName={folderNames[item.folderId]} onOpen={() => item.type === 'link' ? window.open(item.url, '_blank', 'noopener,noreferrer') : setPreview(item)} onDownload={() => download(item)} onEdit={() => setModal({ type: 'resource', value: item })} onDelete={() => deleteResourceAction(item)} onBookmark={() => run(() => toggleResourceBookmark(user.uid, item), item.bookmarked ? 'Bookmark removed.' : 'Resource bookmarked.')} />)}{filteredNotes.map((item) => <NoteCard key={`note-${item.id}`} note={item} folderName={folderNames[item.folderId]} onOpen={() => setModal({ type: 'note', value: item })} onBookmark={() => run(() => toggleNoteFlag(user.uid, item, 'bookmarked'))} onPin={() => run(() => toggleNoteFlag(user.uid, item, 'pinned'))} />)}</div>{!filteredResources.length && !filteredNotes.length && <ResourcesEmpty searching={Boolean(needle || hasContextFilter)} folder={selectedFolder !== 'all'} onUpload={() => fileInput.current?.click()} onNote={() => setModal({ type: 'note', value: { ...emptyNote(), subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } })} />}</section></div> : <NotesView notes={filteredNotes} folders={folderNames} filter={noteFilter} setFilter={setNoteFilter} onCreate={() => setModal({ type: 'note', value: { ...emptyNote(), subjectId, subjectName: contextSubjectDetail?.name || contextSubject?.name || '', chapterId, chapterName: contextChapter?.name || '', topicId, topicName: contextTopic?.name || '' } })} onEdit={(note) => setModal({ type: 'note', value: note })} onDelete={(note) => { if (window.confirm(`Delete note “${note.title}”?`)) run(() => deleteNote(user.uid, note.id), 'Note deleted.'); }} onBookmark={(note) => run(() => toggleNoteFlag(user.uid, note, 'bookmarked'))} onPin={(note) => run(() => toggleNoteFlag(user.uid, note, 'pinned'))} />}
    {modal?.type === 'resource' && <ResourceEditor initial={modal.value} file={modal.file} folders={folders} subjects={subjects.filter((item) => item.status !== 'archived').map((item) => subjectDetails[item.id] || item)} topicOptions={topicOptions} busy={busy} progress={uploadProgress} onClose={() => setModal(null)} onSave={saveResource} />}
    {modal?.type === 'folder' && <FolderEditor initial={modal.value} folders={folders} busy={busy} onClose={() => setModal(null)} onSave={saveFolderAction} />}
    {modal?.type === 'note' && <NoteEditor key={modal.value.id || `new-${modal.value.subjectId}-${modal.value.topicId}`} uid={user.uid} initial={modal.value} folders={folders} subjects={subjects.filter((item) => item.status !== 'archived').map((item) => subjectDetails[item.id] || item)} topicOptions={topicOptions} busy={busy} onClose={() => setModal(null)} onSave={saveNoteAction} onDelete={modal.value.id ? () => { if (window.confirm(`Delete note “${modal.value.title}”?`)) run(() => deleteNote(user.uid, modal.value.id), 'Note deleted.'); } : undefined} />}
    {preview && <ResourcePreview uid={user.uid} resource={preview} onClose={() => setPreview(null)} onDownload={() => download(preview)} />}
  </div>;
}

function AllItemsView({ resources, notes, folders, searching, onResource, onDownload, onToggleResource, onNote, onToggleNote }) {
  const recentResources = [...resources].sort((a, b) => timestampMillis(b.uploadedAt) - timestampMillis(a.uploadedAt)).slice(0, searching ? 12 : 4);
  const recentNotes = [...notes].sort((a, b) => timestampMillis(b.updatedAt) - timestampMillis(a.updatedAt)).slice(0, searching ? 12 : 4);
  return <div className="resource-all-view"><section className="resource-all-section"><div className="resource-section-head"><div><h2>{searching ? 'Matching resources' : 'Recently added resources'}</h2><p>Uploaded files and external links from your private library.</p></div><a href="/resources?view=resources">Browse library <ArrowRight size={13} /></a></div>{recentResources.length ? <div className="resource-content-grid">{recentResources.map((item) => <ResourceCard key={item.id} item={item} folderName={folders[item.folderId]} onOpen={() => item.type === 'link' ? window.open(item.url, '_blank', 'noopener,noreferrer') : onResource(item)} onDownload={() => onDownload(item)} onEdit={() => {}} onDelete={() => {}} onBookmark={() => onToggleResource(item)} compact />)}</div> : <div className="resource-inline-empty"><File size={17} /> No matching files or links.</div>}</section><section className="resource-all-section"><div className="resource-section-head"><div><h2>{searching ? 'Matching notes' : 'Recently edited notes'}</h2><p>Pinned and bookmarked lecture notes, summaries and checklists.</p></div><a href="/resources?view=notes">Browse notes <ArrowRight size={13} /></a></div>{recentNotes.length ? <div className="resource-note-grid">{recentNotes.map((item) => <NoteCard key={item.id} note={item} folderName={folders[item.folderId]} onOpen={() => onNote(item)} onBookmark={() => onToggleNote(item, 'bookmarked')} onPin={() => onToggleNote(item, 'pinned')} />)}</div> : <div className="resource-inline-empty"><FileText size={17} /> No matching notes.</div>}</section></div>;
}

function FolderNavigation({ folders, resources, notes, selected, onSelect, onEdit, onDelete }) {
  const flat = flattenFolders(folders);
  return <div className="resource-folder-nav"><button className={selected === 'all' ? 'selected' : ''} onClick={() => onSelect('all')}><Folder size={15} />All resources<span>{resources.length + notes.length}</span></button><button className={selected === 'root' ? 'selected' : ''} onClick={() => onSelect('root')}><File size={15} />Unfiled<span>{resources.filter((item) => !item.folderId).length + notes.filter((item) => !item.folderId).length}</span></button>{flat.map(({ folder, depth }) => <div className={`resource-folder-nav-row ${selected === folder.id ? 'selected' : ''}`} key={folder.id} style={{ '--folder-depth': depth }}><button className="resource-folder-select" onClick={() => onSelect(folder.id)}><Folder size={15} /><span>{folder.name}</span><small>{resources.filter((item) => item.folderId === folder.id).length + notes.filter((item) => item.folderId === folder.id).length}</small></button><button className="resource-folder-edit" title={`Rename ${folder.name}`} aria-label={`Edit ${folder.name}`} onClick={() => onEdit(folder)}><Pencil size={12} /></button><button className="resource-folder-edit danger" title={`Delete ${folder.name}`} aria-label={`Delete ${folder.name}`} onClick={() => onDelete(folder)}><Trash2 size={12} /></button></div>)}</div>;
}

function ResourceCard({ item, folderName, onOpen, onDownload, onEdit, onDelete, onBookmark, compact = false }) {
  const Icon = item.type === 'link' ? Link2 : item.extension === 'pdf' ? FileText : item.mimeType?.startsWith('image/') ? FileImage : File;
  const storedFileUnavailable = item.type === 'file' && (!isSupabaseFileResource(item) || !resourceStorageAvailable());
  const fileCanBeDownloaded = canAccessResourceFile(item);
  const fileAccessTitle = !isSupabaseFileResource(item) ? legacyResourceUnavailableMessage : item.storageStatus && item.storageStatus !== 'ready' ? 'This file operation is pending; retry deletion to clean it up.' : resourceStorageAvailable() ? 'Download file' : resourceStorageUnavailableMessage;
  const tags = tagList(item.tags);
  return <article className={`resource-card ${compact ? 'compact' : ''}`}><div className="resource-card-main"><button className="resource-file-mark" onClick={onOpen} aria-label={`Open ${item.name}`}><Icon size={19} /></button><div className="resource-card-copy"><button className="resource-card-title" onClick={onOpen}>{item.name}</button><small>{item.type === 'link' ? 'External link' : `${(item.extension || extensionOf(item.name)).toUpperCase()} · ${formatBytes(item.fileSize)}`}{folderName ? ` · ${folderName}` : ''}</small>{(item.subjectName || item.topicName) && <small>{[item.subjectName, item.chapterName, item.topicName].filter(Boolean).join(' · ')}</small>}{item.storageStatus && item.storageStatus !== 'ready' && <small>File operation: {item.storageStatus.replaceAll('_', ' ')}</small>}</div><button className={`resource-icon-button ${item.bookmarked ? 'active' : ''}`} aria-label={item.bookmarked ? 'Remove bookmark' : 'Bookmark resource'} title={item.bookmarked ? 'Remove bookmark' : 'Bookmark resource'} onClick={onBookmark}><Bookmark size={15} fill={item.bookmarked ? 'currentColor' : 'none'} /></button></div>{item.description && <p className="resource-card-description">{item.description}</p>}{tags.length > 0 && <div className="resource-tag-row">{tags.slice(0, 4).map((tag) => <span key={tag}>{tag}</span>)}</div>}<div className="resource-card-footer"><span><Clock3 size={12} /> Added {formatRelative(item.uploadedAt)}</span><div>{item.type === 'link' ? <button onClick={onOpen}><ExternalLink size={13} /> Open</button> : <button onClick={onDownload} disabled={!fileCanBeDownloaded} title={fileAccessTitle}><ArrowDownToLine size={13} /> Download</button>}{!compact && <><button onClick={onEdit}><Pencil size={13} /> Edit</button><button className="danger" onClick={onDelete} aria-label={`Delete ${item.name}`} disabled={storedFileUnavailable} title={storedFileUnavailable ? legacyResourceUnavailableMessage : `Delete ${item.name}`}><Trash2 size={13} /></button></>}</div></div></article>;
}

function NoteCard({ note, folderName, onOpen, onBookmark, onPin, compact = false }) {
  const tags = tagList(note.tags);
  return <article className={`resource-note-card ${compact ? 'compact' : ''}`}><div className="resource-note-card-head"><span><FileText size={17} /></span><div><button onClick={onOpen}>{note.title || 'Untitled note'}</button><small>Edited {formatRelative(note.updatedAt)}{folderName ? ` · ${folderName}` : ''}</small></div><div className="resource-note-markers">{note.pinned && <Pin size={14} title="Pinned" />}{note.bookmarked && <Bookmark size={14} title="Bookmarked" fill="currentColor" />}</div></div>{note.description && <p>{note.description}</p>}<div className="resource-note-context">{[note.subjectName, note.chapterName, note.topicName].filter(Boolean).join(' · ') || 'No subject or topic selected'}</div>{tags.length > 0 && <div className="resource-tag-row">{tags.slice(0, 4).map((tag) => <span key={tag}>{tag}</span>)}</div>}<div className="resource-note-card-footer"><span>{note.content?.trim() ? `${note.content.trim().split(/\s+/).length} words` : 'Empty note'}</span><div><button className={note.pinned ? 'active' : ''} title={note.pinned ? 'Unpin note' : 'Pin note'} aria-label={note.pinned ? 'Unpin note' : 'Pin note'} onClick={onPin}><Pin size={14} /></button><button className={note.bookmarked ? 'active' : ''} title={note.bookmarked ? 'Remove bookmark' : 'Bookmark note'} aria-label={note.bookmarked ? 'Remove bookmark' : 'Bookmark note'} onClick={onBookmark}><Bookmark size={14} /></button><button onClick={onOpen}><Pencil size={13} /> Open</button></div></div></article>;
}

function NotesView({ notes, folders, filter, setFilter, onCreate, onEdit, onDelete, onBookmark, onPin }) {
  return <section className="resource-notes-view"><div className="resource-section-head"><div><h2>Your notes</h2><p>Autosaved drafts and recently edited notes. Export any note as Markdown.</p></div><button className="resource-primary" onClick={onCreate}><Plus size={15} /> New note</button></div><div className="resource-filter-pills">{[['all', 'All notes'], ['pinned', 'Pinned'], ['bookmarks', 'Bookmarked'], ['recent', 'Recently edited']].map(([id, label]) => <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div>{notes.length ? <div className="resource-note-grid">{notes.map((note) => { const tags = tagList(note.tags); return <article className="resource-note-card" key={note.id}><div className="resource-note-card-head"><span><FileText size={17} /></span><div><button onClick={() => onEdit(note)}>{note.title || 'Untitled note'}</button><small>Edited {formatRelative(note.updatedAt)}{folders[note.folderId] ? ` · ${folders[note.folderId]}` : ''}</small></div><div className="resource-note-markers">{note.pinned && <Pin size={14} title="Pinned" />}{note.bookmarked && <Bookmark size={14} title="Bookmarked" fill="currentColor" />}</div></div>{note.description && <p>{note.description}</p>}<div className="resource-note-context">{[note.subjectName, note.chapterName, note.topicName].filter(Boolean).join(' · ') || 'No subject or topic selected'}</div>{tags.length > 0 && <div className="resource-tag-row">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}<div className="resource-note-card-footer"><span>{note.content?.trim() ? `${note.content.trim().split(/\s+/).length} words` : 'Empty note'}</span><div><button className={note.pinned ? 'active' : ''} title={note.pinned ? 'Unpin note' : 'Pin note'} aria-label={note.pinned ? 'Unpin note' : 'Pin note'} onClick={() => onPin(note)}><Pin size={14} /></button><button className={note.bookmarked ? 'active' : ''} title={note.bookmarked ? 'Remove bookmark' : 'Bookmark note'} aria-label={note.bookmarked ? 'Remove bookmark' : 'Bookmark note'} onClick={() => onBookmark(note)}><Bookmark size={14} /></button><button onClick={() => onEdit(note)}><Pencil size={13} /> Edit</button><button className="danger" onClick={() => onDelete(note)} aria-label={`Delete note ${note.title}`}><Trash2 size={13} /></button></div></div></article>; })}</div> : <div className="resource-empty"><span><FileText size={22} /></span><h3>{filter === 'all' ? 'Start a study note' : 'No notes in this view'}</h3><p>{filter === 'all' ? 'Write a lecture summary, connect it to a topic and add tags to find it again.' : 'Try another filter or add a note that fits this view.'}</p>{filter === 'all' && <button className="resource-primary" onClick={onCreate}><Plus size={14} /> Create a note</button>}</div>}</section>;
}

function ResourcesEmpty({ searching, folder, onUpload, onNote }) {
  return <div className="resource-empty"><span><Folder size={22} /></span><h3>{searching ? 'No resources match your search' : folder ? 'This folder is empty' : 'Add your first study resource'}</h3><p>{searching ? 'Try another file name, topic, subject or tag.' : 'Save an external link or write a note, then connect it to a subject or topic.'}</p><div><button className="resource-primary" onClick={onUpload} disabled={!resourceStorageAvailable()} title={!resourceStorageAvailable() ? resourceStorageUnavailableMessage : 'Upload file'}><Plus size={14} /> Upload file</button><button className="resource-secondary" onClick={onNote}><FileText size={14} /> Create a note</button></div></div>;
}

function ResourceEditor({ initial, file, folders, subjects, topicOptions, busy, progress, onClose, onSave }) {
  const [value, setValue] = useState(() => ({ ...emptyResource(initial.type, initial.folderId), ...initial }));
  const chapters = subjectOptions(subjects, value.subjectId);
  const currentTopics = topicOptions.filter((item) => item.subjectId === value.subjectId && (!value.chapterId || item.chapterId === value.chapterId));
  const update = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  return <ResourceDialog title={initial.id ? 'Edit resource' : file ? 'Upload resource' : 'Add external link'} onClose={busy ? () => {} : onClose}><form className="resource-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...value, type: file ? 'file' : value.type }, file); }}>
    {file && <div className="resource-file-selection"><File size={17} /><span><strong>{file.name}</strong><small>{formatBytes(file.size)} · {extensionOf(file.name).toUpperCase()}</small></span></div>}
    {!file && !initial.id && <label>Resource type<select value={value.type} onChange={(event) => update('type', event.target.value)}><option value="link">External URL</option><option value="file" disabled={!resourceStorageAvailable()}>Uploaded file{resourceStorageAvailable() ? '' : ' (Supabase Storage not configured)'}</option></select></label>}
    {!file && !initial.id && value.type === 'file' && <label>Choose file<input type="file" accept={acceptedResourceExtensions.map((item) => `.${item}`).join(',')} disabled={!resourceStorageAvailable()} onChange={(event) => { const selected = event.target.files?.[0]; if (selected) onSave({ ...value, name: selected.name, type: 'file' }, selected); event.target.value = ''; }} /></label>}
    <label><span className="form-field-heading">Resource name <span className="required-star">*</span></span><input required maxLength="180" value={value.name} onChange={(event) => update('name', event.target.value)} placeholder="Name this resource" /></label>
    {value.type === 'link' && !file && <label><span className="form-field-heading">Web address <span className="required-star">*</span></span><input required type="url" maxLength="2000" value={value.url} onChange={(event) => update('url', event.target.value)} placeholder="https://example.com/resource" /></label>}
    <label>Description<textarea rows="3" maxLength="1600" value={value.description || ''} onChange={(event) => update('description', event.target.value)} placeholder="What does this resource cover?" /></label>
    <label>Tags <small>Comma-separated</small><input value={Array.isArray(value.tags) ? value.tags.join(', ') : value.tags || ''} onChange={(event) => update('tags', event.target.value)} placeholder="lecture, exam review, formulas" /></label>
    <label>Folder<select value={value.folderId || ''} onChange={(event) => update('folderId', event.target.value)}><option value="">Unfiled</option>{flattenFolders(folders).map(({ folder, depth }) => <option key={folder.id} value={folder.id}>{`${'　'.repeat(depth)}${folder.name}`}</option>)}</select></label>
    <ContextFields value={value} update={update} subjects={subjects} chapters={chapters} topics={currentTopics} />
    <label className="resource-check-label"><input type="checkbox" checked={Boolean(value.bookmarked)} onChange={(event) => update('bookmarked', event.target.checked)} /> Bookmark this resource</label>
    {busy && file && <div className="resource-upload-progress"><span>Uploading private file</span><b>{progress}%</b><i><em style={{ width: `${progress}%` }} /></i></div>}
    <DialogActions busy={busy} onClose={onClose} label={file ? 'Upload resource' : initial.id ? 'Save resource' : value.type === 'file' ? 'Continue to upload' : 'Add link'} />
  </form></ResourceDialog>;
}

function FolderEditor({ initial, folders, busy, onClose, onSave }) {
  const [value, setValue] = useState({ name: initial.name || '', parentId: initial.parentId || '' });
  const forbidden = initial.id ? new Set(descendantFolderIds(folders, initial.id).concat(initial.id)) : new Set();
  const options = flattenFolders(folders).filter(({ folder }) => !forbidden.has(folder.id));
  return <ResourceDialog title={initial.id ? 'Edit folder' : 'Create folder'} onClose={onClose}><form className="resource-form" onSubmit={(event) => { event.preventDefault(); onSave(value); }}><label><span className="form-field-heading">Folder name <span className="required-star">*</span></span><input autoFocus required maxLength="100" value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} placeholder="e.g. Lecture notes" /></label><label>Parent folder<select value={value.parentId} onChange={(event) => setValue({ ...value, parentId: event.target.value })}><option value="">Top level</option>{options.map(({ folder, depth }) => <option key={folder.id} value={folder.id}>{`${'　'.repeat(depth)}${folder.name}`}</option>)}</select><small>Choose a parent to create a subfolder or move this folder.</small></label><DialogActions busy={busy} onClose={onClose} label={initial.id ? 'Save folder' : 'Create folder'} /></form></ResourceDialog>;
}

function ContextFields({ value, update, subjects, chapters, topics }) {
  return <div className="resource-context-fields"><label>Subject<select value={value.subjectId || ''} onChange={(event) => { const subject = subjects.find((item) => item.id === event.target.value); update('subjectId', event.target.value); update('subjectName', subject?.name || ''); update('chapterId', ''); update('chapterName', ''); update('topicId', ''); update('topicName', ''); }}><option value="">No subject</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Chapter<select value={value.chapterId || ''} disabled={!value.subjectId} onChange={(event) => { const chapter = chapters.find((item) => item.id === event.target.value); update('chapterId', event.target.value); update('chapterName', chapter?.name || ''); update('topicId', ''); update('topicName', ''); }}><option value="">No chapter</option>{chapters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Topic<select value={value.topicId || ''} disabled={!value.subjectId} onChange={(event) => { const topic = topics.find((item) => item.id === event.target.value); update('topicId', event.target.value); update('topicName', topic?.name || ''); if (topic) { update('chapterId', topic.chapterId); update('chapterName', topic.chapterName); } }}><option value="">No topic</option>{topics.map((item) => <option key={`${item.subjectId}-${item.chapterId}-${item.id}`} value={item.id}>{item.chapterName} · {item.name}</option>)}</select></label></div>;
}

function NoteEditor({ uid, initial, folders, subjects, topicOptions, busy, onClose, onSave, onDelete }) {
  const workspaceId = getActiveWorkspaceId(uid);
  const workspaceDraftPart = workspaceId === 'default' ? '' : `${workspaceId}-`;
  const draftKey = `egiye-note-draft-${uid}-${workspaceDraftPart}${initial.id || `new-${initial.subjectId || 'general'}-${initial.chapterId || ''}-${initial.topicId || ''}`}`;
  const loadedDraft = useMemo(() => { try { return JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { return null; } }, [draftKey]);
  const [value, setValue] = useState(() => ({ ...emptyNote(), ...initial, ...(loadedDraft || {}) }));
  const [noteId, setNoteId] = useState(initial.id || '');
  const [saveState, setSaveState] = useState(loadedDraft ? 'Recovered local draft' : initial.id ? 'Saved' : 'Draft');
  const [showPreview, setShowPreview] = useState(false);
  const bodyRef = useRef(null);
  const valueRef = useRef(value);
  const noteIdRef = useRef(noteId);
  const saveRef = useRef(onSave);
  const queueRef = useRef(Promise.resolve());
  const savedSignatureRef = useRef(JSON.stringify(value));
  valueRef.current = value;
  noteIdRef.current = noteId;
  saveRef.current = onSave;
  const chapters = subjectOptions(subjects, value.subjectId);
  const currentTopics = topicOptions.filter((item) => item.subjectId === value.subjectId && (!value.chapterId || item.chapterId === value.chapterId));
  const set = (key, next) => { setValue((current) => { const valueNext = { ...current, [key]: next }; return valueNext; }); setSaveState('Unsaved changes'); };
  const updateContext = (key, next) => {
    const map = { subjectId: ['subjectName', subjects.find((item) => item.id === next)?.name || ''], chapterId: ['chapterName', chapters.find((item) => item.id === next)?.name || ''], topicId: ['topicName', currentTopics.find((item) => item.id === next)?.name || ''] };
    const selectedTopic = key === 'topicId' ? currentTopics.find((item) => item.id === next) : null;
    setValue((current) => ({ ...current, [key]: next, ...(map[key] ? { [map[key][0]]: map[key][1] } : {}), ...(selectedTopic ? { chapterId: selectedTopic.chapterId, chapterName: selectedTopic.chapterName } : {}), ...(key === 'subjectId' ? { chapterId: '', chapterName: '', topicId: '', topicName: '', subjectName: map[key][1] } : {}), ...(key === 'chapterId' ? { topicId: '', topicName: '', chapterName: map[key][1] } : {}) }));
    setSaveState('Unsaved changes');
  };
  useEffect(() => {
    if (loadedDraft) { savedSignatureRef.current = ''; }
  }, [loadedDraft]);
  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify(value)); } catch { /* Firestore autosave remains active if local storage is unavailable. */ }
  }, [draftKey, value]);
  useEffect(() => {
    const signature = JSON.stringify(value);
    if (signature === savedSignatureRef.current) return undefined;
    const hasDraftData = Boolean(value.title.trim() || value.content.trim() || value.description.trim() || String(value.tags || '').trim() || value.folderId || value.subjectId || value.chapterId || value.topicId || value.bookmarked || value.pinned);
    if (!initial.id && !hasDraftData) return undefined;
    setSaveState('Saving…');
    const timer = window.setTimeout(() => {
      queueRef.current = queueRef.current.catch(() => {}).then(async () => {
        const current = valueRef.current;
        const currentSignature = JSON.stringify(current);
        const id = await saveRef.current(noteIdRef.current, current);
        noteIdRef.current = id;
        setNoteId(id);
        savedSignatureRef.current = currentSignature;
        try { localStorage.removeItem(draftKey); } catch { /* Autosave is complete in Firestore. */ }
        setSaveState('Saved');
      }).catch(() => setSaveState('Saved locally · waiting to sync'));
    }, 850);
    return () => window.clearTimeout(timer);
  }, [draftKey, initial.id, value]);
  const insertMarkdown = (kind) => {
    const input = bodyRef.current;
    if (!input) return;
    const start = input.selectionStart, end = input.selectionEnd;
    const selected = value.content.slice(start, end);
    const lineStart = value.content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    let before = '', after = '', replacement = '';
    if (kind === 'bold') { before = '**'; after = '**'; replacement = selected || 'bold text'; }
    if (kind === 'italic') { before = '*'; after = '*'; replacement = selected || 'italic text'; }
    if (kind === 'h1' || kind === 'h2') { const prefix = kind === 'h1' ? '# ' : '## '; const atLine = start === lineStart; before = atLine ? prefix : `\n${prefix}`; replacement = selected || 'Heading'; }
    if (kind === 'bullet') { before = start === lineStart ? '- ' : '\n- '; replacement = selected || 'List item'; }
    if (kind === 'number') { before = start === lineStart ? '1. ' : '\n1. '; replacement = selected || 'List item'; }
    if (kind === 'check') { before = start === lineStart ? '- [ ] ' : '\n- [ ] '; replacement = selected || 'Checklist item'; }
    if (kind === 'link') { before = '['; after = '](https://example.com)'; replacement = selected || 'link text'; }
    if (kind === 'table') { replacement = '\n| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |\n'; }
    if (kind === 'code') { before = '\n```\n'; after = '\n```\n'; replacement = selected || 'code'; }
    const nextContent = value.content.slice(0, start) + before + replacement + after + value.content.slice(end);
    set('content', nextContent);
    requestAnimationFrame(() => { input.focus(); const cursor = start + before.length; input.setSelectionRange(cursor, cursor + replacement.length); });
  };
  const exportNote = () => downloadTextFile(`${safeFilename(value.title || 'egiye-note')}.md`, noteAsMarkdown(value), 'text/markdown;charset=utf-8');
  const updateTags = (tags) => set('tags', tags);
  return <ResourceDialog title={initial.id ? 'Edit note' : 'New note'} onClose={onClose} wide><div className="resource-note-editor"><div className="resource-note-editor-top"><span className={`resource-save-state ${saveState.startsWith('Saving') ? 'saving' : ''}`}>{saveState.startsWith('Saving') && <LoaderCircle size={12} className="resource-spin" />}{saveState}</span><div><button className={value.pinned ? 'active' : ''} onClick={() => set('pinned', !value.pinned)}><Pin size={14} /> {value.pinned ? 'Pinned' : 'Pin'}</button><button className={value.bookmarked ? 'active' : ''} onClick={() => set('bookmarked', !value.bookmarked)}><Bookmark size={14} /> {value.bookmarked ? 'Bookmarked' : 'Bookmark'}</button><button onClick={exportNote}><ArrowDownToLine size={14} /> Export .md</button>{onDelete && <button className="danger" onClick={onDelete}><Trash2 size={14} /> Delete</button>}</div></div><label className="resource-note-title-field">Note title<input maxLength="180" value={value.title} onChange={(event) => set('title', event.target.value)} placeholder="Untitled note" /></label><label>Description<textarea rows="2" maxLength="1200" value={value.description || ''} onChange={(event) => set('description', event.target.value)} placeholder="A short description to help find this note" /></label><div className="resource-note-editor-row"><label>Tags<input value={Array.isArray(value.tags) ? value.tags.join(', ') : value.tags || ''} onChange={(event) => updateTags(event.target.value)} placeholder="lecture, chapter summary" /></label><label>Folder<select value={value.folderId || ''} onChange={(event) => set('folderId', event.target.value)}><option value="">Unfiled</option>{flattenFolders(folders).map(({ folder, depth }) => <option key={folder.id} value={folder.id}>{`${'　'.repeat(depth)}${folder.name}`}</option>)}</select></label></div><ContextFields value={value} update={updateContext} subjects={subjects} chapters={chapters} topics={currentTopics} /><div className="resource-note-format-tabs"><strong>Note content</strong><div><button className={!showPreview ? 'active' : ''} onClick={() => setShowPreview(false)}>Write</button><button className={showPreview ? 'active' : ''} onClick={() => setShowPreview(true)}>Preview</button></div></div>{!showPreview && <div className="resource-note-toolbar">{[[Heading1, 'h1', 'Heading 1'], [Heading2, 'h2', 'Heading 2'], [Sparkles, 'bold', 'Bold'], [Italic, 'italic', 'Italic'], [List, 'bullet', 'Bulleted list'], [ListOrdered, 'number', 'Numbered list'], [ListChecks, 'check', 'Checklist'], [Link2, 'link', 'Insert link'], [Table2, 'table', 'Insert table'], [Code2, 'code', 'Code block']].map(([Icon, id, label]) => <button key={id} type="button" title={label} aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => insertMarkdown(id)}><Icon size={15} /></button>)}</div>}{showPreview ? <div className="resource-note-markdown-preview" dangerouslySetInnerHTML={{ __html: markdownToHtml(value.content) }} /> : <textarea ref={bodyRef} className="resource-note-body" maxLength={200000} value={value.content} onChange={(event) => set('content', event.target.value)} placeholder="Write lecture notes, summaries, questions or a checklist…" />}</div><div className="resource-note-editor-actions"><small>Drafts save automatically. Markdown formatting is preserved in exported notes.</small><button className="resource-primary" onClick={onClose}><Check size={14} /> Done</button></div></ResourceDialog>;
}

function ResourcePreview({ uid, resource, onClose, onDownload }) {
  const [state, setState] = useState({ loading: true, error: '', url: '', text: '' });
  const extension = resource.extension || extensionOf(resource.name);
  const previewable = extension === 'pdf' || extension === 'txt' || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension);
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (!resourceStorageAvailable()) {
      setState({ loading: false, error: resourceStorageUnavailableMessage, url: '', text: '' });
      return undefined;
    }
    if (!isSupabaseFileResource(resource)) {
      setState({ loading: false, error: legacyResourceUnavailableMessage, url: '', text: '' });
      return undefined;
    }
    if (resource.storageStatus && resource.storageStatus !== 'ready') {
      setState({ loading: false, error: 'This file upload or deletion is not complete. Retry deleting this resource or check its status.', url: '', text: '' });
      return undefined;
    }
    if (!previewable) { setState({ loading: false, error: '', url: '', text: '' }); return undefined; }
    import('./resourcesStore.js').then(({ getResourceBytes }) => getResourceBytes(uid, resource)).then((bytes) => {
      if (!active) return;
      const blob = new Blob([bytes], { type: resource.mimeType || 'application/octet-stream' });
      if (extension === 'txt') setState({ loading: false, error: '', url: '', text: new TextDecoder().decode(bytes) });
      else { objectUrl = URL.createObjectURL(blob); setState({ loading: false, error: '', url: objectUrl, text: '' }); }
    }).catch((error) => { if (active) setState({ loading: false, error: error?.message || 'This file could not be previewed.', url: '', text: '' }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [extension, previewable, resource, uid]);
  return <ResourceDialog title={resource.name} onClose={onClose} wide><div className="resource-preview"><div className="resource-preview-toolbar"><span>{extension.toUpperCase()} · {formatBytes(resource.fileSize)}</span><button className="resource-secondary" onClick={onDownload} disabled={!canAccessResourceFile(resource)}><ArrowDownToLine size={14} /> Download</button></div>{state.loading ? <div className="resource-preview-loading"><LoaderCircle size={18} className="resource-spin" /> Loading private preview…</div> : state.error ? <div className="resource-empty"><File size={20} /><h3>Preview unavailable</h3><p>{state.error}</p></div> : !previewable ? <div className="resource-empty"><File size={20} /><h3>Download to open this document</h3><p>Document files stay private and are available through authenticated download.</p><button className="resource-primary" onClick={onDownload} disabled={!canAccessResourceFile(resource)}><ArrowDownToLine size={14} /> Download file</button></div> : extension === 'txt' ? <pre className="resource-text-preview">{state.text}</pre> : ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension) ? <div className="resource-image-preview"><img src={state.url} alt={resource.name} /></div> : <iframe className="resource-pdf-preview" src={state.url} title={`PDF preview: ${resource.name}`} />}</div></ResourceDialog>;
}

function ResourceDialog({ title, onClose, children, wide = false }) { return <div className="resource-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`resource-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header><div><div className="eyebrow">EGIYE · RESOURCES &amp; NOTES</div><h2>{title}</h2></div><button className="resource-icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></header>{children}</section></div>; }
function DialogActions({ busy, onClose, label }) { return <div className="resource-dialog-actions"><button type="button" className="resource-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="resource-primary" disabled={busy}>{busy ? 'Saving…' : label}</button></div>; }

function subjectOptions(subjects, subjectId) { return subjects.find((item) => item.id === subjectId)?.chapters || []; }
function flattenFolders(folders, parentId = '', depth = 0, result = [], visited = new Set()) { folders.filter((item) => String(item.parentId || '') === String(parentId || '') && !visited.has(item.id)).sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach((folder) => { visited.add(folder.id); result.push({ folder, depth }); flattenFolders(folders, folder.id, depth + 1, result, visited); }); return result; }
function getFolderTrail(folders, id) { const result = []; let current = folders.find((item) => item.id === id); let guard = 0; while (current && guard < 20) { result.unshift(current); current = folders.find((item) => item.id === current.parentId); guard += 1; } return result; }
function descendantFolderIds(folders, id, visited = new Set([id])) { return folders.filter((item) => item.parentId === id && !visited.has(item.id)).flatMap((item) => { visited.add(item.id); return [item.id, ...descendantFolderIds(folders, item.id, visited)]; }); }
function extensionOf(name) { const parts = String(name || '').split('.'); return parts.length > 1 ? parts.pop().toLowerCase() : ''; }
function formatBytes(bytes) { const value = Number(bytes || 0); if (value < 1024) return `${value} B`; if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`; return `${(value / (1024 * 1024)).toFixed(1)} MB`; }
function timestampMillis(value) { if (typeof value?.toMillis === 'function') return value.toMillis(); if (typeof value?.seconds === 'number') return value.seconds * 1000; if (typeof value === 'string') return new Date(value).getTime() || 0; return Number(value || 0); }
function formatRelative(value) { const stamp = timestampMillis(value); if (!stamp) return 'just now'; const days = Math.floor(Math.max(0, Date.now() - stamp) / 86400000); if (!days) return 'today'; if (days === 1) return 'yesterday'; if (days < 30) return `${days} days ago`; return new Date(stamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
function exportTimestamp(value) { const stamp = timestampMillis(value); return stamp ? new Date(stamp).toISOString() : ''; }
function safeFilename(value) { return String(value || 'egiye-note').trim().replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').slice(0, 120) || 'egiye-note'; }
function downloadTextFile(name, content, type) { const url = URL.createObjectURL(new Blob([content], { type })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 5000); }
function tagList(value) { return (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((tag) => String(tag).trim()).filter(Boolean); }
function noteAsMarkdown(note) { const tags = tagList(note.tags); return `# ${note.title || 'Untitled note'}\n\n${note.description ? `${note.description}\n\n` : ''}${note.subjectName ? `Subject: ${note.subjectName}${note.chapterName ? ` · ${note.chapterName}` : ''}${note.topicName ? ` · ${note.topicName}` : ''}\n\n` : ''}${tags.length ? `Tags: ${tags.join(', ')}\n\n` : ''}${note.content || ''}\n`; }
function escapeHtml(value) { return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;'); }
function inlineMarkdown(value) {
  const tokens = [];
  let text = String(value).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
    let safeUrl = '';
    try { const parsed = new URL(href); if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) safeUrl = parsed.href; } catch { safeUrl = ''; }
    if (!safeUrl) return label;
    const marker = `\uE000${tokens.length}\uE001`;
    tokens.push(`<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`);
    return marker;
  });
  text = escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return text.replace(/\uE000(\d+)\uE001/g, (_, index) => tokens[Number(index)] || '');
}
function markdownToHtml(markdown) {
  const lines = String(markdown || '').replaceAll('\r\n', '\n').split('\n');
  const html = [];
  let list = '';
  let inCode = false;
  let codeLines = [];
  const closeList = () => { if (list) { html.push(`</${list}>`); list = ''; } };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim().startsWith('```')) { closeList(); if (inCode) { html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`); codeLines = []; inCode = false; } else inCode = true; continue; }
    if (inCode) { codeLines.push(line); continue; }
    if (!line.trim()) { closeList(); continue; }
    const tableRow = (item) => item.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
    if (line.includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])) {
      closeList(); const headers = tableRow(line); index += 1; const rows = [];
      while (index + 1 < lines.length && lines[index + 1].includes('|') && lines[index + 1].trim()) { rows.push(tableRow(lines[index + 1])); index += 1; }
      html.push(`<div class="resource-markdown-table-wrap"><table><thead><tr>${headers.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((_, cellIndex) => `<td>${inlineMarkdown(row[cellIndex] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) { closeList(); const level = heading[1].length; html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`); continue; }
    if (/^\s*[-*+]\s+/.test(line)) {
      if (!list) { list = 'ul'; html.push('<ul>'); } else if (list !== 'ul') { closeList(); list = 'ul'; html.push('<ul>'); }
      const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/);
      html.push(task ? `<li class="resource-check-item"><span>${task[1].trim() ? '☑' : '☐'}</span>${inlineMarkdown(task[2])}</li>` : `<li>${inlineMarkdown(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue;
    }
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (ordered) { if (!list) { list = 'ol'; html.push('<ol>'); } else if (list !== 'ol') { closeList(); list = 'ol'; html.push('<ol>'); } html.push(`<li>${inlineMarkdown(ordered[1])}</li>`); continue; }
    closeList();
    const quote = line.match(/^>\s?(.*)$/);
    html.push(quote ? `<blockquote>${inlineMarkdown(quote[1])}</blockquote>` : `<p>${inlineMarkdown(line)}</p>`);
  }
  closeList();
  if (inCode) html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  return html.join('');
}
