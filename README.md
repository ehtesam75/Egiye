# Egiye

Egiye is a responsive study management app foundation. This first phase includes a product landing page, sample dashboard, placeholder study sections, and sign-in and registration interfaces. Authentication and study data are not connected or saved.

## Firebase Authentication setup

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. Register a Web app in Project settings and copy its web configuration values.
3. In **Authentication → Sign-in method**, enable **Email/Password**. To enable the Google button, enable **Google** and configure its support email.
4. Add your development host (usually `localhost`) and production host to **Authentication → Settings → Authorized domains**.
5. Copy `.env.example` to `.env.local` and replace the `your-...` values with the Web app configuration values:

   ```sh
   Copy-Item .env.example .env.local
   ```

6. Restart Vite after editing the environment file:

   ```sh
   npm run dev
   ```

The Firebase web configuration is public client configuration. It is safe to bundle in a browser app, but do not put service-account JSON, Admin SDK credentials, or other private keys in `VITE_*` variables. `.env.local` is ignored by Git. The repo includes no Firebase credentials, so auth stays disabled until you add a real project configuration.

Email verification and password reset links return to the app. Make sure the current app domain is authorised in Firebase. Firebase’s hosted action page handles the secure password change; the user then returns to the sign-in screen.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Authentication flows

- Registration asks for a name, email, password, confirmation, and terms acceptance, creates the Firebase user, saves the display name, and sends email verification.
- A user must verify their email before opening the dashboard or any other private workspace section.
- Login supports local persistence (“Keep me signed in”) or session-only persistence.
- The login page includes password reset and optional Google popup sign-in.
- The sidebar profile uses the Firebase display name/email and includes logout.
- With no Firebase values configured, login and registration show a setup notice and remain disabled. No fake account is created.

To exercise real registration, duplicate-email, login, invalid-password, reset, verification, logout, persistence, and route-guard flows, configure a Firebase project first. This repository has no credentials, so those live Firebase scenarios cannot be completed in this workspace yet.

## Production build

```sh
npm run build
npm run preview
```

The static build is written to `dist/` and can be deployed to static hosting such as GitHub Pages, Cloudflare Pages, or Netlify.

## Routes

The app uses hash-based client-side routes, so static hosting does not need server rewrite configuration:

- `#/` — landing page
- `#/login` — login interface
- `#/register` — registration interface
- `#/dashboard` — sample dashboard
- `#/planner`, `#/subjects`, `#/tasks`, `#/study-mode`, `#/analytics`, `#/revision`, `#/examinations`, `#/goals`, `#/resources`, `#/settings` — placeholder sections
