# Egiye

Egiye is a responsive study management app with a public landing page, Firebase account access, saved onboarding, and a personalised dashboard. Study planning, timers, task tracking, and analytics remain placeholders for later phases.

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

Publish the full rules in [`firestore.rules`](firestore.rules) in **Firestore → Rules** before using onboarding or subjects. Signed-in users can access only their own `users/{uid}` document and the subject hierarchy nested beneath it. The app saves profile information and onboarding progress in the user document.

Subject records use this structure:

```text
users/{uid}/subjects/{subjectId}
  chapters/{chapterId}
    topics/{topicId}
```

The rules check the signed-in UID at each level. Chapter access also requires the parent subject to exist; topic access requires its subject and chapter to exist. After editing rules, paste the full contents of `firestore.rules` into **Firestore → Rules** and publish them. Existing profile/onboarding access remains covered by the `users/{uid}` rule.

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

The dashboard uses the signed-in user's Firebase profile and onboarding data from that user's `users/{uid}` Firestore document. It shows the student's learning context, daily target, onboarding focus areas, and saved goals. Study time, activity counts, and weekly trends remain unavailable until those features are implemented. The subjects panel subscribes to the user's active Firestore subjects and shows topic completion, chapter/topic counts, and subjects needing attention; it does not fill these with sample performance data.

## Subjects, chapters, and topics

The **My Subjects** page supports subject creation, editing, searching, archiving/restoring, and confirmed deletion. Each subject can contain ordered chapters and topics. Topics store difficulty, priority, estimated duration, optional target date, and one of five learning statuses. Completed, Needs Revision, and Mastered all count toward syllabus completion; revision topics also have a separate count for attention indicators. Archived subjects are excluded from active syllabus totals. Changes are saved to Firestore, not browser storage.

Deleting a subject or chapter removes its nested records in batches before removing the parent. The owner-only rules above must be published before this page can read or write data.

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
