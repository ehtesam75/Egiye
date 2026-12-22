import {
  collection, deleteDoc, doc, getDocs, onSnapshot, query, runTransaction,
  serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from './firestoreClient.js';
import { defaultGradeScale, gradeForPercentage, resultPercentage } from './examLogic.js';
import { workspaceDataCollection } from './workspaceFirestore.js';

function userCollection(uid, name) {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  if (!uid) throw new Error('Sign in to manage examinations.');
  return workspaceDataCollection(db, uid, name);
}
function examsCollection(uid) { return userCollection(uid, 'exams'); }
function examRef(uid, id) { return doc(examsCollection(uid), id); }
function resultRef(uid, id) { return doc(userCollection(uid, 'examResults'), safeId(id)); }
function settingsRef(uid) { return doc(userCollection(uid, 'examSettings'), 'default'); }
function fromSnapshot(snapshot) { return { id: snapshot.id, ...snapshot.data() }; }

export function examSyllabusLinkId(examId, subjectId, topicId) {
  return [examId, subjectId, topicId].map(encodeExamKey).join('|');
}

export function subscribeExams(uid, onItems, onError) {
  return onSnapshot(examsCollection(uid), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.examDate || '').localeCompare(String(b.examDate || '')) || String(a.examTime || '').localeCompare(String(b.examTime || ''))));
  }, onError);
}

export function subscribeExamResults(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'examResults'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(b.examDate || '').localeCompare(String(a.examDate || '')) || timestampMillis(b.recordedAt) - timestampMillis(a.recordedAt)));
  }, onError);
}

export function subscribeExamSyllabus(uid, onItems, onError) {
  return onSnapshot(userCollection(uid, 'examSyllabus'), (snapshot) => {
    onItems(snapshot.docs.map(fromSnapshot).sort((a, b) => String(a.subjectName || '').localeCompare(String(b.subjectName || '')) || String(a.topicName || '').localeCompare(String(b.topicName || ''))));
  }, onError);
}

export function subscribeExamSettings(uid, onValue, onError) {
  return onSnapshot(settingsRef(uid), (snapshot) => {
    const data = snapshot.exists() ? snapshot.data() : {};
    onValue({ gradingScale: cleanGradeScale(data.gradingScale || defaultGradeScale) });
  }, onError);
}

export async function saveExam(uid, id, values) {
  const clean = cleanExam(values);
  const ref = id ? examRef(uid, id) : doc(examsCollection(uid));
  if (id) await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
  else await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}

