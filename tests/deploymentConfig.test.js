import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/deploy-hosting.yml', import.meta.url), 'utf8');

test('Hosting deployment passes required Supabase settings into the production build', () => {
  assert.match(workflow, /VITE_SUPABASE_URL:\s*\$\{\{\s*secrets\.VITE_SUPABASE_URL\s*\}\}/);
  assert.match(workflow, /VITE_SUPABASE_ANON_KEY:\s*\$\{\{\s*secrets\.VITE_SUPABASE_ANON_KEY\s*\}\}/);
  assert.match(workflow, /for key in [^\n]*VITE_SUPABASE_URL[^\n]*VITE_SUPABASE_ANON_KEY/);
  assert.match(workflow, /npm run build/);
});
