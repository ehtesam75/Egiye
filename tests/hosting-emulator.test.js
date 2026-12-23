import assert from 'node:assert/strict';
import { test } from 'node:test';

const baseUrl = process.env.EGIYE_HOSTING_EMULATOR_URL || 'http://127.0.0.1:5000';

test('serves the production entry point and hash-routed app shell', async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<title>Egiye — Plan Smarter\. Learn Better\. Move Forward\.<\/title>/);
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

test('uses the same app shell for a hash route refresh', async () => {
  const response = await fetch(`${baseUrl}/#/planner`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<title>Egiye — Plan Smarter\. Learn Better\. Move Forward\.<\/title>/);
  assert.match(html, /<div id="root"><\/div>/);
});
