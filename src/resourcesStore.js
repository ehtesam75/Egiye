import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp,
  setDoc, updateDoc, where,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytesResumable } from 'firebase/storage';
import { db } from './firestoreClient.js';
import { storage } from './storageClient.js';
import { acceptedResourceExtensions, fileExtension, maxResourceFileBytes, mimeTypeForExtension, validateResourceFile } from './resourceLogic.js';

export { acceptedResourceExtensions, maxResourceFileBytes, validateResourceFile };

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage your resources.');
  return collection(db, 'users', uid, name);
}
function resourcesCollection(uid) { return userCollection(uid, 'resources'); }
function foldersCollection(uid) { return userCollection(uid, 'folders'); }
function notesCollection(uid) { return userCollection(uid, 'notes'); }
function resourceRef(uid, id) { return doc(resourcesCollection(uid), id); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function resourceStorageAvailable() { return Boolean(storage); }

export function subscribeResources(uid, onItems, onError) {
  return onSnapshot(resourcesCollection(uid), (snapshot) => onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => timestampMillis(b.uploadedAt) - timestampMillis(a.uploadedAt))), onError);
}
export function subscribeFolders(uid, onItems, onError) {
  return onSnapshot(foldersCollection(uid), (snapshot) => onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))), onError);
}
export function subscribeNotes(uid, onItems, onError) {
  return onSnapshot(notesCollection(uid), (snapshot) => onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => timestampMillis(b.updatedAt) - timestampMillis(a.updatedAt))), onError);
}

export async function saveFolder(uid, id, values) {
  const name = String(values.name || '').trim();
  if (!name) throw new Error('Folder name is required.');
  if (id && values.parentId === id) throw new Error('A folder cannot contain itself.');
  const clean = { name: name.slice(0, 100), parentId: String(values.parentId || ''), updatedAt: serverTimestamp() };
  if (id) await updateDoc(doc(foldersCollection(uid), id), clean);
  else {
    const saved = await addDoc(foldersCollection(uid), { ...clean, createdAt: serverTimestamp() });
    return saved.id;
  }
  return id;
}

export async function deleteFolder(uid, id) {
  const [children, resources, notes] = await Promise.all([
    getDocs(query(foldersCollection(uid), where('parentId', '==', id))),
    getDocs(query(resourcesCollection(uid), where('folderId', '==', id))),
    getDocs(query(notesCollection(uid), where('folderId', '==', id))),
  ]);
  if (!children.empty || !resources.empty || !notes.empty) throw new Error('Move resources, notes and subfolders before deleting this folder.');
  await deleteDoc(doc(foldersCollection(uid), id));
}