export async function deleteExam(uid, id) {
  const syllabus = await getDocs(query(userCollection(uid, 'examSyllabus'), where('examId', '==', id)));
  for (let start = 0; start < syllabus.docs.length; start += 450) {
    const batch = writeBatch(db);
    syllabus.docs.slice(start, start + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
  await deleteDoc(examRef(uid, id));
  // A saved result is retained as history with its title, date, subject and mark snapshot.
}

export async function saveExamSyllabus(uid, exam, topics) {
  const current = await getDocs(query(userCollection(uid, 'examSyllabus'), where('examId', '==', exam.id)));
  const existing = new Map(current.docs.map((item) => [item.id, { ref: item.ref, ...item.data() }]));
  const unique = new Map();
  topics.forEach((topic) => {
    if (!topic.topicId || !topic.subjectId) return;
    const id = examSyllabusLinkId(exam.id, topic.subjectId, topic.topicId);
    if (!unique.has(id)) unique.set(id, topic);
  });
  const operations = [];
  existing.forEach((item, id) => { if (!unique.has(id)) operations.push((batch) => batch.delete(item.ref)); });
  unique.forEach((topic, id) => {
    const previous = existing.get(id);
    const ref = previous?.ref || doc(userCollection(uid, 'examSyllabus'), id);
    const status = syllabusStatuses.has(previous?.status) ? previous.status : 'not-started';
    operations.push((batch) => batch.set(ref, {
      examId: exam.id, examTitle: exam.title || '',
      subjectId: topic.subjectId, subjectName: topic.subjectName || '',
      chapterId: topic.chapterId || '', chapterName: topic.chapterName || '',
      topicId: topic.topicId, topicName: topic.topicName || '', status,
      createdAt: previous?.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
    }, { merge: true }));
  });
  for (let start = 0; start < operations.length; start += 400) {
    const batch = writeBatch(db);
    operations.slice(start, start + 400).forEach((apply) => apply(batch));
    await batch.commit();
  }
  return unique.size;
}

const syllabusStatuses = new Set(['not-started', 'in-progress', 'prepared']);

export async function updateExamSyllabusStatus(uid, id, status) {
  if (!syllabusStatuses.has(status)) throw new Error('Choose a valid preparation status.');
  await updateDoc(doc(userCollection(uid, 'examSyllabus'), id), { status, updatedAt: serverTimestamp() });
}

export async function saveExamResult(uid, exam, values, preparation, gradingScale) {
  if (values.marksObtained === '' || values.marksObtained == null) throw new Error('Enter the marks you obtained.');
  const marksObtained = Number(values.marksObtained);
  const totalMarks = Number(values.totalMarks || exam.totalMarks);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0) throw new Error('Enter a total mark greater than zero.');
  if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > totalMarks) throw new Error('Obtained marks must be between zero and total marks.');
  const percentage = resultPercentage(marksObtained, totalMarks);
  const autoGrade = gradeForPercentage(percentage, gradingScale);
  const ref = resultRef(uid, exam.id);
  let saved = null;
  await runTransaction(db, async (transaction) => {
    const current = await transaction.get(ref);
    const examDocument = await transaction.get(examRef(uid, exam.id));
    const result = {
      examId: exam.id, examTitle: exam.title || '', examType: exam.examType || '',
      subjectId: exam.subjectId || '', subjectName: exam.subjectName || '',
      examDate: exam.examDate || '', examTime: exam.examTime || '',
      marksObtained, totalMarks, percentage,
      targetMarks: Number(exam.targetMarks || 0),
      targetPercentage: exam.targetMarks && (exam.totalMarks || totalMarks) ? resultPercentage(exam.targetMarks, exam.totalMarks || totalMarks) : null,
      grade: autoGrade || String(values.grade || '').trim().slice(0, 24),
      remarks: String(values.remarks || '').trim().slice(0, 1500),
      preparationProgressPercent: Number(preparation?.percentage || 0),
      preparedTopics: Number(preparation?.prepared || 0), totalSyllabusTopics: Number(preparation?.total || 0),
      recordedAt: current.exists() ? current.data().recordedAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    transaction.set(ref, result);
    if (examDocument.exists()) transaction.update(examRef(uid, exam.id), { status: 'completed', resultRecordedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    saved = { id: ref.id, ...result };
  });
  return saved;
}

export async function deleteExamResult(uid, id) {
  await deleteDoc(resultRef(uid, id));
}

export async function saveExamSettings(uid, gradingScale) {
  const clean = cleanGradeScale(gradingScale);
  if (!clean.length || !clean.some((item) => Number(item.minPercent) === 0)) throw new Error('Add a grade band starting at 0% so every result has a grade.');
  await setDoc(settingsRef(uid), { gradingScale: clean, updatedAt: serverTimestamp() }, { merge: true });
  return clean;
}

function cleanExam(values) {
  const title = String(values.title || '').trim();
  if (!title) throw new Error('Examination title is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.examDate || '')) throw new Error('Choose a valid examination date.');
  const totalMarks = values.totalMarks === '' || values.totalMarks == null ? 0 : Number(values.totalMarks);
  const targetMarks = values.targetMarks === '' || values.targetMarks == null ? 0 : Number(values.targetMarks);
  if (!Number.isFinite(totalMarks) || totalMarks < 0 || !Number.isFinite(targetMarks) || targetMarks < 0) throw new Error('Marks must be zero or greater.');
  if (totalMarks > 0 && targetMarks > totalMarks) throw new Error('Target marks cannot exceed total marks.');
  const durationMinutes = Math.round(Number(values.durationMinutes || 0));
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0 || durationMinutes > 720) throw new Error('Examination duration must be between 0 and 720 minutes.');
  const preparationTargetPercent = Number(values.preparationTargetPercent ?? 100);
  if (!Number.isFinite(preparationTargetPercent) || preparationTargetPercent < 0 || preparationTargetPercent > 100) throw new Error('Preparation target must be between zero and 100 percent.');
  const status = ['upcoming', 'in-progress', 'completed', 'cancelled'].includes(values.status) ? values.status : 'upcoming';
  return {
    title: title.slice(0, 140), examType: String(values.examType || 'Custom').trim().slice(0, 80),
    subjectId: values.subjectId || '', subjectName: String(values.subjectName || '').slice(0, 100), subjectColor: values.subjectColor || '#4f8060',
    description: String(values.description || '').trim().slice(0, 1600), examDate: values.examDate,
    examTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(values.examTime || '') ? values.examTime : '',
    totalMarks, targetMarks, durationMinutes,
    venue: String(values.venue || '').trim().slice(0, 180), priority: ['Low', 'Medium', 'High'].includes(values.priority) ? values.priority : 'Medium',
    status, term: String(values.term || '').trim().slice(0, 100), semester: String(values.semester || '').trim().slice(0, 100),
    preparationTargetPercent, reminderEnabled: Boolean(values.reminderEnabled),
    reminderMinutesBefore: [60, 1440, 10080].includes(Number(values.reminderMinutesBefore)) ? Number(values.reminderMinutesBefore) : 1440,
  };
}

function cleanGradeScale(values) {
  const unique = new Map();
  (Array.isArray(values) ? values : []).forEach((item) => {
    const grade = String(item.grade || '').trim().slice(0, 24);
    const minPercent = Number(item.minPercent);
    if (grade && Number.isFinite(minPercent) && minPercent >= 0 && minPercent <= 100) unique.set(grade, { grade, minPercent });
  });
  return [...unique.values()].sort((a, b) => Number(b.minPercent) - Number(a.minPercent));
}

function safeId(value) { return String(value || '').replaceAll('/', '_').replaceAll(' ', '_'); }
function encodeExamKey(value) { return encodeURIComponent(String(value || '')).replaceAll('~', '%7E'); }
function timestampMillis(value) { return typeof value?.toMillis === 'function' ? value.toMillis() : typeof value?.seconds === 'number' ? value.seconds * 1000 : Number(value || 0); }
