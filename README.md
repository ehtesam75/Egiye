# Egiye

Egiye is a responsive study management app with a public landing page, Firebase account access, saved onboarding, a personalised dashboard, subject and topic management, a Firestore-backed study planner, and task progress tracking. Timers and detailed analytics remain for later phases.

## Firebase setup

1. Create a project in the [Firebase Console](https://console.firebase.google.com/) and register a Web app.
2. Enable **Email/Password** in **Authentication → Sign-in method**. To enable Google sign-in, enable **Google** and set its support email.
3. Add the local development host and production host in **Authentication → Settings → Authorized domains**.
4. Create a **Cloud Firestore** database.
5. Copy `.env.example` to `.env.local`, then fill in the Web app configuration values. Restart Vite after editing the file.

   ```powershell
   Copy-Item .env.example .env.local
   npm run dev
   ```

The browser app uses Firebase's public Web configuration. Never put service-account JSON, Admin SDK credentials, or private keys in `VITE_*` variables. `.env.local` is ignored by Git.

### Firestore security

Publish the full rules in [`firestore.rules`](firestore.rules) in **Firestore → Rules** before using onboarding, subjects, or the study planner. Signed-in users can access only their own `users/{uid}` document and the subject and study plan collections nested beneath it. The app saves profile information and onboarding progress in the user document.

Subject and study records use this structure:

```text
users/{uid}/subjects/{subjectId}
  chapters/{chapterId}
    topics/{topicId}

users/{uid}/studyPlans/{planId}
  progressHistory/{entryId}
```

The rules check the signed-in UID at each level. Chapter access also requires the parent subject to exist; topic access requires its subject and chapter to exist. Study plan and nested progress-history reads and writes are scoped to the signed-in user's `users/{uid}/studyPlans` records. After editing rules, paste the full contents of `firestore.rules` into **Firestore → Rules** and publish them. Existing profile/onboarding access remains covered by the `users/{uid}` rule.

Email verification and password reset use Firebase's hosted action page and return to Egiye. The project domain must be authorised in Firebase.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Onboarding and account flows

- New users verify their email, then receive a personalised welcome and multi-step setup.
- Onboarding collects education level, optional institution and study details, language, study preferences, availability, and goals.
- Each step saves to the signed-in user's Firestore document. Returning users resume an incomplete flow; completed users go to the dashboard.
- Settings provides a link to edit saved study preferences.
- Google sign-in is available when enabled in Firebase.

## Dashboard data

The dashboard uses the signed-in user's Firebase profile and onboarding data from that user's `users/{uid}` Firestore document. It shows the student's learning context, task counts for completed, remaining, partially completed, and overdue activities, overall task completion, recently completed activities, today's planned study time, upcoming activities and deadlines, onboarding focus areas, and saved goals. It does not report study-session analytics. The subjects panel subscribes to the user's active Firestore subjects and shows topic completion, chapter/topic counts, and subjects needing attention; it does not fill these with sample performance data.

## Subjects, chapters, and topics

The **My Subjects** page supports subject creation, editing, searching, archiving/restoring, and confirmed deletion. Each subject can contain ordered chapters and topics. Topics store difficulty, priority, estimated duration, optional target date, and one of five learning statuses. Completed, Needs Revision, and Mastered all count toward syllabus completion; revision topics also have a separate count for attention indicators. Archived subjects are excluded from active syllabus totals. Changes are saved to Firestore, not browser storage.

Deleting a subject or chapter removes its nested records in batches before removing the parent. The owner-only rules above must be published before this page can read or write data.

## Study planner

The Study Planner has daily, weekly, and monthly calendar views, date navigation, activity details, editing, confirmed deletion, drag-and-drop rescheduling, overlap warnings, task status indicators, and daily planned-time summaries. It loads actual subjects, chapters, and topics from the user's existing records. General activities can be saved without a syllabus link.

Study activities are saved under `users/{uid}/studyPlans/{planId}`. Dates and clock times are stored as local calendar values with the IANA time zone used when the activity was created. Repeating activities create individual daily or weekly records through the selected end date, up to 90 dates; each occurrence can then be edited or deleted separately. The planning assistant makes editable rule-based drafts from available days and periods, daily hours and targets, subject and topic priorities, topic difficulty, and available deadlines. It never changes existing activities automatically.

### My Tasks and progress tracking

My Tasks displays the same scheduled activity records alongside unscheduled tasks. Existing planner activities are not copied into another task collection. Users can filter, search, sort, edit, delete with confirmation, and update statuses: Not Started, In Progress, Partially Completed, Completed, Postponed, or Skipped. Postponed and other open activities can be rescheduled in My Tasks or the planner without losing progress.

Tasks can measure a planned quantity and unit, target duration, or qualitative completion percentage. Scheduled activities without an explicit work target compare actual minutes with their planned calendar duration. Quantity and duration progress is added to cumulative totals for each update; qualitative percentages are saved as total snapshots. Quantity and duration achievement is actual divided by planned; qualitative achievement is the saved completion percentage divided by its target. Each is shown as a percentage capped at 100%. Remaining work is shown as zero after a target is met. A task is completed only when its saved status is Completed; passing its scheduled time does not complete it. Each progress update and status change is appended under `users/{uid}/studyPlans/{planId}/progressHistory/{entryId}`, preserving earlier records. Recurring activity occurrences each keep their own status and history. A linked topic can be opened from task details, and students can flag it for revision without marking the topic mastered.

To enable task status and progress history, publish the current `firestore.rules` contents. The nested history rule is owner-only and requires its parent study-plan record to exist.

## Production build

```sh
npm run build
npm run preview
```

The static build is written to `dist/` and can be deployed to static hosting such as GitHub Pages, Cloudflare Pages, or Netlify.

## Routes

The app uses hash-based client-side routes, so static hosting does not need server rewrite configuration:

- `#/` — landing page
- `#/login`, `#/register`, `#/forgot-password`, `#/verify-email` — account access
- `#/onboarding` — first-time setup or resume
- `#/dashboard` — personalised dashboard
- `#/planner`, `#/subjects`, `#/tasks`, `#/study-mode`, `#/analytics`, `#/revision`, `#/examinations`, `#/goals`, `#/resources`, `#/settings` — workspace sections
