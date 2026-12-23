export function normalizeSupabaseProjectUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (!/^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname)) return '';
    return url.origin;
  } catch {
    return '';
  }
}
