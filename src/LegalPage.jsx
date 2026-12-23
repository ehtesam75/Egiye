import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';

const SUPPORT_EMAIL = 'ehtesamzunnuryn@gmail.com';
const LAST_UPDATED = 'December 23, 2026';

function SupportLink({ children = SUPPORT_EMAIL, subject }) {
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return <a href={`mailto:${SUPPORT_EMAIL}${query}`}>{children}</a>;
}

function DocumentLink({ kind, children }) {
  return <a href={`#/${kind}`}>{children}</a>;
}

function LegalLogo({ href }) {
  return <a className="brand" href={href} aria-label={href === '#/dashboard' ? 'Egiye dashboard' : 'Egiye home'}>
    <span className="brand-mark"><span /><span /><span /></span>
    <span className="brand-word">Egiye</span>
  </a>;
}

function PrivacyPolicy() {
  return <>
    <h1>Privacy Policy</h1>
    <p className="legal-effective-date">Last updated: {LAST_UPDATED}</p>
    <p>This policy explains what Egiye collects, where it is stored, and how you can ask us to delete it. Egiye is a study-planning service. We do not sell personal information or use it for advertising.</p>

    <h2>Who can use Egiye</h2>
    <p>Egiye has no minimum age set in the app, and people under 18 may use it. If you are under 18, review this policy with a parent or guardian. The app does not ask for your date of birth or provide an in-app parent or guardian consent flow. If local law requires a parent or guardian to consent to your use or to the handling of your information, get that permission before registering. A parent or guardian can contact us with questions.</p>

    <h2>Information Egiye handles</h2>
    <ul>
      <li><strong>Account information:</strong> your email address, display name when provided, authentication details, and account status. Firebase Authentication manages sign-in, email verification, and password reset. When Google sign-in is enabled, Firebase also receives the identity details Google provides for sign-in.</li>
      <li><strong>Study profile:</strong> education level, institution, class or grade, academic year, field of study, preferred language, study preferences, availability, and goals that you choose to save.</li>
      <li><strong>Study records and content:</strong> subjects, chapters, topics, plans, tasks, completion history, study sessions and notes, exams and results, revision records and flashcards, goals, habits, resources, folders, notes, and settings.</li>
      <li><strong>Resources you add:</strong> link addresses and metadata, and the files you choose to upload. Do not upload sensitive information or another person’s information unless you have permission.</li>
      <li><strong>Service and browser data:</strong> Firebase and the hosting providers may process technical request, device, browser, and security information. Your browser may keep authentication state, the active workspace, notification read state, unsaved note drafts, and upload-resume information. If you enable browser notifications, Egiye uses the browser’s notification feature for study reminders.</li>
    </ul>

    <h2>How we use information</h2>
    <p>We use it to create and secure your account, save and show your study workspace, run the features you choose, send account verification or password-reset messages, provide browser reminders when enabled, respond to support and deletion requests, and protect the service from misuse. Egiye does not currently integrate an advertising network, third-party analytics or tracking service, or AI service.</p>

    <h2>Where information is stored and who processes it</h2>
    <ul>
      <li><strong>Firebase by Google:</strong> account sign-in and Egiye’s Firestore records. Egiye sends a Firebase sign-in token to Supabase when an uploaded file is accessed so Supabase can check which account owns it. See <a href="https://firebase.google.com/support/privacy" target="_blank" rel="noreferrer">Firebase privacy and security information</a> and <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google’s Privacy Policy</a>.</li>
      <li><strong>Supabase:</strong> uploaded file contents when Egiye’s Storage integration is configured. Egiye uses Firebase for identity and does not create a Supabase Auth account for you. File access is intended to be limited to the owning account and depends on the Supabase project’s private bucket and access policies being configured correctly. See <a href="https://supabase.com/privacy" target="_blank" rel="noreferrer">Supabase’s Privacy Policy</a>.</li>
      <li><strong>Your browser:</strong> some convenience and draft state remains on the device you use. Clearing browser data can remove that local state but does not delete your cloud account or cloud records.</li>
    </ul>
    <p>These providers process data under their own terms and privacy notices and may process it in countries other than where you live. Egiye does not publish a promise that all data stays in a particular country.</p>

    <h2>Access and security</h2>
    <p>Egiye is designed to scope study records and uploaded files to their owning account. This depends on the live Firebase and Supabase configuration. We cannot guarantee that an online service is free from every security incident. Keep your password private, sign out on shared devices, and contact us if you believe your account or information was accessed without permission.</p>

    <h2>Retention and deletion requests</h2>
    <p>Egiye does not currently offer an in-app account deletion control and has no fixed published retention period. To request deletion, email <SupportLink subject="Data deletion request" /> from the address associated with your account and include “Data deletion request” in the subject. We may ask for reasonable information to verify that you control the account. After verification, we will review the request and remove the account data and uploaded files that we control, subject to legal obligations and limited residual copies in provider backups or security records. Those providers may retain residual copies for a period under their own retention practices.</p>

    <h2>Your choices and questions</h2>
    <p>You can choose what profile, study, and resource information to add, change or remove many study records inside Egiye, and control browser notification permission in your browser. For questions about personal information, a guardian’s request, or deletion, contact <SupportLink />. We will verify requests when needed to protect account data.</p>

    <h2>Changes to this policy</h2>
    <p>We may update this policy as Egiye changes. We will update the date at the top when we publish a new version. If a change materially affects how the service handles information, we will use a reasonable way to notify users.</p>

    <h2>Contact</h2>
    <p>Privacy and support contact: <SupportLink />.</p>
  </>;
}

