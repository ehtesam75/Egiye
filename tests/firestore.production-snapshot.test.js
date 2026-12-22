import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, beforeEach, test } from 'node:test';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const rulesPath = process.env.EGIYE_FIRESTORE_RULES_PATH;
if (!rulesPath) throw new Error('Set EGIYE_FIRESTORE_RULES_PATH to a read-only snapshot of the active production Firestore rules.');

const rules = await readFile(rulesPath, 'utf8');
const environment = await initializeTestEnvironment({
  projectId: 'demo-egiye',
  firestore: { rules },
});

after(async () => environment.cleanup());
beforeEach(async () => environment.clearFirestore());

test('production rules allow access to owned records and deny unauthenticated or cross-user access', async () => {
  const owner = environment.authenticatedContext('student-a').firestore();
  const otherUser = environment.authenticatedContext('student-b').firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  const ownProfile = doc(owner, 'users/student-a');
  const otherOwnProfile = doc(otherUser, 'users/student-b');
  const anotherProfile = doc(owner, 'users/student-b');
  const deeplyNestedOwnRecord = doc(owner, 'users/student-a/privateCollection/record-a/nested/record-b');
  const deeplyNestedOtherRecord = doc(otherUser, 'users/student-a/privateCollection/record-a/nested/record-b');
  const deeplyNestedAnonymousRecord = doc(anonymous, 'users/student-a/privateCollection/record-a/nested/record-b');

  await assertSucceeds(setDoc(ownProfile, { displayName: 'Student A' }));
  await assertSucceeds(getDoc(ownProfile));
  await assertSucceeds(setDoc(otherOwnProfile, { displayName: 'Student B' }));
  await assertSucceeds(getDoc(otherOwnProfile));
  await assertSucceeds(setDoc(deeplyNestedOwnRecord, { private: true }));
  await assertSucceeds(getDoc(deeplyNestedOwnRecord));

  await assertFails(getDoc(anotherProfile));
  await assertFails(setDoc(anotherProfile, { displayName: 'Changed by another user' }));
  await assertFails(getDoc(deeplyNestedOtherRecord));
  await assertFails(setDoc(deeplyNestedOtherRecord, { private: false }));
  await assertFails(getDoc(deeplyNestedAnonymousRecord));
  await assertFails(setDoc(deeplyNestedAnonymousRecord, { private: false }));
});
