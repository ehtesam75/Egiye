import { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  Bell, BookOpen, Check, CircleHelp, Clock3, GraduationCap, KeyRound,
  LoaderCircle, Mail, ShieldCheck, UserRound,
} from 'lucide-react';
import { auth, firebaseConfigured } from './firebase.js';
import { saveNotificationPreferences } from './settingsStore.js';
import { cleanNotificationPreferences } from './notificationLogic.js';
import './settings.css';

const reminderOptions = [
  { id: 'studyReminders', title: 'Study activities', detail: 'See planned study sessions in your notification inbox and receive a browser alert 15 minutes before they start.' },
  { id: 'deadlineReminders', title: 'Task deadlines', detail: 'Keep tasks due today or soon, including overdue tasks, in the notification inbox.' },
  { id: 'examReminders', title: 'Examinations', detail: 'See upcoming exams in the inbox. Browser alerts follow each exam’s reminder setting.' },
];

export default function SettingsPage({ user, profile, notificationPreferences, preferencesReady, onNotificationPreferencesChange }) {
  const [draft, setDraft] = useState(() => cleanNotificationPreferences(notificationPreferences));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [browserPermission, setBrowserPermission] = useState(readBrowserPermission);

  useEffect(() => setDraft(cleanNotificationPreferences(notificationPreferences)), [notificationPreferences]);
  useEffect(() => {
    if (new URLSearchParams(window.location.hash.split('?')[1] || '').get('section') !== 'notifications') return undefined;
    const frame = window.requestAnimationFrame(() => document.getElementById('notifications')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const update = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFeedback('');
    setError('');
  };

  const save = async (next = draft, message = 'Notification settings saved.') => {
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      const saved = await saveNotificationPreferences(user.uid, next);
      setDraft(saved);
      onNotificationPreferencesChange(saved);
      setFeedback(message);
    } catch (saveError) {
      setError(saveError?.message || 'Your notification settings could not be saved. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const enableBrowserAlerts = async () => {
    if (typeof Notification === 'undefined') {
      setError('This browser does not support desktop notifications. Your Egiye inbox will still work.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission === 'granted') {
        await save({ ...draft, browserNotifications: true }, 'Desktop alerts are enabled and your settings are saved.');
      } else if (permission === 'denied') {
        update('browserNotifications', false);
        setError('Browser permission is blocked. Allow notifications for this site in your browser settings, then return here.');
      } else {
        update('browserNotifications', false);
        setFeedback('Browser permission was not granted. You can enable it later from this page.');
      }
    } catch {
      setError('The browser could not request notification permission. Check this site’s browser settings and try again.');
    }
  };

  const sendResetLink = async () => {
    if (!auth || !user?.email) return;
    setResetBusy(true);
    setFeedback('');
    setError('');
    try {
      await sendPasswordResetEmail(auth, user.email, { url: `${window.location.origin}/#/login?reset=success` });
      setFeedback(`A password reset link was sent to ${user.email}.`);
    } catch (resetError) {
      setError(resetError?.code === 'auth/too-many-requests'
        ? 'Too many reset attempts. Wait a little before trying again.'
        : resetError?.message || 'The password reset email could not be sent. Try again.');
    } finally {
      setResetBusy(false);
    }
  };

  const study = profile?.education || {};
  const preferences = profile?.preferences || {};
  const providerNames = [...new Set((user?.providerData || []).map((item) => item.providerId === 'google.com' ? 'Google' : item.providerId === 'password' ? 'Email and password' : item.providerId))];
  const passwordProvider = (user?.providerData || []).some((item) => item.providerId === 'password');
  const displayName = user?.displayName || profile?.profile?.fullName || 'Student';
  const browserSupported = typeof Notification !== 'undefined';
  const hasDirtySettings = JSON.stringify(draft) !== JSON.stringify(cleanNotificationPreferences(notificationPreferences));

  return <div className="settings-page">
    <header className="settings-heading"><div><div className="eyebrow">YOUR ACCOUNT · YOUR STUDY SPACE</div><h1>Settings</h1><p>Manage your account details, study preferences, and reminders.</p></div></header>

    <div className="settings-layout">
      <section className="settings-card settings-account-card" aria-labelledby="settings-account-title">
        <div className="settings-card-heading"><span className="settings-card-icon"><UserRound size={18} /></span><div><h2 id="settings-account-title">Account</h2><p>Your sign-in and contact details</p></div></div>
        <div className="settings-account-summary"><span className="settings-account-avatar">{initials(displayName)}</span><div><strong>{displayName}</strong><span>{user?.email || 'No email address available'}</span></div><span className={`settings-verified ${user?.emailVerified ? 'is-verified' : ''}`}><ShieldCheck size={14} />{user?.emailVerified ? 'Verified' : 'Not verified'}</span></div>
        <dl className="settings-detail-list"><div><dt>Sign-in method</dt><dd>{providerNames.length ? providerNames.join(', ') : 'Account sign-in'}</dd></div><div><dt>Account email</dt><dd>{user?.email || 'Not available'}</dd></div></dl>
        <div className="settings-card-footer"><span>{passwordProvider ? 'Need to change your password?' : 'Password management'}</span>{passwordProvider ? <button className="settings-text-button" onClick={sendResetLink} disabled={resetBusy || !firebaseConfigured || !user?.email}>{resetBusy ? <LoaderCircle size={14} className="settings-spin" /> : <KeyRound size={14} />} Send reset link</button> : <span className="settings-managed-account">Managed by your sign-in provider</span>}</div>
      </section>

      <section className="settings-card" aria-labelledby="settings-study-title">
        <div className="settings-card-heading"><span className="settings-card-icon"><BookOpen size={18} /></span><div><h2 id="settings-study-title">Study profile</h2><p>Saved during onboarding and used to shape your workspace</p></div></div>
        <div className="settings-study-grid">
          <SettingValue icon={GraduationCap} label="Education level" value={study.level} />
          <SettingValue icon={BookOpen} label="Institution" value={study.institution} />
          <SettingValue icon={UserRound} label="Class or grade" value={study.classOrGrade} />
          <SettingValue icon={Clock3} label="Daily target" value={preferences.dailyTargetHours ? `${preferences.dailyTargetHours} ${Number(preferences.dailyTargetHours) === 1 ? 'hour' : 'hours'}` : ''} />
          <SettingValue icon={Mail} label="Preferred language" value={study.preferredLanguage} />
          <SettingValue icon={BookOpen} label="Focus areas" value={preferences.focusAreas} />
        </div>
        <div className="settings-card-footer"><span>Update your study rhythm, availability, and goals</span><a className="settings-text-button" href="#/onboarding?edit=1">Edit study preferences <span aria-hidden="true">→</span></a></div>
      </section>

      <section className="settings-card settings-notifications-card" id="notifications" aria-labelledby="settings-notifications-title">
        <div className="settings-card-heading"><span className="settings-card-icon"><Bell size={18} /></span><div><h2 id="settings-notifications-title">Notifications</h2><p>Choose what appears in your inbox and when Egiye can alert you</p></div></div>
        {!preferencesReady ? <div className="settings-loading"><LoaderCircle size={17} className="settings-spin" /> Loading your saved notification settings…</div> : <>
          <div className="settings-reminder-list">{reminderOptions.map((item) => <label className="settings-reminder-row" key={item.id}><span><strong>{item.title}</strong><small>{item.detail}</small></span><input type="checkbox" role="switch" checked={draft[item.id]} onChange={(event) => update(item.id, event.target.checked)} aria-label={`${item.title} reminders`} /></label>)}</div>
          <div className="settings-browser-alerts"><div className="settings-browser-copy"><strong>Desktop alerts</strong><p>{browserSupported ? browserPermission === 'granted' ? 'Alerts appear while Egiye is open in this browser.' : browserPermission === 'denied' ? 'Permission is blocked for this site in your browser.' : 'Allow this browser to show alerts while Egiye is open.' : 'This browser does not support desktop notifications. The in-app inbox is available.'}</p>{browserSupported && <span className={`settings-permission ${browserPermission === 'granted' ? 'permission-granted' : ''}`}>{browserPermission === 'granted' ? 'Browser permission granted' : browserPermission === 'denied' ? 'Browser permission blocked' : 'Permission not requested'}</span>}</div>{browserSupported && browserPermission !== 'granted' ? <button type="button" className="settings-outline-button" onClick={enableBrowserAlerts}>Allow alerts</button> : <input type="checkbox" role="switch" checked={browserSupported && browserPermission === 'granted' && draft.browserNotifications} onChange={(event) => update('browserNotifications', event.target.checked)} disabled={!browserSupported || browserPermission !== 'granted'} aria-label="Desktop alerts" />}</div>
          <div className="settings-notification-note"><CircleHelp size={15} /><span>Reminders run while Egiye is open on this device. Browser alerts do not run in the background after you close the app.</span></div>
          {error && <div className="settings-message settings-error" role="alert">{error}</div>}
          {feedback && <div className="settings-message settings-success" role="status"><Check size={15} />{feedback}</div>}
          <div className="settings-save-row"><span>{hasDirtySettings ? 'You have unsaved changes.' : 'Settings are saved to your private Egiye account.'}</span><button className="settings-save-button" onClick={() => save()} disabled={saving || !hasDirtySettings}>{saving ? <><LoaderCircle size={15} className="settings-spin" /> Saving…</> : 'Save changes'}</button></div>
        </>}
      </section>
    </div>
  </div>;
}

function SettingValue({ icon: Icon, label, value }) {
  return <div className="settings-value"><span><Icon size={14} />{label}</span><strong>{value || 'Not set'}</strong></div>;
}

function initials(name) {
  return String(name || 'Student').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'S';
}

function readBrowserPermission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}
