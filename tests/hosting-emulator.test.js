import assert from 'node:assert/strict';
import { test } from 'node:test';

const baseUrl = process.env.EGIYE_HOSTING_EMULATOR_URL || 'http://127.0.0.1:5000';

test('serves the production entry point and path-routed app shell', async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<title>Egiye - Study Smarter<\/title>/);
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(response.headers.get('cache-control') || '', /no-cache/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(response.headers.get('permissions-policy') || '', /camera=\(\)/);
});

test('serves each entry-point JavaScript and stylesheet asset with production caching', async () => {
  const entry = await fetch(`${baseUrl}/`);
  const html = await entry.text();
  const assetPaths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
    .map((match) => match[1]);

  assert.ok(assetPaths.length > 0, 'the built entry point should reference assets');
  for (const assetPath of assetPaths) {
    const response = await fetch(new URL(assetPath, baseUrl));
    assert.equal(response.status, 200, `${assetPath} should load`);
    assert.match(response.headers.get('cache-control') || '', /immutable/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }
});

test('does not expose local environment files or Firebase configuration and rules', async () => {
  for (const path of ['/.env', '/.env.local', '/firebase.json', '/firestore.rules', '/storage.rules']) {
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, 404, `${path} must not be publicly served`);
  }
});

test('serves the app shell on clean route paths and direct refreshes', async () => {
  for (const path of [
    '/dashboard',
    '/planner',
    '/subjects?subject=biology',
    '/tasks',
    '/study-mode',
    '/analytics',
    '/revision',
    '/examinations',
    '/goals',
    '/habits',
    '/resources',
    '/settings',
    '/login?next=dashboard',
    '/register',
    '/forgot-password',
    '/verify-email',
    '/onboarding',
    '/privacy',
    '/terms',
  ]) {
    const response = await fetch(new URL(path, baseUrl));
    const html = await response.text();

    assert.equal(response.status, 200, `${path} should serve the app shell`);
    assert.match(html, /<title>Egiye - Study Smarter<\/title>/);
    assert.match(html, /<div id="root"><\/div>/);
  }
});
