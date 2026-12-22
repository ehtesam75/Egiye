import { Upload } from 'tus-js-client';
import {
  firebaseAccessTokenFor, supabase, supabasePublishableKey,
  supabaseResumableUploadEndpoint, supabaseStorageBucket, supabaseStorageConfigured,
} from './supabaseClient.js';
import { fileExtension, isOwnedResourceStoragePath, maxResourceFileBytes, mimeTypeForExtension, validateResourceFile } from './resourceLogic.js';

function requireSupabase(uid, storagePath) {
  if (!supabaseStorageConfigured || !supabase) throw new Error('Supabase Storage is not configured. Add the project URL and publishable key to the environment, then rebuild.');
  if (!isOwnedResourceStoragePath(uid, storagePath)) throw new Error('This storage path does not belong to the signed-in user.');
  return supabase;
}

export async function uploadSupabaseResource(uid, storagePath, file, onProgress = () => {}) {
  validateResourceFile(file);
  requireSupabase(uid, storagePath);
  const token = await firebaseAccessTokenFor(uid);
  const contentType = mimeTypeForExtension(fileExtension(file.name));
  const endpoint = supabaseResumableUploadEndpoint();

  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      headers: {
        apikey: supabasePublishableKey,
        authorization: `Bearer ${token}`,
      },
      metadata: {
        bucketName: supabaseStorageBucket,
        objectName: storagePath,
        contentType,
        cacheControl: '0',
      },
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => `egiye:${uid}:${storagePath}:${file.name}:${file.size}:${file.lastModified}`,
      onProgress: (uploaded, total) => {
        try { onProgress(total ? Math.round(uploaded / total * 100) : 0); }
        catch { /* UI progress listeners must not interrupt the upload. */ }
      },
      onError: (error) => reject(storageError(error, 'upload')),
      onSuccess: () => resolve(),
    });

    upload.findPreviousUploads().then((previousUploads) => {
      if (previousUploads.length) upload.resumeFromPreviousUpload(previousUploads[0]);
      upload.start();
    }).catch((error) => reject(storageError(error, 'upload')));
  });
}

export async function downloadSupabaseResource(uid, storagePath) {
  const client = requireSupabase(uid, storagePath);
  const { data, error } = await client.storage.from(supabaseStorageBucket).download(storagePath);
  if (error) throw storageError(error, 'download');
  if (!data) throw new Error('Supabase Storage returned an empty file response.');
  if (data.size > maxResourceFileBytes) throw new Error('This stored file exceeds Egiye’s 25 MB download limit.');
  return new Uint8Array(await data.arrayBuffer());
}

export async function deleteSupabaseResourceFile(uid, storagePath) {
  const client = requireSupabase(uid, storagePath);
  const { error } = await client.storage.from(supabaseStorageBucket).remove([storagePath]);
  if (error && !isMissingObjectError(error)) throw storageError(error, 'delete');
}

function isMissingObjectError(error) {
  const status = String(error?.statusCode || error?.status || '');
  const message = String(error?.message || '').toLowerCase();
  return status === '404' || /not found|object does not exist|no such object/.test(message);
}

function storageError(error, action) {
  const status = String(error?.statusCode || error?.status || error?.originalResponse?.getStatus?.() || '');
  const message = String(error?.message || '');
  if (status === '401' || status === '403' || /row.level security|unauthori[sz]ed|jwt/i.test(message)) {
    return new Error(`Supabase Storage denied this ${action}. Confirm Firebase Third-Party Auth for egiye-7f736 and the private-bucket RLS policies.`);
  }
  if (/already exists/i.test(message)) return new Error('This resource’s storage path already exists. No existing file was overwritten.');
  const pastAction = { upload: 'uploaded', download: 'downloaded', delete: 'deleted' }[action] || 'accessed';
  return new Error(message || `The private file could not be ${pastAction}. Check the connection and Supabase Storage configuration.`);
}
