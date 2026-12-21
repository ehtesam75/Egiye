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

Publish the rules in [`firestore.rules`](firestore.rules) in **Firestore → Rules** before using onboarding. They let a signed-in user read and write only their own `users/{uid}` document. The app saves profile information and onboarding progress in that document.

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

The dashboard uses the signed-in user's Firebase profile and the onboarding data from that user's `users/{uid}` Firestore document. It shows the student's learning context, daily target, onboarding focus areas, and saved goals. Study time, activity counts, subject records, and weekly trends show clear empty or unavailable states until those records are implemented; the dashboard does not fill them with sample performance data. Dashboard actions open their corresponding workspace placeholders.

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
- `#/dashboard` — sample dashboard
- `#/planner`, `#/subjects`, `#/tasks`, `#/study-mode`, `#/analytics`, `#/revision`, `#/examinations`, `#/goals`, `#/resources`, `#/settings` — workspace sections
