import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, beforeEach, test } from 'node:test';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const environment = await initializeTestEnvironment({
  projectId: 'demo-egiye',
  firestore: { rules },
});

after(async () => environment.cleanup());
beforeEach(async () => environment.clearFirestore());

test('denies unauthenticated access and access across user IDs', async () => {
  const anonymous = environment.unauthenticatedContext().firestore();
  const owner = environment.authenticatedContext('student-a').firestore();
  const otherUser = environment.authenticatedContext('student-b').firestore();
  const ownProfile = doc(owner, 'users/student-a');

  await assertFails(getDoc(doc(anonymous, 'users/student-a')));
  await assertSucceeds(setDoc(ownProfile, { displayName: 'Student A' }));
  await assertSucceeds(getDoc(ownProfile));
  await assertFails(getDoc(doc(otherUser, 'users/student-a')));
  await assertFails(setDoc(doc(otherUser, 'users/student-a'), { displayName: 'Changed' }));
  await assertFails(getDoc(doc(owner, 'users/student-b')));
});

test('allows owners to access existing feature collections and nested records', async () => {
  const owner = environment.authenticatedContext('student-a').firestore();
  const otherUser = environment.authenticatedContext('student-b').firestore();

  await assertSucceeds(setDoc(doc(owner, 'users/student-a/subjects/subject-a'), { name: 'Biology' }));
  await assertSucceeds(setDoc(doc(owner, 'users/student-a/subjects/subject-a/chapters/chapter-a'), { name: 'Cells' }));
  await assertSucceeds(setDoc(doc(owner, 'users/student-a/subjects/subject-a/chapters/chapter-a/topics/topic-a'), { name: 'Mitosis' }));
  await assertSucceeds(setDoc(doc(owner, 'users/student-a/studyPlans/plan-a'), { title: 'Review' }));
  await assertSucceeds(setDoc(doc(owner, 'users/student-a/studyPlans/plan-a/progressHistory/history-a'), { type: 'progress' }));

  const featureCollections = [
    'studySessions/session-a',
    'revisionRecords/revision-a',
    'exams/exam-a',
    'examResults/result-a',
    'examSyllabus/syllabus-a',
    'examSettings/default',
    'flashcardDecks/deck-a',
    'flashcards/card-a',
    'flashcardReviews/review-a',
    'goals/goal-a',
    'goals/goal-a/progressHistory/history-a',
    'habits/habit-a',
    'habitRecords/record-a',
    'studySessionState/current',
    'resources/resource-a',
    'folders/folder-a',
    'notes/note-a',
  ];

  for (const path of featureCollections) {
    const ownDocument = doc(owner, `users/student-a/${path}`);
    await assertSucceeds(setDoc(ownDocument, { probe: true }));
    await assertSucceeds(getDoc(ownDocument));
    await assertFails(getDoc(doc(otherUser, `users/student-a/${path}`)));
  }

  await assertFails(getDoc(doc(otherUser, 'users/student-a/subjects/subject-a/chapters/chapter-a/topics/topic-a')));
  await assertFails(getDoc(doc(otherUser, 'users/student-a/studyPlans/plan-a/progressHistory/history-a')));
});

test('keeps each personal workspace owner-only and separates workspace data paths', async () => {
  const owner = environment.authenticatedContext('student-a').firestore();
  const otherUser = environment.authenticatedContext('student-b').firestore();
  const firstWorkspace = doc(owner, 'users/student-a/workspaces/workspace-one');
  const secondWorkspace = doc(owner, 'users/student-a/workspaces/workspace-two');

  await assertSucceeds(setDoc(firstWorkspace, { name: 'Biology' }));
  await assertSucceeds(setDoc(secondWorkspace, { name: 'Exam prep' }));

  const firstTask = doc(owner, 'users/student-a/workspaces/workspace-one/studyPlans/task-one');
  const secondTask = doc(owner, 'users/student-a/workspaces/workspace-two/studyPlans/task-two');
  await assertSucceeds(setDoc(firstTask, { title: 'Review cells' }));
  await assertSucceeds(setDoc(secondTask, { title: 'Practice past papers' }));
  await assertSucceeds(getDoc(firstTask));
  await assertSucceeds(getDoc(secondTask));
  await assertFails(getDoc(doc(otherUser, 'users/student-a/workspaces/workspace-one')));
  await assertFails(getDoc(doc(otherUser, 'users/student-a/workspaces/workspace-one/studyPlans/task-one')));
  await assertFails(setDoc(doc(otherUser, 'users/student-a/workspaces/workspace-one/studyPlans/foreign-task'), { title: 'No access' }));
});
