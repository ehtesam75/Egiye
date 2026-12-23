import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSupabaseProjectUrl } from '../src/supabaseConfig.js';

test('normalizes hosted Supabase project URLs to their HTTPS origin', () => {
  assert.equal(normalizeSupabaseProjectUrl('https://sample-project.supabase.co/rest/v1?x=1'), 'https://sample-project.supabase.co');
  assert.equal(normalizeSupabaseProjectUrl('https://sample-project.supabase.co'), 'https://sample-project.supabase.co');
});

test('rejects URLs that could send Firebase access tokens outside Supabase', () => {
  for (const value of [
    'http://sample-project.supabase.co',
    'https://attacker.example',
    'https://sample-project.supabase.co.attacker.example',
    'https://user:password@sample-project.supabase.co',
    'not a URL',
    '',
  ]) {
    assert.equal(normalizeSupabaseProjectUrl(value), '', value);
  }
});
