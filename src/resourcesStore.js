import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp,
  setDoc, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { acceptedResourceExtensions, fileExtension, isOwnedResourceStoragePath, maxResourceFileBytes, mimeTypeForExtension, resourceStoragePath, validateResourceFile } from './resourceLogic.js';
import { getActiveWorkspaceId } from './workspaceContext.js';
import { workspaceDataCollection } from './workspaceFirestore.js';
import { deleteSupabaseResourceFile, downloadSupabaseResource, uploadSupabaseResource } from './supabaseStorageResources.js';
import { supabaseStorageConfigured } from './supabaseClient.js';

export { acceptedResourceExtensions, maxResourceFileBytes, validateResourceFile };
export const resourceStorageUnavailableMessage = 'Supabase Storage is not configured. Add the Supabase project URL and publishable key, then rebuild Egiye. Existing resource metadata, links, folders, and notes remain available.';
export const legacyResourceUnavailableMessage = 'This file record still points to Firebase Storage. Its metadata is preserved, but its file contents have not been migrated to Supabase Storage.';

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage your resources.');
  return workspaceDataCollection(db, uid, name);
}
function resourcesCollection(uid) { return userCollection(uid, 'resources'); }
function foldersCollection(uid) { return userCollection(uid, 'folders'); }
function notesCollection(uid) { return userCollection(uid, 'notes'); }
function resourceRef(uid, id) { return doc(resourcesCollection(uid), id); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function resourceStorageAvailable() { return Boolean(db && supabaseStorageConfigured); }
export function isSupabaseFileResource(item) { return item?.type === 'file' && item?.storageProvider === 'supabase' && Boolean(item.storagePath); }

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
  if (!resourceStorageAvailable()) throw new Error(resourceStorageUnavailableMessage);
  validateResourceFile(file);
  const name = String(values.name || file.name).trim().slice(0, 180);
  if (!name) throw new Error('Resource name is required.');

  const workspaceId = getActiveWorkspaceId(uid);
  const resourceDocument = doc(resourcesCollection(uid));
  const storagePath = resourceStoragePath(uid, resourceDocument.id, workspaceId);
  const contentType = mimeTypeForExtension(fileExtension(file.name));
  const metadata = {
    type: 'file', name, url: '', description: String(values.description || '').trim().slice(0, 1600),
    tags: cleanTags(values.tags), subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || '').slice(0, 120),
    chapterId: String(values.chapterId || ''), chapterName: String(values.chapterName || '').slice(0, 120),
    topicId: String(values.topicId || ''), topicName: String(values.topicName || '').slice(0, 120),
    folderId: String(values.folderId || ''), bookmarked: Boolean(values.bookmarked),
    originalFileName: file.name.slice(0, 180), extension: fileExtension(file.name), mimeType: contentType,
    fileSize: file.size, storagePath, storageProvider: 'supabase', storageStatus: 'uploading',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };

  // Save the path before uploading so a completed object always has a Firestore recovery record.
  await setDoc(resourceDocument, metadata);
  try {
    await uploadSupabaseResource(uid, storagePath, file, onProgress);
  } catch (uploadError) {
    await rollbackPendingUpload(uid, storagePath, resourceDocument, uploadError);
  }

  try {
    await updateDoc(resourceDocument, { storageStatus: 'ready', uploadedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  } catch (metadataError) {
    await rollbackPendingUpload(uid, storagePath, resourceDocument, new Error(`The file uploaded, but Firestore could not finalize its metadata: ${metadataError?.message || 'unknown Firestore error'}`));
  }
  return resourceDocument.id;
}

export async function deleteResource(uid, item) {
  if (item.storagePath) {
    if (!isSupabaseFileResource(item)) throw new Error(legacyResourceUnavailableMessage);
    if (!isOwnedResourceStoragePath(uid, item.storagePath)) throw new Error('This file path does not belong to the signed-in user.');
    const reference = resourceRef(uid, item.id);
    const previousStatus = item.storageStatus || 'ready';
    await updateDoc(reference, { storageStatus: 'deleting', updatedAt: serverTimestamp() });
    try {
      await deleteSupabaseResourceFile(uid, item.storagePath);
    } catch (storageError) {
      try { await updateDoc(reference, { storageStatus: previousStatus, updatedAt: serverTimestamp() }); }
      catch { /* Keep the deleting marker if Firestore cannot be restored; retrying deletion is safe. */ }
      throw storageError;
    }
    try {
      await deleteDoc(reference);
    } catch (metadataError) {
      throw new Error(`The private file was removed, but Firestore could not remove its metadata (${metadataError?.message || 'unknown Firestore error'}). Retry deleting this resource to finish cleanup.`);
    }
    return;
  }
  await deleteDoc(resourceRef(uid, item.id));
}

export async function getResourceBytes(uid, item) {
  if (!resourceStorageAvailable()) throw new Error(resourceStorageUnavailableMessage);
  if (!isSupabaseFileResource(item)) throw new Error(legacyResourceUnavailableMessage);
  if (!isOwnedResourceStoragePath(uid, item.storagePath)) throw new Error('This file path does not belong to the signed-in user.');
  if (item.storageStatus && item.storageStatus !== 'ready') throw new Error('This file upload or deletion is not complete. Retry deleting this resource or check its status.');
  return downloadSupabaseResource(uid, item.storagePath);
}

async function rollbackPendingUpload(uid, storagePath, resourceDocument, originalError) {
  let cleanupError = null;
  try { await deleteSupabaseResourceFile(uid, storagePath); }
  catch (error) { cleanupError = error; }

  if (cleanupError) {
    try { await updateDoc(resourceDocument, { storageStatus: 'cleanup_pending', updatedAt: serverTimestamp() }); }
    catch { /* The existing uploading record still contains the object path for recovery. */ }
    throw new Error(`${originalError?.message || 'The upload failed.'} Storage cleanup could not be confirmed, so the Firestore record was retained for safe retry. Delete this pending resource after Storage access is restored.`);
  }

  try { await deleteDoc(resourceDocument); }
  catch (metadataCleanupError) {
    try { await updateDoc(resourceDocument, { storageStatus: 'cleanup_pending', updatedAt: serverTimestamp() }); }
    catch { /* The record remains as a recovery pointer even if its status cannot be updated. */ }
    throw new Error(`${originalError?.message || 'The upload failed.'} The file object was removed, but Firestore could not remove its placeholder (${metadataCleanupError?.message || 'unknown Firestore error'}). Retry deleting the pending resource.`);
  }

  throw originalError;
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
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
