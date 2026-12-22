import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptedResourceExtensions, fileExtension, isOwnedResourceStoragePath,
  maxResourceFileBytes, mimeTypeForExtension, resourceStoragePath,
  validateResourceFile,
} from '../src/resourceLogic.js';

test('creates default and workspace paths under the Firebase UID', () => {
  assert.equal(resourceStoragePath('firebase-user-1', 'resource-1'), 'users/firebase-user-1/resources/resource-1');
  assert.equal(resourceStoragePath('firebase-user-1', 'resource-1', 'workspace-2'), 'users/firebase-user-1/workspaces/workspace-2/resources/resource-1');
  assert.throws(() => resourceStoragePath('', 'resource-1'), /signed-in user/);
});

test('accepts only exact supported resource object path shapes for the owner', () => {
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u1/resources/r1'), true);
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u1/workspaces/w1/resources/r1'), true);
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u2/resources/r1'), false);
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u1/workspaces/w1/private/r1'), false);
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u1/resources/r1/extra'), false);
  assert.equal(isOwnedResourceStoragePath('u1', 'users/u1/resources/'), false);
});

test('keeps the supported file extensions, MIME type mapping, and 25 MiB cap', () => {
  assert.deepEqual(acceptedResourceExtensions, ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
  assert.equal(maxResourceFileBytes, 25 * 1024 * 1024);
  assert.equal(fileExtension('class-notes.DOCX'), 'docx');
  const contentTypes = {
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  };
  for (const [extension, contentType] of Object.entries(contentTypes)) {
    assert.equal(mimeTypeForExtension(extension), contentType);
    assert.doesNotThrow(() => validateResourceFile({ name: `sample.${extension}`, size: 1 }));
  }
  assert.doesNotThrow(() => validateResourceFile({ name: 'notes.txt', size: maxResourceFileBytes }));
  assert.throws(() => validateResourceFile({ name: 'notes.txt', size: maxResourceFileBytes + 1 }), /25 MB or smaller/);
  assert.throws(() => validateResourceFile({ name: 'archive.zip', size: 100 }), /not supported/);
  assert.throws(() => validateResourceFile({ name: 'empty.pdf', size: 0 }), /empty/);
});
