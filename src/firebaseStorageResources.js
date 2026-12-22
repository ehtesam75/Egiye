import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytesResumable } from 'firebase/storage';
import { db } from './firestoreClient.js';
import { storage } from './storageClient.js';
import { fileExtension, maxResourceFileBytes, mimeTypeForExtension, validateResourceFile } from './resourceLogic.js';
import { getActiveWorkspaceId } from './workspaceContext.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

function requireStorage() {
  if (!storage) throw new Error('Firebase Storage is not configured.');
  if (!db) throw new Error('Firebase Firestore is not configured.');
  return storage;
}

export async function uploadPrivateResource(uid, file, values, onProgress = () => {}) {
  const activeStorage = requireStorage();
  validateResourceFile(file);
  const workspaceId = getActiveWorkspaceId(uid);
  const resourceCollection = workspaceDataCollection(db, uid, 'resources');
  const resourceDocument = doc(resourceCollection);
  const storagePath = workspaceId === 'default'
    ? `users/${uid}/resources/${resourceDocument.id}`
    : `users/${uid}/workspaces/${workspaceId}/resources/${resourceDocument.id}`;
  const fileRef = ref(activeStorage, storagePath);
  const contentType = mimeTypeForExtension(fileExtension(file.name));
  try {
    await new Promise((resolve, reject) => {
      const task = uploadBytesResumable(fileRef, file, { contentType });
      task.on('state_changed', (snapshot) => onProgress(snapshot.totalBytes ? Math.round(snapshot.bytesTransferred / snapshot.totalBytes * 100) : 0), reject, resolve);
    });
    const name = String(values.name || file.name).trim().slice(0, 180);
    if (!name) throw new Error('Resource name is required.');
    await setDoc(resourceDocument, {
      type: 'file', name, url: '', description: String(values.description || '').trim().slice(0, 1600),
      tags: cleanTags(values.tags), subjectId: String(values.subjectId || ''), subjectName: String(values.subjectName || '').slice(0, 120),
      chapterId: String(values.chapterId || ''), chapterName: String(values.chapterName || '').slice(0, 120),
      topicId: String(values.topicId || ''), topicName: String(values.topicName || '').slice(0, 120),
      folderId: String(values.folderId || ''), bookmarked: Boolean(values.bookmarked),
      originalFileName: file.name.slice(0, 180), extension: fileExtension(file.name), mimeType: contentType,
      fileSize: file.size, storagePath, createdAt: serverTimestamp(), uploadedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    return resourceDocument.id;
  } catch (error) {
    try { await deleteObject(fileRef); } catch { /* The upload may not have created an object. */ }
    throw storageError(error);
  }
}

export async function deletePrivateResourceFile(storagePath) {
  try { await deleteObject(ref(requireStorage(), storagePath)); }
  catch (error) {
    if (error?.code !== 'storage/object-not-found') throw storageError(error);
  }
}

export async function getPrivateResourceBytes(item) {
  if (!item?.storagePath) throw new Error('This resource has no stored file.');
  try { return await getBytes(ref(requireStorage(), item.storagePath), maxResourceFileBytes); }
  catch (error) { throw storageError(error); }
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
