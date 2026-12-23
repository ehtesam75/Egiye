import { createClient } from '@supabase/supabase-js';
import { auth } from './firebase.js';

const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseUrl = normalizeSupabaseProjectUrl(configuredSupabaseUrl);
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const supabaseStorageBucket = 'egiye-resources';
export const supabaseStorageConfigured = Boolean(supabaseUrl && publishableKey);

function normalizeSupabaseProjectUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    // Supabase SDK methods append their own API paths. Keep only the project origin
    // so an env value copied with `/rest/v1` cannot produce an invalid Storage URL.
    return url.origin;
  } catch {
    return '';
  }
}

export async function currentFirebaseAccessToken() {
  const user = auth?.currentUser;
  return user ? user.getIdToken() : null;
}

export async function firebaseAccessTokenFor(uid) {
  const user = auth?.currentUser;
  if (!user || user.uid !== uid) throw new Error('Sign in with the Firebase account that owns this resource.');
  return user.getIdToken();
}

export function supabaseResumableUploadEndpoint() {
  if (!supabaseUrl) throw new Error('Supabase Storage is not configured. Add VITE_SUPABASE_URL to the local environment and rebuild.');
  let host;
  try { host = new URL(supabaseUrl).hostname; }
  catch { throw new Error('VITE_SUPABASE_URL must be a valid Supabase project URL.'); }
  const match = host.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if (!match) throw new Error('Supabase resumable uploads require the hosted project URL.');
  return `https://${match[1]}.storage.supabase.co/storage/v1/upload/resumable`;
}

export const supabasePublishableKey = publishableKey;

export const supabase = supabaseStorageConfigured
  ? createClient(supabaseUrl, publishableKey, {
      accessToken: currentFirebaseAccessToken,
    })
  : null;