export async function saveResourceDetails(uid, id, values) {
  const clean = cleanResourceDetails(values);
  if (values.type === 'link' && !clean.url) throw new Error('Enter a valid web address beginning with http:// or https://.');
  if (!id && values.type !== 'link') throw new Error('Choose a file to upload.');
  const refDoc = id ? resourceRef(uid, id) : doc(resourcesCollection(uid));
  if (id) await updateDoc(refDoc, { ...clean, updatedAt: serverTimestamp() });
  else await setDoc(refDoc, { ...clean, createdAt: serverTimestamp(), uploadedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return refDoc.id;
}

export async function uploadResource(uid, file, values, onProgress = () => {}) {
  if (!storage) throw new Error('Firebase Storage is unavailable. Set VITE_FIREBASE_STORAGE_BUCKET in your local configuration.');
  validateResourceFile(file);
  const refDoc = doc(resourcesCollection(uid));
  const storagePath = `users/${uid}/resources/${refDoc.id}`;
  const fileRef = ref(storage, storagePath);
  const contentType = mimeTypeForExtension(fileExtension(file.name));
  try {
    await new Promise((resolve, reject) => {
      const task = uploadBytesResumable(fileRef, file, { contentType });
      task.on('state_changed', (snapshot) => onProgress(snapshot.totalBytes ? Math.round(snapshot.bytesTransferred / snapshot.totalBytes * 100) : 0), reject, resolve);
    });
    const clean = cleanResourceDetails({ ...values, type: 'file', name: values.name || file.name });
    await setDoc(refDoc, {
      ...clean, originalFileName: file.name.slice(0, 180), extension: fileExtension(file.name),
      mimeType: contentType, fileSize: file.size, storagePath,
      createdAt: serverTimestamp(), uploadedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    return refDoc.id;
  } catch (error) {
    try { await deleteObject(fileRef); } catch { /* The upload may not have created an object. */ }
    throw storageError(error);
  }
}

export async function deleteResource(uid, item) {
  if (item.storagePath) {
    if (!storage) throw new Error('Firebase Storage is unavailable, so this private file cannot be deleted safely.');
    try { await deleteObject(ref(storage, item.storagePath)); }
    catch (error) { if (error?.code !== 'storage/object-not-found') throw storageError(error); }
  }
  await deleteDoc(resourceRef(uid, item.id));
}

export async function getResourceBytes(item) {
  if (!storage) throw new Error('Firebase Storage is unavailable.');
  if (!item?.storagePath) throw new Error('This resource has no stored file.');
  try { return await getBytes(ref(storage, item.storagePath), maxResourceFileBytes); }
  catch (error) { throw storageError(error); }
}

export async function toggleResourceBookmark(uid, item) {
  await updateDoc(resourceRef(uid, item.id), { bookmarked: !item.bookmarked, updatedAt: serverTimestamp() });
}

export async function saveNote(uid, id, values) {
  const title = String(values.title || '').trim() || 'Untitled note';
  const clean = {
    title: title.slice(0, 180), description: String(values.description || '').trim().slice(0, 1200),
    content: String(values.content || '').slice(0, 200_000), tags: cleanTags(values.tags),
    subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || '').slice(0, 120),
    chapterId: String(values.chapterId || ''), chapterName: String(values.chapterName || '').slice(0, 120),
    topicId: String(values.topicId || ''), topicName: String(values.topicName || '').slice(0, 120),
    folderId: String(values.folderId || ''), bookmarked: Boolean(values.bookmarked), pinned: Boolean(values.pinned),
    updatedAt: serverTimestamp(),
  };
  if (id) { await updateDoc(doc(notesCollection(uid), id), clean); return id; }
  const saved = await addDoc(notesCollection(uid), { ...clean, createdAt: serverTimestamp() });
  return saved.id;
}

export async function deleteNote(uid, id) { await deleteDoc(doc(notesCollection(uid), id)); }
export async function toggleNoteFlag(uid, item, key) {
  if (!['bookmarked', 'pinned'].includes(key)) throw new Error('Choose a valid note marker.');
  await updateDoc(doc(notesCollection(uid), item.id), { [key]: !item[key], updatedAt: serverTimestamp() });
}

function cleanResourceDetails(values) {
  const name = String(values.name || '').trim();
  if (!name) throw new Error('Resource name is required.');
  const url = String(values.url || '').trim();
  if (values.type === 'link') {
    let parsed;
    try { parsed = new URL(url); } catch { parsed = null; }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) throw new Error('Enter a valid web address beginning with http:// or https://.');
  }
  return {
    type: values.type === 'link' ? 'link' : 'file', name: name.slice(0, 180), url: values.type === 'link' ? url.slice(0, 2000) : '',
    description: String(values.description || '').trim().slice(0, 1600), tags: cleanTags(values.tags),
    subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || '').slice(0, 120),
    chapterId: String(values.chapterId || ''), chapterName: String(values.chapterName || '').slice(0, 120),
    topicId: String(values.topicId || ''), topicName: String(values.topicName || '').slice(0, 120),
    folderId: String(values.folderId || ''), bookmarked: Boolean(values.bookmarked), updatedAt: serverTimestamp(),
  };
}

function cleanTags(value) {
  const values = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(values.map((item) => String(item).trim().toLowerCase().slice(0, 32)).filter(Boolean))].slice(0, 16);
}
function storageError(error) {
  if (error?.code === 'storage/unauthorized') return new Error('Storage denied this private file action. Confirm that the Storage rules have been published.');
  if (error?.code === 'storage/canceled') return new Error('The file upload was cancelled.');
  if (error?.code === 'storage/quota-exceeded') return new Error('The Firebase Storage quota has been reached.');
  return new Error(error?.message || 'The resource file could not be accessed. Check your connection and Storage rules.');
}
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