function TermsAndConditions() {
  return <>
    <h1>Terms &amp; Conditions</h1>
    <p className="legal-effective-date">Last updated: {LAST_UPDATED}</p>
    <p>These terms cover your use of Egiye, a study-planning and learning progress service. By creating an account or using Egiye, you agree to these terms and the <DocumentLink kind="privacy">Privacy Policy</DocumentLink>. If you do not agree, do not create or use an account.</p>

    <h2>Who can use Egiye</h2>
    <p>Egiye has no minimum age set in the app, and people under 18 may use it. If you are under 18, read these terms with a parent or guardian. The app does not ask for your date of birth or provide an in-app parent or guardian consent flow. If local law requires a parent or guardian to consent to your use or to the handling of your information, get that permission before registering. Parents and guardians can contact us at <SupportLink />.</p>

    <h2>Your account</h2>
    <p>Give accurate account information, keep your sign-in details private, and tell us if you think someone else has accessed your account. You are responsible for activity through your account, except where applicable law says otherwise. Egiye may require email verification for account access.</p>

    <h2>Using Egiye</h2>
    <p>You may use Egiye to organize your own study plans, learning materials, and progress. Use the service lawfully and do not try to access another person’s account or records, bypass access controls, disrupt the service, copy or redistribute the service, or upload malware or content you have no right to use. You are responsible for the accuracy and suitability of the information you enter and materials you upload.</p>

    <h2>Your content</h2>
    <p>You keep your rights to the notes, study records, links, and files you provide. You allow Egiye and its service providers to store, process, and display that content only as needed to operate the features you use, protect the service, and respond to your requests. Do not include another person’s personal information or upload unlawful or harmful material.</p>

    <h2>Privacy and third-party services</h2>
    <p>The <DocumentLink kind="privacy">Privacy Policy</DocumentLink> describes the information Egiye handles. Egiye relies on Firebase for authentication and study records and, when configured, Supabase for uploaded file storage. Their services are also subject to their own terms and privacy notices. Egiye cannot control outages or changes made by those providers.</p>

    <h2>Study planning and availability</h2>
    <p>Egiye helps organize study activity; it does not guarantee grades, exam results, learning outcomes, uninterrupted availability, or that every reminder will be delivered. Keep any important school records and deadlines in the official systems you rely on. Features may change as the service develops.</p>

    <h2>Closing an account</h2>
    <p>You may stop using Egiye at any time. There is no in-app account deletion control at present. To ask for account and data deletion, email <SupportLink subject="Data deletion request" /> from the email address associated with your account. We may verify account ownership first. Deletion is subject to legal requirements and limited residual copies in provider backups or security records, as described in the <DocumentLink kind="privacy">Privacy Policy</DocumentLink>.</p>

    <h2>Changes and access restrictions</h2>
    <p>We may update these terms as the service changes and will update the date at the top. We may restrict or end access when necessary to protect users, the service, or comply with law. Where practical, we will give notice. If you continue using Egiye after updated terms take effect, you agree to the updated terms; if you do not agree, stop using the service.</p>

    <h2>Service limits</h2>
    <p>Egiye is provided as available. To the extent allowed by applicable law, Egiye does not make promises beyond those stated in these terms and is not responsible for indirect loss arising from use of the service. Nothing here removes a right or remedy that cannot legally be limited. Because applicable law depends on where you live, these terms do not choose a governing law or court.</p>

    <h2>Contact</h2>
    <p>For questions about these terms, email <SupportLink />.</p>
  </>;
}

export default function LegalPage({ type, logoHref = '#/' }) {
  const isPrivacy = type === 'privacy';
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'} | Egiye`;
    return () => { document.title = previousTitle; };
  }, [isPrivacy]);
  return <main className="legal-page">
    <header className="legal-page-header"><LegalLogo href={logoHref} /><a href={logoHref}><ArrowLeft size={15} aria-hidden="true" /> Back to {logoHref === '#/dashboard' ? 'dashboard' : 'Egiye'}</a></header>
    <article className="legal-document">
      <span className="eyebrow">EGIYE · {isPrivacy ? 'YOUR INFORMATION' : 'SERVICE TERMS'}</span>
      {isPrivacy ? <PrivacyPolicy /> : <TermsAndConditions />}
      <p className="legal-document-links">Also read the <DocumentLink kind={isPrivacy ? 'terms' : 'privacy'}>{isPrivacy ? 'Terms & Conditions' : 'Privacy Policy'}</DocumentLink>.</p>
      <a className="legal-return-link" href={logoHref}>← Back to {logoHref === '#/dashboard' ? 'dashboard' : 'Egiye'}</a>
    </article>
  </main>;
}
