import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence, browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged, reload, sendEmailVerification, sendPasswordResetEmail, setPersistence,
  signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile,
} from 'firebase/auth';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, Bell, BookOpen,
  BookMarked, CalendarDays, Check, ChevronDown, CircleHelp, Clock3,
  Command, Compass, Eye, EyeOff, Flame, GraduationCap, Layers3, LayoutDashboard, LoaderCircle,
  LockKeyhole, LogOut, Mail, MailCheck, Menu, Plus, Settings, UserRound,
  RefreshCw, Sparkles, Target, TrendingUp, X,
} from 'lucide-react';
import { auth, firebaseConfigured, googleProvider } from './firebase.js';
import './goalsHabits.css';
import './revision.css';
import './examinations.css';
import './resources.css';
import './legal.css';
import LegalPage from './LegalPage.jsx';
import { dateKey, goalProgress, habitDueToday, habitStreak } from './goalHabitLogic.js';
import { countUpcomingExams, examDaysRemaining, examSyllabusProgress } from './examLogic.js';
import { countDueRevisionItems } from './revisionLogic.js';
import { sessionDurationsByDate, sessionTimerValue } from './sessionClock.js';
import { countOpenPlansForDate, isTaskCompleted, isTaskOpen, isTaskOverdue, taskStatus } from './taskProgress.js';
import { subjectsNeedingAttention, syllabusProgress } from './subjectProgress.js';
import {
  createNotificationFeed, defaultNotificationPreferences, getBrowserNotificationCandidates,
  loadReadNotificationIds, saveReadNotificationIds,
} from './notificationLogic.js';
import { activateWorkspace, DEFAULT_WORKSPACE, getActiveWorkspaceId, readSavedWorkspaceId, resolveWorkspaceId } from './workspaceContext.js';
import { handleAppLinkClick, navigate } from './navigation.js';

const AnalyticsPage = lazy(() => import('./AnalyticsPage.jsx'));
const LazyPlannerPage = lazy(() => import('./PlannerPage.jsx'));
const LazySubjectsPage = lazy(() => import('./SubjectsPage.jsx'));
const LazyTasksPage = lazy(() => import('./TasksPage.jsx'));
const LazyStudyModePage = lazy(() => import('./StudyModePage.jsx'));
const LazyGoalsHabitsPage = lazy(() => import('./GoalsHabitsPage.jsx'));
const LazyRevisionPage = lazy(() => import('./RevisionPage.jsx'));
const LazyExaminationsPage = lazy(() => import('./ExaminationsPage.jsx'));
const LazyResourcesPage = lazy(() => import('./ResourcesPage.jsx'));
const LazySettingsPage = lazy(() => import('./SettingsPage.jsx'));

const routeChunkLoaders = {
  planner: () => import('./PlannerPage.jsx'),
  subjects: () => import('./SubjectsPage.jsx'),
  tasks: () => import('./TasksPage.jsx'),
  'study-mode': () => import('./StudyModePage.jsx'),
  analytics: () => import('./AnalyticsPage.jsx'),
  revision: () => import('./RevisionPage.jsx'),
  examinations: () => import('./ExaminationsPage.jsx'),
  goals: () => import('./GoalsHabitsPage.jsx'),
  resources: () => import('./ResourcesPage.jsx'),
  settings: () => import('./SettingsPage.jsx'),
};

function prefetchRouteChunk(route) {
  routeChunkLoaders[route]?.().catch(() => {});
}

function GoalsHabitsPage(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading goals and habits…" />}><LazyGoalsHabitsPage {...props} /></Suspense>;
}

function PlannerPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading your study planner…" />}><LazyPlannerPage {...props} /></Suspense>;
}

function SubjectsPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading your subjects…" />}><LazySubjectsPage {...props} /></Suspense>;
}

function TasksPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading your tasks…" />}><LazyTasksPage {...props} /></Suspense>;
}

function StudyModePageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading Study Mode…" />}><LazyStudyModePage {...props} /></Suspense>;
}

function WorkspacePageLoading({ label }) {
  return <div className="workspace-page-loading" role="status" aria-live="polite">
    <span className="workspace-page-loading-icon"><LoaderCircle size={22} className="auth-spinner" /></span>
    <span>{label}</span>
  </div>;
}

function RevisionPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading revision workspace…" />}><LazyRevisionPage {...props} /></Suspense>;
}

function ExaminationsPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading examinations…" />}><LazyExaminationsPage {...props} /></Suspense>;
}

function ResourcesPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading your resources…" />}><LazyResourcesPage {...props} /></Suspense>;
}

function SettingsPageRoute(props) {
  return <Suspense fallback={<WorkspacePageLoading label="Loading your settings…" />}><LazySettingsPage {...props} /></Suspense>;
}

const sections = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'planner', label: 'Study Planner', icon: CalendarDays },
  { id: 'subjects', label: 'My Subjects', icon: BookOpen },
  { id: 'tasks', label: 'My Tasks', icon: Check },
  { id: 'study-mode', label: 'Study Mode', icon: Clock3 },
  { id: 'analytics', label: 'Analytics', icon: TrendingUp },
  { id: 'revision', label: 'Revision', icon: BookMarked },
  { id: 'examinations', label: 'Examinations', icon: GraduationCap },
  { id: 'goals', label: 'Goals & habits', icon: Target },
  { id: 'resources', label: 'Resources', icon: Compass },
  { id: 'settings', label: 'Settings', icon: Command },
];

const descriptions = {
  planner: ['Study Planner', 'Plan study activities around your subjects, available time and deadlines.'],
  subjects: ['My Subjects', 'Keep your courses, study materials and progress together in one place.'],
  tasks: ['My Tasks', 'Track what you planned, record what you completed, and see what still needs attention.'],
  'study-mode': ['Study Mode', 'Settle into a focused session and give one subject your full attention.'],
  analytics: ['Analytics', 'Look back at your study habits and see the progress you are building.'],
  revision: ['Revision', 'Bring important topics back at the right time and make learning stick.'],
  examinations: ['Examinations', 'Keep exam dates, preparation and milestones on your radar.'],
  goals: ['Goals & habits', 'Choose meaningful targets, build a study rhythm and track your progress.'],
  resources: ['Resources', 'Gather the notes, links and materials that support your learning.'],
  settings: ['Settings', 'Make Egiye feel like your own space for learning.'],
};

const standalonePageTitles = {
  home: 'Egiye - Study Smarter',
  login: 'Sign in | Egiye',
  register: 'Create account | Egiye',
  'forgot-password': 'Reset password | Egiye',
  'verify-email': 'Verify email | Egiye',
  onboarding: 'Your learning profile | Egiye',
  privacy: 'Privacy Policy | Egiye',
  terms: 'Terms & Conditions | Egiye',
};

function getPageTitle(route) {
  if (standalonePageTitles[route]) return standalonePageTitles[route];
  const section = sections.find((item) => item.id === route);
  return `${section?.label || 'Dashboard'} | Egiye`;
}

function Logo({ light = false, href = '/' }) {
  return <a className={`brand ${light ? 'brand-light' : ''}`} href={href} aria-label={href === '/dashboard' ? 'Egiye dashboard' : 'Egiye home'}>
    <span className="brand-mark"><span /><span /><span /></span>
    <span className="brand-word">Egiye</span>
  </a>;
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const pageTitleRef = useRef('');
  const [locationSearch, setLocationSearch] = useState(window.location.search);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState([DEFAULT_WORKSPACE]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(DEFAULT_WORKSPACE.id);
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceCreateOpen, setWorkspaceCreateOpen] = useState(false);
  const [workspaceCreateBusy, setWorkspaceCreateBusy] = useState(false);
  const [workspaceCreateError, setWorkspaceCreateError] = useState('');
  const noticeWrapRef = useRef(null);
  const profileMenuWrapRef = useRef(null);
  const profileMenuTriggerRef = useRef(null);
  const workspaceMenuWrapRef = useRef(null);
  const workspaceMenuTriggerRef = useRef(null);
  const browserFiredRef = useRef({ uid: '', ids: new Set() });
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [notificationPreferences, setNotificationPreferences] = useState({ ...defaultNotificationPreferences });
  const [notificationPreferencesReady, setNotificationPreferencesReady] = useState(false);
  const [notificationDataReady, setNotificationDataReady] = useState(false);
  const [notificationPlans, setNotificationPlans] = useState([]);
  const [planCountSource, setPlanCountSource] = useState(null);
  const [notificationExams, setNotificationExams] = useState([]);
  const [examCountSource, setExamCountSource] = useState(null);
  const [revisionBadgeData, setRevisionBadgeData] = useState({ records: [], cards: [], decks: [] });
  const [revisionCountSource, setRevisionCountSource] = useState(null);
  const [notificationNow, setNotificationNow] = useState(Date.now());
  const [readNotificationIds, setReadNotificationIds] = useState(() => new Set());
  const notificationItems = useMemo(() => createNotificationFeed({ plans: notificationPlans, exams: notificationExams, preferences: notificationPreferences, now: new Date(notificationNow) }), [notificationPlans, notificationExams, notificationPreferences, notificationNow]);
  const unreadCount = notificationItems.reduce((count, item) => count + (readNotificationIds.has(item.id) ? 0 : 1), 0);
  const todayKey = dateKey(new Date(notificationNow));
  const openTaskCount = notificationPlans.filter(isTaskOpen).length;
  const todayPlanCount = countOpenPlansForDate(notificationPlans, todayKey);
  const upcomingExamCount = countUpcomingExams(notificationExams, todayKey);
  const dueRevisionCount = countDueRevisionItems(revisionBadgeData, todayKey);
  const planCountReady = planCountSource?.uid === user?.uid && planCountSource?.workspaceId === activeWorkspaceId;
  const examCountReady = examCountSource?.uid === user?.uid && examCountSource?.workspaceId === activeWorkspaceId;
  const revisionCountReady = revisionCountSource?.uid === user?.uid && revisionCountSource?.workspaceId === activeWorkspaceId;

  useEffect(() => {
    const change = () => {
      const nextRoute = readRoute();
      setRoute(nextRoute);
      setLocationSearch(window.location.search);
      setMobileOpen(false);
      setNoticeOpen(false);
      setProfileMenuOpen(false);
      setWorkspaceMenuOpen(false);
      if (nextRoute !== 'verify-email') {
        setAuthError('');
        setAuthSuccess('');
      }
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', change);
    document.addEventListener('click', handleAppLinkClick);
    return () => {
      window.removeEventListener('popstate', change);
      document.removeEventListener('click', handleAppLinkClick);
    };
  }, []);

  useEffect(() => {
    const title = getPageTitle(route);
    pageTitleRef.current = title;
    document.title = title;
  }, [route]);

  useEffect(() => {
    if (route !== 'login' || !firebaseConfigured) return undefined;
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(() => { import('./onboardingStore.js').catch(() => {}); }, { timeout: 1200 });
      return () => window.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(() => { import('./onboardingStore.js').catch(() => {}); }, 400);
    return () => window.clearTimeout(timer);
  }, [route]);

  useEffect(() => {
    if (!firebaseConfigured || !auth) {
      setAuthReady(true);
      setProfileReady(true);
      return undefined;
    }
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setProfileError('');
      if (!nextUser) {
        setProfile(null);
        setProfileReady(true);
        setWorkspaces([DEFAULT_WORKSPACE]);
        setActiveWorkspaceId(DEFAULT_WORKSPACE.id);
        setWorkspaceError('');
        return;
      }
      setProfileReady(false);
      import('./onboardingStore.js').then(({ loadUserOnboarding }) => loadUserOnboarding(nextUser.uid)).then((saved) => {
        if (auth.currentUser?.uid !== nextUser.uid) return;
        setProfile(saved);
        setProfileReady(true);
      }).catch((error) => {
        if (auth.currentUser?.uid !== nextUser.uid) return;
        setProfileError(profileLoadError(error));
        setProfileReady(true);
      });
    }, () => { setAuthReady(true); setWorkspaces([DEFAULT_WORKSPACE]); setActiveWorkspaceId(DEFAULT_WORKSPACE.id); });
  }, []);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      setWorkspaces([DEFAULT_WORKSPACE]);
      setActiveWorkspaceId(DEFAULT_WORKSPACE.id);
      return undefined;
    }
    let active = true;
    const savedId = readSavedWorkspaceId(uid);
    activateWorkspace(uid, savedId);
    setActiveWorkspaceId(savedId);
    let stop = () => {};
    import('./workspaceStore.js').then(({ subscribeWorkspaces }) => {
      if (!active) return;
      stop = subscribeWorkspaces(uid, (items) => {
        if (!active) return;
        const selectedId = resolveWorkspaceId(items, getActiveWorkspaceId(uid));
        setWorkspaces(items);
        activateWorkspace(uid, selectedId);
        setActiveWorkspaceId(selectedId);
        setWorkspaceError('');
      }, (error) => {
        if (!active) return;
        setWorkspaces([DEFAULT_WORKSPACE]);
        activateWorkspace(uid, DEFAULT_WORKSPACE.id);
        setActiveWorkspaceId(DEFAULT_WORKSPACE.id);
        setWorkspaceError(error?.code === 'permission-denied'
          ? 'Firestore rules need workspace access before additional spaces can be used.'
          : 'Your workspace list could not be loaded. The Study space is still available.');
      });
    }).catch(() => {
      if (!active) return;
      setWorkspaces([DEFAULT_WORKSPACE]);
      activateWorkspace(uid, DEFAULT_WORKSPACE.id);
      setActiveWorkspaceId(DEFAULT_WORKSPACE.id);
      setWorkspaceError('Your workspace list could not be loaded. The Study space is still available.');
    });
    return () => { active = false; stop(); };
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setNotificationPreferences({ ...defaultNotificationPreferences });
      setNotificationPreferencesReady(true);
      setNotificationDataReady(true);
      setNotificationPlans([]);
      setPlanCountSource(null);
      setNotificationExams([]);
      setExamCountSource(null);
      setReadNotificationIds(new Set());
      return undefined;
    }
    const uid = user.uid;
    let active = true;
    let stopPlans = () => {};
    let stopExams = () => {};
    setNotificationPreferences({ ...defaultNotificationPreferences });
    setNotificationPreferencesReady(false);
    setNotificationDataReady(false);
    setNotificationPlans([]);
    setPlanCountSource(null);
    setNotificationExams([]);
    setExamCountSource(null);
    setReadNotificationIds(loadReadNotificationIds(uid, activeWorkspaceId));
    import('./settingsStore.js').then(({ loadNotificationPreferences }) => loadNotificationPreferences(uid)).then((value) => {
      if (active) setNotificationPreferences(value);
    }).catch(() => {
      if (active) setNotificationPreferences({ ...defaultNotificationPreferences });
    }).finally(() => {
      if (active) setNotificationPreferencesReady(true);
    });
    let plansReady = false;
    let examsReady = false;
    const markDataReady = () => { if (plansReady && examsReady && active) setNotificationDataReady(true); };
    Promise.all([import('./studyPlanStore.js'), import('./examStore.js')]).then(([planStore, examStore]) => {
      if (!active) return;
      stopPlans = planStore.subscribeStudyPlans(uid, (items) => {
        if (!active) return;
        setNotificationPlans(items);
        setPlanCountSource({ uid, workspaceId: activeWorkspaceId });
        plansReady = true;
        markDataReady();
      }, () => {
        if (!active) return;
        setPlanCountSource(null);
        plansReady = true;
        markDataReady();
      });
      stopExams = examStore.subscribeExams(uid, (items) => {
        if (!active) return;
        setNotificationExams(items);
        setExamCountSource({ uid, workspaceId: activeWorkspaceId });
        examsReady = true;
        markDataReady();
      }, () => {
        if (!active) return;
        setExamCountSource(null);
        examsReady = true;
        markDataReady();
      });
    }).catch(() => { if (active) setNotificationDataReady(true); });
    return () => { active = false; stopPlans(); stopExams(); };
  }, [user?.uid, activeWorkspaceId]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      setRevisionBadgeData({ records: [], cards: [], decks: [] });
      setRevisionCountSource(null);
      return undefined;
    }
    let active = true;
    let failed = false;
    const loaded = new Set();
    let stops = [];
    const markLoaded = (key) => {
      loaded.add(key);
      if (active && !failed && loaded.size === 3) setRevisionCountSource({ uid, workspaceId: activeWorkspaceId });
    };
    const onError = () => {
      if (!active) return;
      failed = true;
      setRevisionCountSource(null);
    };
    setRevisionBadgeData({ records: [], cards: [], decks: [] });
    setRevisionCountSource(null);
    import('./revisionStore.js').then((store) => {
      if (!active) return;
      stops = [
        store.subscribeRevisionRecords(uid, (items) => {
          if (!active) return;
          setRevisionBadgeData((current) => ({ ...current, records: items }));
          markLoaded('records');
        }, onError),
        store.subscribeFlashcards(uid, (items) => {
          if (!active) return;
          setRevisionBadgeData((current) => ({ ...current, cards: items }));
          markLoaded('cards');
        }, onError),
        store.subscribeFlashcardDecks(uid, (items) => {
          if (!active) return;
          setRevisionBadgeData((current) => ({ ...current, decks: items }));
          markLoaded('decks');
        }, onError),
      ];
    }).catch(onError);
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user?.uid, activeWorkspaceId]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    const timer = window.setInterval(() => setNotificationNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [user?.uid]);

  useEffect(() => {
    if (!noticeOpen) return undefined;
    const onPointerDown = (event) => { if (!noticeWrapRef.current?.contains(event.target)) setNoticeOpen(false); };
    const onKeyDown = (event) => { if (event.key === 'Escape') setNoticeOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, [noticeOpen]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!profileMenuWrapRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        profileMenuTriggerRef.current?.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = [...(profileMenuWrapRef.current?.querySelectorAll('[role="menuitem"]') || [])];
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0
        : event.key === 'End' ? items.length - 1
          : event.key === 'ArrowDown' ? (current + 1) % items.length
            : current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      items[next].focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!workspaceMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!workspaceMenuWrapRef.current?.contains(event.target)) setWorkspaceMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setWorkspaceMenuOpen(false);
        workspaceMenuTriggerRef.current?.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = [...(workspaceMenuWrapRef.current?.querySelectorAll('[role="menuitemradio"], [role="menuitem"]') || [])];
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0
        : event.key === 'End' ? items.length - 1
          : event.key === 'ArrowDown' ? (current + 1) % items.length
            : current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      items[next].focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [workspaceMenuOpen]);

  useEffect(() => {
    if (!user?.uid || !notificationPreferences.browserNotifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return undefined;
    const fired = getBrowserFiredIds(browserFiredRef, user.uid, activeWorkspaceId);
    const check = () => {
      const current = new Date();
      getBrowserNotificationCandidates({ plans: notificationPlans, exams: notificationExams, preferences: notificationPreferences, now: current }).forEach((item) => {
        if (fired.has(item.id)) return;
        try {
          new Notification(item.title, { body: item.body, tag: `egiye-${activeWorkspaceId}-${item.id}` });
          fired.add(item.id);
          persistBrowserFiredIds(user.uid, activeWorkspaceId, fired);
        } catch { /* In-app notifications remain available if the browser blocks a desktop alert. */ }
      });
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => window.clearInterval(timer);
  }, [activeWorkspaceId, browserFiredRef, notificationExams, notificationPlans, notificationPreferences, user?.uid]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    let active = true;
    let currentSession = null;
    let notifiedSessionId = '';
    const notifiedSessions = getBrowserFiredIds(browserFiredRef, user.uid, activeWorkspaceId);
    let stopSession = () => {};
    import('./studySessionStore.js').then(({ subscribeCurrentStudySession }) => {
      if (active) stopSession = subscribeCurrentStudySession(user.uid, (item) => {
        if (notifiedSessionId && (!item || item.id !== notifiedSessionId)) document.title = pageTitleRef.current;
        currentSession = item;
      }, () => {});
    }).catch(() => {});
    const interval = window.setInterval(() => {
      if (!currentSession || currentSession.status !== 'active' || currentSession.timerMode !== 'countdown' || notifiedSessionId === currentSession.id) return;
      if (sessionTimerValue(currentSession, Date.now()) > 0) return;
      notifiedSessionId = currentSession.id;
      document.title = 'Countdown complete · Egiye';
      if (notificationPreferences.browserNotifications && notificationPreferences.studyReminders && typeof Notification !== 'undefined' && Notification.permission === 'granted' && !notifiedSessions.has(`session:${currentSession.id}`)) {
        try {
          new Notification('Study duration complete', { body: 'Your countdown ended. You can continue studying or save this session.' });
          notifiedSessions.add(`session:${currentSession.id}`);
          persistBrowserFiredIds(user.uid, activeWorkspaceId, notifiedSessions);
        } catch { /* Study Mode shows the in-app timer state. */ }
      }
    }, 1000);
    return () => { active = false; window.clearInterval(interval); stopSession(); if (document.title === 'Countdown complete · Egiye') document.title = pageTitleRef.current; };
  }, [activeWorkspaceId, browserFiredRef, notificationPreferences.browserNotifications, notificationPreferences.studyReminders, user?.uid]);

  const retryProfileLoad = async () => {
    if (!user || !auth) return;
    const retryingUid = user.uid;
    setProfileError('');
    setProfileReady(false);
    try {
      const { loadUserOnboarding, reconnectFirestore } = await import('./onboardingStore.js');
      await reconnectFirestore();
      const saved = await loadUserOnboarding(retryingUid);
      if (auth.currentUser?.uid !== retryingUid) return;
      setProfile(saved);
    } catch (error) {
      if (auth.currentUser?.uid !== retryingUid) return;
      setProfileError(profileLoadError(error));
    } finally {
      if (auth.currentUser?.uid === retryingUid) setProfileReady(true);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    const isHomeRoute = route === 'home';
    const isPrivateRoute = sections.some((section) => section.id === route);
    const isOnboardingRoute = route === 'onboarding';
    if (!isPrivateRoute && !isOnboardingRoute && route !== 'verify-email' && !isHomeRoute) return;
    if (!user) {
      if (isHomeRoute) return;
      navigate(`/login?next=${encodeURIComponent(isPrivateRoute ? route : 'dashboard')}`);
      return;
    }
    if (!user.emailVerified) {
      if (route !== 'verify-email') navigate('/verify-email');
      return;
    }
    if (!profileReady || profileError) return;
    if (isHomeRoute) {
      navigate(profile?.completed ? '/dashboard' : '/onboarding');
      return;
    }
    if (route === 'verify-email') {
      navigate(profile?.completed ? '/dashboard' : '/onboarding');
      return;
    }
    const onboardingQuery = new URLSearchParams(window.location.search);
    const editing = onboardingQuery.get('edit') === '1';
    const showingCompletion = onboardingQuery.get('complete') === '1';
    if (!profile?.completed && !isOnboardingRoute) navigate('/onboarding');
    else if (profile?.completed && isOnboardingRoute && !editing && !showingCompletion) navigate('/dashboard');
  }, [authReady, profile, profileError, profileReady, route, user]);

  const handleLogin = async ({ email, password, rememberMe }) => {
    setAuthError(''); setAuthSuccess(''); setAuthBusy(true);
    try {
      if (!auth) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* values to .env.local and restart the app.');
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(credential.user);
      if (!credential.user.emailVerified) {
        navigate('/verify-email');
        return;
      }
      navigate(`/${getNextRoute()}`);
    } catch (error) {
      setAuthError(authErrorText(error));
    } finally { setAuthBusy(false); }
  };

  const handleRegister = async ({ fullName, email, password }) => {
    setAuthError(''); setAuthSuccess(''); setAuthBusy(true);
    let accountCreated = false;
    try {
      if (!auth) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* values to .env.local and restart the app.');
      await setPersistence(auth, browserLocalPersistence);
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      accountCreated = true;
      await updateProfile(credential.user, { displayName: fullName.trim() });
      setUser(credential.user);
      await sendEmailVerification(credential.user, { url: `${window.location.origin}/verify-email` });
      navigate('/verify-email');
    } catch (error) {
      if (accountCreated && auth.currentUser && !auth.currentUser.emailVerified) {
        setUser(auth.currentUser);
        setAuthError(`Your account was created, but the verification email could not be sent. ${authErrorText(error)}`);
        navigate('/verify-email');
      } else setAuthError(authErrorText(error));
    } finally { setAuthBusy(false); }
  };

  const handleForgotPassword = async ({ email }) => {
    setAuthError(''); setAuthSuccess(''); setAuthBusy(true);
    try {
      if (!auth) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* values to .env.local and restart the app.');
      await sendPasswordResetEmail(auth, email.trim(), { url: `${window.location.origin}/login?reset=success` });
      setAuthSuccess('If an account exists for that email, a password reset link is on its way. Check your inbox and spam folder.');
    } catch (error) {
      if (error?.code === 'auth/user-not-found') setAuthSuccess('If an account exists for that email, a password reset link is on its way. Check your inbox and spam folder.');
      else setAuthError(authErrorText(error));
    } finally { setAuthBusy(false); }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(''); setAuthSuccess(''); setAuthBusy(true);
    try {
      if (!auth || !googleProvider) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* values to .env.local and restart the app.');
      await setPersistence(auth, browserLocalPersistence);
      const credential = await signInWithPopup(auth, googleProvider);
      setUser(credential.user);
      navigate(`/${getNextRoute()}`);
    } catch (error) { setAuthError(authErrorText(error)); }
    finally { setAuthBusy(false); }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    await signOut(auth);
    setUser(null);
    navigate('/');
  };

  const resendVerification = async () => {
    setAuthError(''); setAuthSuccess(''); setAuthBusy(true);
    try {
      await sendEmailVerification(user, { url: `${window.location.origin}/verify-email` });
      setAuthSuccess('A fresh verification link has been sent.');
    } catch (error) { setAuthError(authErrorText(error)); }
    finally { setAuthBusy(false); }
  };

  const checkVerification = async () => {
    setAuthError(''); setAuthBusy(true);
    try {
      await reload(user);
      if (auth.currentUser?.emailVerified) {
        setUser(auth.currentUser);
        navigate('/dashboard');
      } else setAuthError('Your email is not verified yet. Open the link we sent, then try again.');
    } catch (error) { setAuthError(authErrorText(error)); }
    finally { setAuthBusy(false); }
  };

  const handleSaveOnboarding = async (draft, completed = false) => {
    if (!user) throw new Error('Your session ended. Sign in again to save your setup.');
    const { saveUserOnboarding } = await import('./onboardingStore.js');
    const saved = await saveUserOnboarding(user.uid, user, draft, completed);
    setProfile(saved);
    setProfileError('');
    return saved;
  };

  const markNotificationRead = (id) => {
    setReadNotificationIds((current) => {
      const next = new Set(current);
      next.add(id);
      if (user?.uid) saveReadNotificationIds(user.uid, next, activeWorkspaceId);
      return next;
    });
  };

  const markAllNotificationsRead = () => {
    const next = new Set(notificationItems.map((item) => item.id));
    setReadNotificationIds(next);
    if (user?.uid) saveReadNotificationIds(user.uid, next, activeWorkspaceId);
  };

  const selectWorkspace = (workspaceId) => {
    if (!user?.uid || !workspaces.some((item) => item.id === workspaceId)) return;
    activateWorkspace(user.uid, workspaceId);
    setActiveWorkspaceId(workspaceId);
    setReadNotificationIds(loadReadNotificationIds(user.uid, workspaceId));
    setWorkspaceMenuOpen(false);
  };

  const handleCreateWorkspace = async (name) => {
    if (!user?.uid) return;
    const normalizedName = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 48);
    if (workspaces.some((item) => item.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase())) {
      setWorkspaceCreateError('Choose a name that is different from your other workspaces.');
      return;
    }
    setWorkspaceCreateBusy(true);
    setWorkspaceCreateError('');
    try {
      const { createWorkspace } = await import('./workspaceStore.js');
      const saved = await createWorkspace(user.uid, name);
      setWorkspaces((current) => [
        ...current.filter((item) => item.id !== saved.id),
        saved,
      ].sort((a, b) => a.isDefault ? -1 : b.isDefault ? 1 : String(a.name).localeCompare(String(b.name))));
      activateWorkspace(user.uid, saved.id);
      setActiveWorkspaceId(saved.id);
      setReadNotificationIds(loadReadNotificationIds(user.uid, saved.id));
      setWorkspaceCreateOpen(false);
      setWorkspaceMenuOpen(false);
    } catch (error) {
      setWorkspaceCreateError(error?.code === 'permission-denied'
        ? 'Firestore rules need workspace access before another space can be created.'
        : error?.message || 'The workspace could not be created. Try again.');
    } finally { setWorkspaceCreateBusy(false); }
  };

  const workspaceRoute = sections.some((section) => section.id === route);
  const activeWorkspace = workspaces.find((item) => item.id === activeWorkspaceId) || DEFAULT_WORKSPACE;
  if ((!authReady || (user && !profileReady && route !== 'verify-email')) && !['privacy', 'terms'].includes(route)) return <AuthLoading user={user} />;
  if (route === 'home' && user) {
    if (user.emailVerified && profileError) return <ProfileUnavailable error={profileError} onRetry={retryProfileLoad} onSignOut={handleSignOut} logoHref="/dashboard" />;
    return <AuthLoading user={user} />;
  }
  // Keep workspace content out of the render tree while the hash redirect runs.
  // The redirect effect alone would allow a brief private-page flash on direct visits.
  if ((workspaceRoute || route === 'onboarding') && (!user || !user.emailVerified)) return <AuthLoading />;
  if (workspaceRoute && !profileError && !profile?.completed) return <AuthLoading />;
  if (route === 'login' || route === 'register' || route === 'forgot-password') {
    return <FirebaseAuthPage mode={route} configured={firebaseConfigured} loading={authBusy} error={authError} success={authSuccess} onSubmit={route === 'login' ? handleLogin : route === 'register' ? handleRegister : handleForgotPassword} onGoogle={handleGoogleSignIn} logoHref={user ? '/dashboard' : '/'} />;
  }
  if (route === 'verify-email') return <VerificationPage user={user} configured={firebaseConfigured} loading={authBusy} error={authError} success={authSuccess} onResend={resendVerification} onCheck={checkVerification} onSignOut={handleSignOut} logoHref={user ? '/dashboard' : '/'} />;
  if (route === 'onboarding') {
    if (profileError) return <ProfileUnavailable error={profileError} onRetry={retryProfileLoad} onSignOut={handleSignOut} logoHref={user ? '/dashboard' : '/'} />;
    return <OnboardingWizard user={user} initialProfile={profile} editing={new URLSearchParams(window.location.search).get('edit') === '1'} completionView={new URLSearchParams(window.location.search).get('complete') === '1'} onSave={handleSaveOnboarding} onExit={() => { navigate(profile?.completed ? '/dashboard' : '/'); }} onSignOut={handleSignOut} />;
  }
  if (workspaceRoute && user && profileError) return <ProfileUnavailable error={profileError} onRetry={retryProfileLoad} onSignOut={handleSignOut} logoHref="/dashboard" />;
  if (route === 'privacy' || route === 'terms') return <LegalPage type={route} logoHref={user ? '/dashboard' : '/'} />;
  if (route === 'home') return <LandingPage logoHref={user ? '/dashboard' : '/'} />;

  const active = sections.find((item) => item.id === route) || sections[0];
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  return <div className="app-shell">
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-head"><Logo href="/dashboard" /><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={19} /></button></div>
      <div className="workspace-menu-wrap" ref={workspaceMenuWrapRef}>
        <button ref={workspaceMenuTriggerRef} type="button" className={`workspace-switch ${workspaceMenuOpen ? 'workspace-switch-open' : ''}`} aria-label={`Current workspace: ${activeWorkspace.name}`} aria-haspopup="menu" aria-expanded={workspaceMenuOpen} aria-controls="workspace-menu" onClick={() => { setProfileMenuOpen(false); setWorkspaceMenuOpen((open) => !open); }}>
          <span className="workspace-icon">{activeWorkspace.name.slice(0, 1).toUpperCase()}</span><span><strong>{activeWorkspace.name}</strong><small>Personal workspace</small></span><ChevronDown size={15} />
        </button>
        {workspaceMenuOpen && <div className="workspace-menu" id="workspace-menu" role="menu" aria-label="Your personal workspaces">
          <div className="workspace-menu-heading">Your personal workspaces</div>
          {workspaceError && <p className="workspace-menu-error" role="status">{workspaceError}</p>}
          <div className="workspace-menu-list">{workspaces.map((item) => <button key={item.id} type="button" role="menuitemradio" aria-checked={item.id === activeWorkspaceId} className={item.id === activeWorkspaceId ? 'workspace-menu-selected' : ''} onClick={() => selectWorkspace(item.id)}>
            <span className="workspace-menu-icon">{item.name.slice(0, 1).toUpperCase()}</span><span>{item.name}</span>{item.id === activeWorkspaceId && <Check size={15} aria-hidden="true" />}
          </button>)}</div>
          <button type="button" className="workspace-menu-create" role="menuitem" onClick={() => { setWorkspaceMenuOpen(false); setWorkspaceCreateError(''); setWorkspaceCreateOpen(true); }}><Plus size={16} /> Create another workspace</button>
        </div>}
      </div>
      <div className="nav-caption">YOUR SPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {sections.map(({ id, label, icon: Icon }) => <a key={id} href={`/${id}`} onMouseEnter={() => prefetchRouteChunk(id)} onFocus={() => prefetchRouteChunk(id)} onClick={() => setMobileOpen(false)} className={`nav-link ${route === id ? 'nav-active' : ''}`} aria-current={route === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === 'planner' && planCountReady && todayPlanCount > 0 && <span className="nav-count" title={`${todayPlanCount} open plan${todayPlanCount === 1 ? '' : 's'} today`}>{todayPlanCount}</span>}{id === 'tasks' && planCountReady && openTaskCount > 0 && <span className="nav-count" title={`${openTaskCount} open task${openTaskCount === 1 ? '' : 's'}`}>{openTaskCount}</span>}{id === 'examinations' && examCountReady && upcomingExamCount > 0 && <span className="nav-count" title={`${upcomingExamCount} upcoming examination${upcomingExamCount === 1 ? '' : 's'}`}>{upcomingExamCount}</span>}{id === 'revision' && revisionCountReady && dueRevisionCount > 0 && <span className="nav-count" title={`${dueRevisionCount} due revision item${dueRevisionCount === 1 ? '' : 's'}`}>{dueRevisionCount}</span>}
        </a>)}
      </nav>
      <div className="sidebar-bottom"><div className="profile-row"><span className="avatar">{userInitials(user)}</span><span className="profile-name"><strong title={user?.displayName || user?.email || 'Student'}>{user?.displayName || user?.email || 'Student'}</strong><small title={user?.email || 'Student account'}>{user?.email || 'Student account'}</small></span><button className="profile-signout" aria-label="Log out" title="Log out" onClick={handleSignOut}><LogOut size={16} /></button></div>
      </div>
    </aside>

    <div className="main-frame">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button><div className="crumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{active.label}</strong></div></div>
        <div className="topbar-right"><span className="top-date">{date}</span><div className="notice-wrap" ref={noticeWrapRef}><button className={`icon-button notification-button ${noticeOpen ? 'notice-active' : ''}`} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={noticeOpen} aria-controls="notification-popover" onClick={() => { setProfileMenuOpen(false); setNoticeOpen((open) => !open); }}><Bell size={19} />{unreadCount > 0 && <i aria-hidden="true" />}</button>
          {noticeOpen && <div className="notice-popover" id="notification-popover" role="dialog" aria-label="Notifications"><div className="notice-heading"><div><strong>Notifications</strong><span>{unreadCount} unread</span></div>{unreadCount > 0 && <button type="button" onClick={markAllNotificationsRead}>Mark all read</button>}</div>
            {notificationItems.length ? <div className="notice-list">{notificationItems.map((item) => { const read = readNotificationIds.has(item.id); const Icon = item.kind === 'exam' ? GraduationCap : item.kind === 'deadline' ? Check : CalendarDays; return <a key={item.id} href={item.href} className={`notice-item ${read ? 'notice-read' : ''}`} onClick={() => markNotificationRead(item.id)}><span className={`notice-item-icon notice-${item.kind}`}><Icon size={15} /></span><span className="notice-item-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>{!read && <i aria-label="Unread" />}</a>; })}</div> : <div className="notice-empty"><span><Bell size={17} /></span><strong>{!notificationPreferencesReady || !notificationDataReady ? 'Loading notifications' : ['studyReminders', 'deadlineReminders', 'examReminders'].some((key) => notificationPreferences[key]) ? 'You’re all caught up' : 'Reminders are paused'}</strong><small>{!notificationPreferencesReady || !notificationDataReady ? 'Checking your saved reminders.' : ['studyReminders', 'deadlineReminders', 'examReminders'].some((key) => notificationPreferences[key]) ? 'Upcoming study activities, deadlines, and exams will appear here.' : 'Turn on the reminders you want in Settings.'}</small></div>}
            <a className="notice-settings-link" href="/settings?section=notifications">Manage notification settings <ArrowRight size={13} /></a></div>}</div>
          <div className="profile-menu-wrap" ref={profileMenuWrapRef}>
            <button ref={profileMenuTriggerRef} type="button" className={`top-profile profile-menu-trigger ${profileMenuOpen ? 'profile-menu-active' : ''}`} aria-label="Open account menu" aria-haspopup="menu" aria-expanded={profileMenuOpen} aria-controls="account-menu" onClick={() => { setNoticeOpen(false); setProfileMenuOpen((open) => !open); }}>
              <span className="avatar avatar-small">{userInitials(user)}</span><ChevronDown size={14} />
            </button>
            {profileMenuOpen && <div className="account-menu" id="account-menu" role="menu" aria-label="Account options">
              <div className="account-menu-heading" role="group" aria-label="Signed-in account"><strong>{user?.displayName || 'Your account'}</strong><span>{user?.email || 'Signed-in account'}</span></div>
              <a href="/onboarding?edit=1" role="menuitem" onClick={() => setProfileMenuOpen(false)}><UserRound size={16} /> Profile &amp; preferences</a>
              <a href="/settings" role="menuitem" onClick={() => setProfileMenuOpen(false)}><Settings size={16} /> Settings</a>
              <div className="account-menu-divider" role="separator" />
              <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); handleSignOut(); }}><LogOut size={16} /> Sign out</button>
            </div>}
          </div></div>
      </header>
      <main className="app-content" key={`${user?.uid || ''}:${activeWorkspaceId}:${locationSearch}`}>{route === 'dashboard' ? <Dashboard user={user} profile={profile} /> : route === 'planner' ? <PlannerPageRoute user={user} profile={profile} /> : route === 'goals' ? <GoalsHabitsPage user={user} initialTab="goals" /> : route === 'revision' ? <RevisionPageRoute user={user} /> : route === 'examinations' ? <ExaminationsPageRoute user={user} profile={profile} /> : route === 'resources' ? <ResourcesPageRoute user={user} subjectId={new URLSearchParams(locationSearch).get('subject') || ''} chapterId={new URLSearchParams(locationSearch).get('chapter') || ''} topicId={new URLSearchParams(locationSearch).get('topic') || ''} action={new URLSearchParams(locationSearch).get('action') || ''} folderId={new URLSearchParams(locationSearch).get('folder') || ''} /> : route === 'tasks' ? <TasksPageRoute user={user} selectedTaskId={new URLSearchParams(locationSearch).get('task') || ''} /> : route === 'study-mode' ? <StudyModePageRoute user={user} selectedTaskId={new URLSearchParams(locationSearch).get('task') || ''} /> : route === 'analytics' ? <Suspense fallback={<WorkspacePageLoading label="Loading your analytics…" />}><AnalyticsPage user={user} profile={profile} /></Suspense> : route === 'subjects' ? <SubjectsPageRoute user={user} subjectId={new URLSearchParams(locationSearch).get('subject')} chapterId={new URLSearchParams(locationSearch).get('chapter')} topicId={new URLSearchParams(locationSearch).get('topic')} /> : route === 'settings' ? <SettingsPageRoute user={user} profile={profile} notificationPreferences={notificationPreferences} preferencesReady={notificationPreferencesReady} onNotificationPreferencesChange={setNotificationPreferences} /> : <PlaceholderPage data={descriptions[active.id] || descriptions.planner} icon={active.icon} />}</main>
    </div>
    {workspaceCreateOpen && <WorkspaceCreateDialog busy={workspaceCreateBusy} error={workspaceCreateError} onClose={() => { if (!workspaceCreateBusy) setWorkspaceCreateOpen(false); }} onCreate={handleCreateWorkspace} />}
  </div>;
}

function readRoute() {
  if (window.location.hash.startsWith('#/')) {
    const legacyRoute = new URL(window.location.hash.slice(1), window.location.origin);
    window.history.replaceState({}, '', `${legacyRoute.pathname}${legacyRoute.search}`);
  }
  const value = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  if (value === 'habits') return 'goals';
  if (value === 'index.html') return 'home';
  return value || 'home';
}

function WorkspaceCreateDialog({ busy, error, onClose, onCreate }) {
  const [name, setName] = useState('');
  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);
  return <div className="workspace-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="workspace-dialog-title">
      <header><div><span className="eyebrow">PERSONAL SPACE</span><h2 id="workspace-dialog-title">Create a workspace</h2></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={18} /></button></header>
      <p>Keep a separate set of subjects, tasks, plans, and study history.</p>
      <form onSubmit={(event) => { event.preventDefault(); onCreate(name); }}>
        <label htmlFor="workspace-name"><span className="form-field-heading">Workspace name <span className="required-star">*</span></span></label>
        <input id="workspace-name" autoFocus required minLength="1" maxLength="48" value={name} onChange={(event) => setName(event.target.value)} placeholder="For example, Biology exam prep" />
        {error && <div className="workspace-dialog-error" role="alert">{error}</div>}
        <div className="workspace-dialog-actions"><button type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="workspace-dialog-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle size={15} className="auth-spinner" /> Creating…</> : <><Plus size={15} /> Create workspace</>}</button></div>
      </form>
    </section>
  </div>;
}

function getBrowserFiredIds(ref, uid, workspaceId = DEFAULT_WORKSPACE.id) {
  const scope = `${uid}:${workspaceId}`;
  if (ref.current.uid === scope) return ref.current.ids;
  const ids = new Set();
  const key = browserAlertStorageKey(uid, workspaceId);
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(stored)) stored.forEach((item) => { if (typeof item === 'string') ids.add(item); });
  } catch { /* Alerts remain deduplicated for this visit. */ }
  ref.current = { uid: scope, ids };
  return ids;
}

function persistBrowserFiredIds(uid, workspaceId, ids) {
  try { localStorage.setItem(browserAlertStorageKey(uid, workspaceId), JSON.stringify([...ids].slice(-300))); }
  catch { /* The in-memory set still prevents repeats for this visit. */ }
}

function browserAlertStorageKey(uid, workspaceId) {
  return workspaceId === DEFAULT_WORKSPACE.id
    ? `egiye-browser-alerts-${uid}`
    : `egiye-browser-alerts-${uid}-${workspaceId}`;
}

function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatStudyDuration(minutes) {
  const hours = Math.floor(Number(minutes || 0) / 60);
  const rest = Number(minutes || 0) % 60;
  return hours ? `${hours}h${rest ? ` ${rest}m` : ''}` : `${rest} min`;
}

function formatActualStudyTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds || 0)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes) return `${minutes}m`;
  return `${total}s`;
}

function formatClockTime(value = '00:00') {
  const [hours, minutes] = value.split(':').map(Number);
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(2020, 0, 1, hours, minutes));
}

function timestampMillis(value) {
  return typeof value?.toMillis === 'function' ? value.toMillis() : value ? new Date(value).getTime() : 0;
}

function formatShortDate(value) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : new Date();
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date);
}

function completedOnDate(plan, dateKey) {
  const value = plan.completedAt;
  if (value) {
    const completedAt = value?.toDate ? value.toDate() : new Date(value);
    if (!Number.isNaN(completedAt.getTime())) return localDateKey(completedAt) === dateKey;
  }
  return plan.scheduledDate === dateKey;
}

function getNextRoute() {
  const query = window.location.search;
  const requested = new URLSearchParams(query).get('next');
  return sections.some((section) => section.id === requested) ? requested : 'dashboard';
}

function userInitials(user) {
  const name = user?.displayName?.trim();
  if (!name) return (user?.email?.[0] || 'S').toUpperCase();
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function authErrorText(error) {
  const messages = {
    'auth/email-already-in-use': 'An account already uses this email. Try logging in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/invalid-login-credentials': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account was found for this email.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/too-many-requests': 'Too many attempts. Wait a little before trying again.',
    'auth/network-request-failed': 'The connection failed. Check your internet and try again.',
    'auth/operation-not-allowed': 'Email and password sign-in is not enabled in Firebase yet.',
    'auth/unauthorized-domain': 'This site domain is not authorised in Firebase Authentication settings.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before it finished.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow popups and try again.',
    'auth/invalid-action-code': 'This email link is invalid or has expired. Request a fresh link.',
    'auth/expired-action-code': 'This email link has expired. Request a fresh link.',
  };
  return messages[error?.code] || error?.message || 'Something went wrong. Please try again.';
}

function profileLoadError(error) {
  if (error?.code === 'unavailable' || /client is offline/i.test(error?.message || '')) {
    return 'Egiye couldn’t reach Cloud Firestore. Check your internet connection and try again. If this keeps happening, confirm Cloud Firestore is enabled for this Firebase project.';
  }
  if (error?.code === 'permission-denied') {
    return 'Firestore blocked access to your profile. Publish the Egiye Firestore rules and make sure signed-in users can access their own users/{uid} document.';
  }
  return error?.message || 'Egiye could not load your saved profile. Please try again.';
}

function AuthLoading({ user }) {
  return <main className="auth-loading"><span><LoaderCircle size={22} className="auth-spinner" /></span><p>{user ? 'Loading your learning workspace…' : 'Checking your session…'}</p></main>;
}

function LandingPage({ logoHref = '/' }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const steps = [
    { number: '01', type: 'plan', icon: CalendarDays, title: 'Plan', text: 'Organise your subjects, topics and study schedule into a week you can follow.' },
    { number: '02', type: 'study', icon: Clock3, title: 'Study', text: 'Give your planned activities focused time and keep your next step in view.' },
    { number: '03', type: 'track', icon: Check, title: 'Track', text: 'Record what you actually completed and build a clearer picture of your effort.' },
    { number: '04', type: 'improve', icon: TrendingUp, title: 'Improve', text: 'Notice patterns, find subjects that need attention and adjust your next plan.' },
  ];
  const capabilities = [
    { id: 'feature-planner', icon: CalendarDays, title: 'Smart Study Planner', text: 'Shape a realistic study schedule around your subjects, topics and available time.' },
    { id: 'feature-subjects', icon: BookOpen, title: 'Subject & Topic Management', text: 'Keep courses, topics and learning materials organised in one study space.' },
    { id: 'feature-tasks', icon: Check, title: 'Task Completion Tracking', text: 'Mark planned work complete and compare your intentions with what got done.' },
    { id: 'feature-timer', icon: Clock3, title: 'Focus Timer', text: 'Set aside dedicated time for a study activity and settle into a focused session.' },
    { id: 'feature-analytics', icon: TrendingUp, title: 'Study Analytics', text: 'Review study time, activity and subject progress to understand your habits.' },
    { id: 'feature-revision', icon: BookMarked, title: 'Revision Management', text: 'Keep important topics in rotation so revision has a place in your plan.' },
    { id: 'feature-exams', icon: GraduationCap, title: 'Examination Tracking', text: 'Keep upcoming exams and preparation milestones visible as dates approach.' },
    { id: 'feature-goals', icon: Target, title: 'Personal Goals', text: 'Set clear study targets and use small milestones to stay pointed forward.' },
    { id: 'feature-workspaces', icon: Layers3, title: 'Multiple Workspaces', text: 'Keep separate subjects, plans, and progress in dedicated study spaces.' },
  ];
  const navTo = (event, id) => {
    event.preventDefault();
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const linkTo = (id, label, className = '') => <a className={className} href="/" onClick={(event) => navTo(event, id)}>{label}</a>;

  return <div className="landing public-site" id="home">
    <header className="public-nav">
      <div className="public-nav-inner"><Logo href={logoHref} />
        <button className="public-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        <nav className={`public-links ${menuOpen ? 'public-links-open' : ''}`} aria-label="Public navigation">
          {linkTo('home', 'Home')}{linkTo('features', 'Features')}{linkTo('how-it-works', 'How It Works')}
          <a href="/login" onClick={() => setMenuOpen(false)}>Login</a>
          <a className="public-nav-cta" href="/register" onClick={() => setMenuOpen(false)}>Get Started Free <ArrowRight size={15} /></a>
        </nav>
      </div>
    </header>

    <main>
      <section className="public-hero" aria-labelledby="hero-heading">
        <div className="public-hero-copy"><div className="public-eyebrow"><span /> PLAN · STUDY · TRACK · IMPROVE</div>
          <h1 id="hero-heading">Plan your studies.<br />Move forward <em>with intent.</em></h1>
          <p>Egiye brings your subjects, study plans and completed work together—so you can see what you did, what’s next and where to focus.</p>
          <div className="public-hero-actions"><a className="primary-button" href="/register">Get Started Free <ArrowRight size={17} /></a>{linkTo('features', <>Explore Features <ArrowDownRight size={16} /></>, 'public-secondary-link')}</div>
          <div className="hero-principle"><span className="principle-mark"><Check size={14} /></span><span>Make your learning progress easier to see.</span></div>
        </div>
        <div className="public-hero-visual" aria-label="Illustrative Egiye dashboard preview">
          <div className="hero-visual-orbit orbit-back" /><div className="hero-visual-orbit orbit-front" />
          <div className="hero-dashboard-card"><div className="hero-dash-top"><span className="dash-brand-mini"><span className="tiny-mark"><i /><i /><i /></span>Egiye</span><span className="hero-demo-pill">SAMPLE PREVIEW</span></div>
            <div className="hero-dash-greeting"><div><span>YOUR STUDY SPACE</span><strong>A steady start to the day.</strong></div><span className="hero-dash-avatar">S</span></div>
            <div className="hero-dash-stats"><div><small>STUDY TIME</small><strong>2h 40m</strong><span>Today so far</span></div><div><small>COMPLETED</small><strong>3 <i>/ 5</i></strong><span>Planned activities</span></div></div>
            <div className="hero-dash-week"><div><div><span>WEEKLY PROGRESS</span><strong>4h 05m <small>of 6h goal</small></strong></div><div className="hero-week-ring"><span>68%</span></div></div><div className="hero-week-bars">{[35,55,42,68,49,80,58,91,65,76,50,84,59,97].map((height,index)=><i key={index} style={{height:`${height}%`}} />)}</div></div>
            <div className="hero-dash-next"><div><strong>Up next</strong><span>Today · sample activities</span></div><div className="hero-next-row"><i /><strong>Biology · Cell structure</strong><small>10:30</small></div><div className="hero-next-row"><i /><strong>Mathematics · Functions</strong><small>11:30</small></div></div>
          </div>
          <div className="hero-floating-note"><span><TrendingUp size={17} /></span><div><strong>Progress, in context</strong><small>Plan alongside what you complete</small></div></div>
        </div>
      </section>

      <section className="public-section steps-section" id="how-it-works" aria-labelledby="steps-heading">
        <div className="section-heading"><div><div className="public-eyebrow">A SIMPLE LEARNING LOOP</div><h2 id="steps-heading">A better routine, <em>step by step.</em></h2></div><p>Connect the work you plan with the work you complete, then use what you learn to plan the next week.</p></div>
        <div className="steps-grid">{steps.map(({ number, type, icon: Icon, title, text }) => <article className="step-card" key={number}><div className="step-card-head"><span className="step-number">{number}</span><span className="step-icon"><Icon size={18} /></span></div><StepIllustration type={type} /><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>

      <section className="public-section capabilities-section" id="features" aria-labelledby="features-heading">
        <div className="section-heading"><div><div className="public-eyebrow">YOUR LEARNING, IN ONE PLACE</div><h2 id="features-heading">Tools for the whole <em>study cycle.</em></h2></div><p>From organising a subject to reviewing your progress, Egiye is designed to make each part of studying easier to manage.</p></div>
        <div className="capability-grid">{capabilities.map((item, index) => <CapabilityCard key={item.id} item={item} index={index} />)}</div>
      </section>

      <section className="dashboard-showcase" id="dashboard-preview" aria-labelledby="preview-heading">
        <div className="showcase-copy"><div className="public-eyebrow">A LOOK INSIDE EGIYE</div><h2 id="preview-heading">See the plan.<br />See what <em>happened.</em></h2><p>Bring today’s study time, completed work, subject progress and upcoming activities into one calm view.</p><span className="illustrative-label"><span /> Illustrative dashboard preview</span><ul><li><Check size={15} /> Study hours and daily completion</li><li><Check size={15} /> Progress across your subjects</li><li><Check size={15} /> Weekly rhythm and what’s up next</li></ul></div>
        <DashboardShowcase />
      </section>

      <section className="public-section why-section" id="about" aria-labelledby="why-heading">
        <div className="why-visual"><div className="why-visual-top"><span className="why-symbol"><TrendingUp size={19} /></span><span>PLANNED & ACTUAL</span></div><div className="why-metric"><strong>3 <i>of</i> 4</strong><span>planned sessions completed</span></div><div className="why-compare"><span>PLANNED</span><div><i style={{width:'80%'}} /></div><strong>4</strong></div><div className="why-compare actual"><span>COMPLETED</span><div><i style={{width:'60%'}} /></div><strong>3</strong></div><div className="why-insight"><span><Sparkles size={14} /></span><p>Biology has had less study time this week.</p></div></div>
        <div className="why-copy"><div className="public-eyebrow">MORE THAN A CHECKLIST</div><h2 id="why-heading">Connect your <em>intention</em> to your effort.</h2><p>A to-do list can tell you what’s next. A calendar can show you when. Egiye is designed to bring your plan and your completed study together, so you can make more informed choices.</p><div className="why-benefits"><div><span>01</span><strong>Compare planned and completed study</strong></div><div><span>02</span><strong>Spot subjects that need more attention</strong></div><div><span>03</span><strong>Make learning progress measurable</strong></div><div><span>04</span><strong>Build consistency through small adjustments</strong></div></div></div>
      </section>

      <section className="public-final-cta"><div className="cta-decoration cta-decoration-one" /><div className="cta-decoration cta-decoration-two" /><div className="public-eyebrow">YOUR NEXT STEP STARTS HERE</div><h2>Make a plan.<br />Move forward <em>with purpose.</em></h2><p>Bring a little more direction to your study week.</p><a className="primary-button cta-light-button" href="/register">Get Started Free <ArrowRight size={17} /></a></section>
    </main>

    <footer className="public-footer">
      <div className="footer-main"><div className="footer-brand-column"><Logo href={logoHref} /><p>A clearer way to plan, study, track and improve—one step at a time.</p></div>
        <div className="footer-link-column"><strong>Explore</strong>{linkTo('home','Home')}{linkTo('features','Features')}{linkTo('how-it-works','How It Works')}</div>
        <div className="footer-link-column"><strong>Contact</strong><a href="mailto:ehtesamzunnuryn@gmail.com">ehtesamzunnuryn@gmail.com</a></div>
        <div className="footer-link-column"><strong>Legal</strong><a href="/privacy">Privacy Policy</a><a href="/terms">Terms &amp; Conditions</a></div>
      </div>
      <div className="footer-legal-notes"><div><span className="footer-copyright">© {new Date().getFullYear()} Egiye. All rights reserved.</span><span className="footer-tagline">Plan Smarter. Learn Better. Move Forward.</span></div></div>
    </footer>
  </div>;
}

function StepIllustration({ type }) {
  if (type === 'plan') return <div className="step-illustration plan-illustration"><div><i /><i /><i /><i /><i /><i /><i /></div><span><CalendarDays size={13} /> Biology · 45 min</span></div>;
  if (type === 'study') return <div className="step-illustration study-illustration"><span className="focus-orbit"><strong>25</strong><small>MIN</small></span><span className="focus-label"><i /> FOCUSED SESSION</span></div>;
  if (type === 'track') return <div className="step-illustration track-illustration"><span><i className="mini-check"><Check size={9} /></i><b>Review notes</b><em>Done</em></span><span><i className="mini-check"><Check size={9} /></i><b>Practice questions</b><em>Done</em></span><div><i /></div></div>;
  return <div className="step-illustration improve-illustration"><span><b>Biology</b><i><em style={{width:'72%'}} /></i><small>72%</small></span><span><b>Maths</b><i><em style={{width:'48%'}} /></i><small>48%</small></span><div><TrendingUp size={15} /> A clearer next step</div></div>;
}

function CapabilityCard({ item, index }) {
  const Icon = item.icon;
  return <article className="capability-card" id={item.id}><span className="capability-icon"><Icon size={19} strokeWidth={1.7} /></span><span className="capability-number">{String(index + 1).padStart(2,'0')}</span><h3>{item.title}</h3><p>{item.text}</p></article>;
}

function DashboardShowcase() {
  return <div className="showcase-frame"><div className="showcase-topbar"><span className="dash-brand-mini"><span className="tiny-mark"><i /><i /><i /></span>Egiye</span><span className="showcase-breadcrumb">Workspace <i>/</i> Dashboard</span><span className="showcase-user">S</span></div><div className="showcase-content"><div className="showcase-greeting"><div><span>MONDAY · SAMPLE DAY</span><strong>Good morning, Sam <i>✳</i></strong></div><span className="showcase-sample-tag">SAMPLE DATA</span></div>
    <div className="showcase-stats"><div><small>STUDY TIME</small><strong>2h 40m</strong><span>Today</span></div><div><small>TASKS DONE</small><strong>3 of 5</strong><span>2 remaining</span></div><div><small>WEEKLY GOAL</small><strong>68%</strong><span>4h 05m of 6h</span></div></div>
    <div className="showcase-panels"><div className="showcase-panel weekly"><div className="showcase-panel-heading"><strong>Weekly performance</strong><span>Sample week</span></div><div className="showcase-chart"><div className="showcase-chart-lines"><i /><i /><i /><i /></div><div className="showcase-chart-bars">{[36,53,44,67,49,76,55,85,62,71,48,90,61,80,54,94,69].map((height,index)=><i key={index} style={{height:`${height}%`}} />)}</div></div><div className="showcase-chart-labels"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div><div className="showcase-subjects"><span><b>Biology</b><i><em style={{width:'76%'}} /></i><small>76%</small></span><span><b>Mathematics</b><i><em style={{width:'54%'}} /></i><small>54%</small></span></div></div>
      <div className="showcase-panel upcoming"><div className="showcase-panel-heading"><strong>Coming up</strong><span>Today</span></div><div className="showcase-activity"><i /><div><strong>Biology · Cell structure</strong><small>Review notes · 45 min</small></div><time>10:30</time></div><div className="showcase-activity gold"><i /><div><strong>Mathematics · Functions</strong><small>Practice problems · 30 min</small></div><time>11:30</time></div><div className="showcase-progress-note"><span><Check size={12} /></span><p><strong>3 activities completed</strong><small>Sample progress today</small></p></div></div></div>
    </div></div>;
}

function Dashboard({ user, profile }) {
  const [subjects, setSubjects] = useState([]);
  const [subjectsReady, setSubjectsReady] = useState(false);
  const [subjectsError, setSubjectsError] = useState('');
  const [studyPlans, setStudyPlans] = useState([]);
  const [studyPlansReady, setStudyPlansReady] = useState(false);
  const [studyPlansError, setStudyPlansError] = useState('');
  const [studySessions, setStudySessions] = useState([]);
  const [studySessionsReady, setStudySessionsReady] = useState(false);
  const [sessionNowMs, setSessionNowMs] = useState(Date.now());
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./subjectStore.js').then(({ subscribeSubjects }) => {
      if (!active) return;
      unsubscribe = subscribeSubjects(user.uid, (items) => {
        if (!active) return;
        setSubjects(items);
        setSubjectsReady(true);
        setSubjectsError('');
      }, (error) => {
        if (!active) return;
        setSubjectsError(error?.code === 'permission-denied' ? 'Publish the subject Firestore rules to load your subjects.' : 'Subject information is temporarily unavailable.');
        setSubjectsReady(true);
      });
    }).catch(() => { if (active) { setSubjectsError('Subject information is temporarily unavailable.'); setSubjectsReady(true); } });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);
  useEffect(() => {
    if (!studySessions.some((session) => session.status === 'active')) return undefined;
    const interval = window.setInterval(() => setSessionNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [studySessions]);
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./studySessionStore.js').then(({ subscribeStudySessions }) => {
      if (!active) return;
      unsubscribe = subscribeStudySessions(user.uid, (items) => {
        if (!active) return;
        setStudySessions(items);
        setStudySessionsReady(true);
      }, () => { if (active) setStudySessionsReady(true); });
    }).catch(() => { if (active) setStudySessionsReady(true); });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    import('./studyPlanStore.js').then(({ subscribeStudyPlans }) => {
      if (!active) return;
      unsubscribe = subscribeStudyPlans(user.uid, (items) => {
        if (!active) return;
        setStudyPlans(items);
        setStudyPlansReady(true);
        setStudyPlansError('');
      }, (error) => {
        if (!active) return;
        setStudyPlansError(error?.code === 'permission-denied' ? 'Publish the study plan Firestore rules to load your schedule.' : 'Study plans are temporarily unavailable.');
        setStudyPlansReady(true);
      });
    }).catch(() => { if (active) { setStudyPlansError('Study plans are temporarily unavailable.'); setStudyPlansReady(true); } });
    return () => { active = false; unsubscribe(); };
  }, [user.uid]);
  const activeSubjects = subjects.filter((subject) => subject.status !== 'archived');
  const subjectTotals = syllabusProgress(subjects);
  const attentionSubjects = subjectsNeedingAttention(subjects);
  const education = profile?.education || {};
  const preferences = profile?.preferences || {};
  const targetHours = Number(preferences.dailyTargetHours);
  const savedProfile = profile?.profile || {};
  const firstName = (user?.displayName || savedProfile.fullName || user?.email?.split('@')[0] || 'there').trim().split(/\s+/)[0];
  const now = new Date();
  const todayKey = localDateKey(now);
  const todayPlans = studyPlans.filter((plan) => plan.scheduledDate === todayKey);
  const plannedMinutes = todayPlans.reduce((sum, plan) => sum + Number(plan.durationMinutes || 0), 0);
  const completedToday = studyPlans.filter((plan) => isTaskCompleted(plan) && completedOnDate(plan, todayKey)).length;
  const pendingToday = todayPlans.filter(isTaskOpen).length;
  const partialTasks = studyPlans.filter((plan) => taskStatus(plan) === 'Partially Completed');
  const overdueTasks = studyPlans.filter((plan) => isTaskOverdue(plan, todayKey));
  const completedTasks = studyPlans.filter(isTaskCompleted);
  const taskCompletion = studyPlans.length ? Math.round(completedTasks.length / studyPlans.length * 100) : 0;
  const recentCompletedTasks = [...completedTasks].sort((a, b) => timestampMillis(b.completedAt || b.updatedAt) - timestampMillis(a.completedAt || a.updatedAt)).slice(0, 3);
  const sessionDateTotals = studySessions.map((session) => ({ session, totals: sessionDurationsByDate(session, sessionNowMs) }));
  const actualStudySecondsToday = sessionDateTotals.reduce((total, item) => total + Number(item.totals.get(todayKey)?.studySeconds || 0), 0);
  const sessionsToday = sessionDateTotals.filter((item) => Number(item.totals.get(todayKey)?.studySeconds || 0) > 0).length;
  const weekKeys = Array.from({ length: 7 }, (_, index) => { const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index); return localDateKey(date); });
  const weeklyStudySeconds = sessionDateTotals.reduce((total, item) => total + weekKeys.reduce((weekTotal, key) => weekTotal + Number(item.totals.get(key)?.studySeconds || 0), 0), 0);
  const previousWeekKeys = Array.from({ length: 7 }, (_, index) => { const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + index); return localDateKey(date); });
  const previousWeekStudySeconds = sessionDateTotals.reduce((total, item) => total + previousWeekKeys.reduce((weekTotal, key) => weekTotal + Number(item.totals.get(key)?.studySeconds || 0), 0), 0);
  const weeklyStudyChange = previousWeekStudySeconds > 0 ? (weeklyStudySeconds - previousWeekStudySeconds) / previousWeekStudySeconds * 100 : null;
  const preferredStudyDays = Array.isArray(preferences.studyDays) ? preferences.studyDays : [];
  const weeklyTargetDayCount = weekKeys.filter((key) => !preferredStudyDays.length || preferredStudyDays.includes(new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(`${key}T12:00:00`)))).length;
  const weeklyTargetSeconds = targetHours > 0 ? targetHours * 3600 * weeklyTargetDayCount : 0;
  const weeklyTargetAchievement = weeklyTargetSeconds ? weeklyStudySeconds / weeklyTargetSeconds * 100 : null;
  const subjectSessionRows = sessionDateTotals.filter((item) => item.session.status === 'completed' && item.session.subjectId && item.totals.size);
  const subjectStudyTotals = new Map();
  subjectSessionRows.forEach(({ session, totals }) => {
    const seconds = [...totals.values()].reduce((sum, value) => sum + value.studySeconds, 0);
    const current = subjectStudyTotals.get(session.subjectId) || { name: session.subjectName || 'Subject', seconds: 0, sessions: 0 };
    subjectStudyTotals.set(session.subjectId, { ...current, seconds: current.seconds + seconds, sessions: current.sessions + 1 });
  });
  const mostStudiedSubject = subjectSessionRows.length >= 3 ? [...subjectStudyTotals.values()].sort((a, b) => b.seconds - a.seconds)[0] : null;
  const recentStudySessions = studySessions.filter((session) => session.status === 'completed').slice(0, 3);
  const currentTime = now.toTimeString().slice(0, 5);
  const upcomingPlans = studyPlans.filter((plan) => (plan.scheduledDate > todayKey || (plan.scheduledDate === todayKey && (!plan.endTime || plan.endTime >= currentTime))) && isTaskOpen(plan))
    .sort((a, b) => `${a.scheduledDate}T${a.startTime}`.localeCompare(`${b.scheduledDate}T${b.startTime}`)).slice(0, 4);
  const upcomingDeadlines = studyPlans.filter((plan) => plan.deadline && plan.deadline >= todayKey && isTaskOpen(plan))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now);
  const learningTypes = {
    School: 'School learning',
    College: 'College learning',
    Undergraduate: 'Undergraduate learning',
    Postgraduate: 'Postgraduate learning',
    'Professional learning': 'Professional development',
    'Self-learning': 'Independent learning',
  };
  const learningContext = [learningTypes[education.level] || 'Your personal study space', education.institution, education.fieldOfStudy].filter(Boolean).join(' · ');
  const targetLabel = preferences.dailyTargetHours
    ? `${preferences.dailyTargetHours} ${targetHours === 1 ? 'hour' : 'hours'}`
    : 'Not set';
  const focusAreas = [...new Set((preferences.focusAreas || '').split(',').map((area) => area.trim()).filter(Boolean))];
  return <div className="dashboard">
    <div className="dash-heading dashboard-welcome"><div><div className="eyebrow dash-eyebrow">{todayLabel.toUpperCase()}</div><h1>{greeting}, {firstName} <span className="wave">✳</span></h1><p>{learningContext}</p><p className="dashboard-motivation">Take one clear next step, then build from there.</p></div><div className="dashboard-welcome-actions"><a className="primary-button" href="/study-mode"><Clock3 size={16} /> Open Study Mode</a><a className="dashboard-secondary-link" href="/planner">Open Study Planner <ArrowRight size={15} /></a></div></div>

    <section className="stats-grid dashboard-metrics" aria-label="Today at a glance">
      <DashboardMetric title="Completed today" value={studyPlansReady ? studyPlansError ? '—' : completedToday : 'Loading…'} note="Tasks and activities marked complete" icon={Check} tone="green" />
      <DashboardMetric title="Remaining today" value={studyPlansReady ? studyPlansError ? '—' : pendingToday : 'Loading…'} note="Not completed or skipped" icon={CalendarDays} tone="blue" />
      <DashboardMetric title="Partially completed" value={studyPlansReady ? studyPlansError ? '—' : partialTasks.length : 'Loading…'} note="Tasks with recorded partial progress" icon={ArrowDownRight} tone="gold" />
      <DashboardMetric title="Overdue" value={studyPlansReady ? studyPlansError ? '—' : overdueTasks.length : 'Loading…'} note="Past due and still open" icon={Clock3} tone="rose" />
    </section>

    <div className="dash-columns dashboard-overview-grid">
      <section className="panel dashboard-today-panel"><div className="panel-heading"><div><h2>Today’s overview</h2><p>Personal study information currently available</p></div><span className="dashboard-date-pill">{new Intl.DateTimeFormat('en', { weekday: 'short' }).format(now)}</span></div>
        <div className="dashboard-overview-list"><div><span>Planned activities</span><strong>{studyPlansReady ? studyPlansError ? 'Unavailable' : todayPlans.length : 'Loading…'}</strong></div><div><span>Planned study time</span><strong>{studyPlansReady ? studyPlansError ? 'Unavailable' : formatStudyDuration(plannedMinutes) : 'Loading…'}</strong></div><div><span>Actual study time today</span><strong>{studySessionsReady ? formatActualStudyTime(actualStudySecondsToday) : 'Loading…'}</strong></div><div><span>Sessions today</span><strong>{studySessionsReady ? sessionsToday : 'Loading…'}</strong></div><div><span>Study time this week</span><strong>{studySessionsReady ? formatActualStudyTime(weeklyStudySeconds) : 'Loading…'}</strong></div><div><span>Weekly target</span><strong>{studySessionsReady ? weeklyTargetAchievement == null ? 'Not set' : `${Math.round(weeklyTargetAchievement)}% · ${formatActualStudyTime(weeklyStudySeconds)}` : 'Loading…'}</strong></div><div><span>Recent study trend</span><strong>{studySessionsReady ? weeklyStudyChange == null ? 'Building a baseline' : `${weeklyStudyChange >= 0 ? '+' : ''}${Math.round(weeklyStudyChange)}% vs previous 7 days` : 'Loading…'}</strong></div><div><span>Most studied subject</span><strong>{studySessionsReady ? mostStudiedSubject ? `${mostStudiedSubject.name} · ${formatActualStudyTime(mostStudiedSubject.seconds)}` : 'Need 3 completed sessions' : 'Loading…'}</strong></div><div><span>Daily target</span><strong>{targetLabel}</strong></div><div><span>Task status</span><strong>{studyPlansReady ? studyPlansError ? 'Unavailable' : `${completedToday} completed · ${pendingToday} remaining` : 'Loading…'}</strong></div></div>
        <p className="dashboard-data-note">Planned time comes from the calendar. Actual study time comes from saved study sessions.</p>
      </section>
      <section className="panel dashboard-progress-panel"><div className="panel-heading"><div><h2>Task progress</h2><p>Completion based on saved task status</p></div><TrendingUp size={18} className="dashboard-heading-icon" /></div>
        {studyPlansReady && !studyPlansError && studyPlans.length ? <><div className="dashboard-task-progress"><div><span>Overall task completion</span><strong>{taskCompletion}%</strong></div><i><em style={{ width: `${taskCompletion}%` }} /></i><small>{completedTasks.length} of {studyPlans.length} tasks completed</small></div><div className="dashboard-task-progress-stats"><span><strong>{partialTasks.length}</strong> partially completed</span><span><strong>{overdueTasks.length}</strong> overdue</span></div></> : <DashboardEmptyState icon={Target} title={studyPlansError ? 'Task progress unavailable' : 'No task progress yet'} description={studyPlansError || 'Create tasks and record progress to see completion here.'} href="/tasks" actionLabel="Open My Tasks" compact />}
      </section>
    </div>

    <div className="dash-columns lower-columns dashboard-lower-grid">
      <section className="panel dashboard-subjects-panel"><div className="panel-heading"><div><h2>My subjects</h2><p>{subjectsReady ? `${activeSubjects.length} active · ${subjectTotals.chapters} chapters · ${subjectTotals.topics} topics` : 'Loading your subject summary'}</p></div><a className="panel-link" href="/subjects">Open My Subjects <ArrowRight size={14} /></a></div>
        {!subjectsReady ? <DashboardEmptyState icon={BookOpen} title="Loading your subjects" description="Your saved syllabus is being loaded from your account." compact /> : activeSubjects.length ? <div className="dashboard-subject-list">{activeSubjects.slice(0, 5).map((subject) => {
          const topicTotal = Number(subject.topicCount || 0);
          const complete = Number(subject.completedTopicCount || 0);
          const subjectProgress = topicTotal ? Math.round(complete / topicTotal * 100) : null;
          return <a className="dashboard-subject-row" href={`/subjects?subject=${encodeURIComponent(subject.id)}`} key={subject.id}><span className="dashboard-subject-dot" style={{ '--subject-color': subject.color || '#4f8060' }} /><span className="dashboard-subject-name"><strong>{subject.name}</strong><small>{Number(subject.revisionTopicCount || 0) ? `${subject.revisionTopicCount} topic${subject.revisionTopicCount === 1 ? '' : 's'} need revision` : `${complete} of ${topicTotal} topics complete`}</small></span><span className="dashboard-subject-progress"><i><em style={{ width: `${subjectProgress || 0}%` }} /></i><strong>{subjectProgress == null ? '—' : `${subjectProgress}%`}</strong></span></a>;
        })}<div className="dashboard-subject-overview"><span>Completed topics</span><strong>{subjectTotals.completed} of {subjectTotals.topics}</strong></div><div className="dashboard-subject-overview dashboard-subject-overview-last"><span>Overall syllabus progress</span><strong>{subjectTotals.percentage == null ? 'Not started' : `${subjectTotals.percentage}%`}</strong></div>{attentionSubjects.length > 0 && <p className="dashboard-subject-attention"><CircleHelp size={14} /> {attentionSubjects.length} subject{attentionSubjects.length === 1 ? '' : 's'} may need attention</p>}</div> : <DashboardEmptyState icon={BookOpen} title={subjectsError ? 'Subjects are unavailable' : 'No subjects added yet'} description={subjectsError || 'Add your first subject, then organise its chapters and topics.'} href="/subjects" actionLabel="Manage subjects" compact />}
        {focusAreas.length > 0 && <div className="dashboard-focus-areas"><span>Focus areas from onboarding</span><div>{focusAreas.map((area) => <span key={area}>{area}</span>)}</div></div>}
      </section>
      <section className="panel dashboard-activities-panel"><div className="panel-heading"><div><h2>Tasks & activities</h2><p>Upcoming plans and recent completions</p></div><a className="panel-link" href="/tasks">Open My Tasks <ArrowRight size={14} /></a></div>
        {!studyPlansReady ? <DashboardEmptyState icon={CalendarDays} title="Loading your schedule" description="Your saved study activities are being loaded." compact /> : studyPlansError ? <DashboardEmptyState icon={CalendarDays} title="Tasks unavailable" description={studyPlansError} href="/tasks" actionLabel="Open My Tasks" compact /> : <><div className="dashboard-activity-group"><h3>Upcoming</h3>{upcomingPlans.length ? <div className="dashboard-planner-list">{upcomingPlans.slice(0, 3).map((plan) => <a href="/planner" key={plan.id}><span className="dashboard-planner-dot" style={{ '--subject-color': plan.subjectColor || '#4f8060' }} /><span><strong>{plan.title}</strong><small>{plan.subjectName || 'General study'} · {plan.scheduledDate ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${plan.scheduledDate}T12:00:00`)) : 'Unscheduled'}{plan.startTime ? ` · ${formatClockTime(plan.startTime)}` : ''}</small></span><ArrowRight size={14} /></a>)}</div> : <p className="dashboard-activity-empty">No upcoming activities.</p>}{upcomingDeadlines.length > 0 && <p className="dashboard-planner-deadlines"><CalendarDays size={13} /> {upcomingDeadlines.length} upcoming deadline{upcomingDeadlines.length === 1 ? '' : 's'}</p>}</div><div className="dashboard-activity-group dashboard-recent-group"><h3>Recently completed</h3>{recentCompletedTasks.length ? <div className="dashboard-planner-list">{recentCompletedTasks.map((plan) => <a href={`/tasks?task=${encodeURIComponent(plan.id)}`} key={plan.id}><span className="dashboard-planner-dot" style={{ '--subject-color': plan.subjectColor || '#4f8060' }} /><span><strong>{plan.title}</strong><small>{plan.subjectName || 'General study'} · Completed {formatShortDate(plan.completedAt || plan.scheduledDate || plan.updatedAt)}</small></span><Check size={14} /></a>)}</div> : <p className="dashboard-activity-empty">No completed tasks yet.</p>}</div></>}
      </section>
    </div>

    <div className="dash-columns dashboard-bottom-grid">
      <section className="panel dashboard-week-panel"><div className="panel-heading"><div><h2>Recent study sessions</h2><p>Saved actual study time</p></div><a className="panel-link" href="/study-mode">Open Study Mode <ArrowRight size={14} /></a></div>
        {!studySessionsReady ? <DashboardEmptyState icon={Clock3} title="Loading your sessions" description="Your saved study sessions are being loaded." compact /> : recentStudySessions.length ? <div className="dashboard-session-list">{recentStudySessions.map((session) => <a key={session.id} href="/study-mode"><span className="dashboard-session-icon"><Clock3 size={15} /></span><span><strong>{session.topicName || session.subjectName || 'Independent study'}</strong><small>{session.subjectName || 'No subject'} · {formatActualStudyTime(session.actualStudySeconds || 0)} study · {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(Number(session.startedAtMs || 0)))}</small></span><ArrowRight size={14} /></a>)}</div> : <DashboardEmptyState icon={Clock3} title="No completed sessions yet" description="Your saved study sessions will appear here." href="/study-mode" actionLabel="Start a session" compact />}
      </section>
      <DashboardGoalsHabits user={user} sessions={studySessions} tasks={studyPlans} subjects={subjects} />
    </div>

    <DashboardRevisionSummary user={user} />
    <DashboardExamSummary user={user} />
    <DashboardResourcesSummary user={user} />

    <section className="panel dashboard-quick-actions"><div className="panel-heading"><div><h2>Quick actions</h2><p>Open a study area and see what’s available</p></div></div><div className="dashboard-actions-grid">
      <DashboardAction icon={BookOpen} title="Manage subjects" description="Subjects, chapters and topics" href="/subjects" />
      <DashboardAction icon={Check} title="Create study task" description="Track progress and completion" href="/tasks" />
      <DashboardAction icon={CalendarDays} title="Plan a study activity" description="Calendar, topics and deadlines" href="/planner" />
      <DashboardAction icon={Clock3} title="Start study session" description="Track time and what you accomplish" href="/study-mode" />
      <DashboardAction icon={Target} title="Manage goals and habits" description="Targets, milestones and study rhythm" href="/goals" />
      <DashboardAction icon={TrendingUp} title="View Analytics" description="Compare study time and progress" href="/analytics" />
    </div><p className="dashboard-actions-note">Plan activities in your calendar, then record actual progress in My Tasks.</p></section>
    <footer className="dash-footer"><span>Keep showing up for yourself.</span><span>Egiye · Plan Smarter. Learn Better. Move Forward.</span></footer>
  </div>;
}

function DashboardRevisionSummary({ user }) {
  const [records, setRecords] = useState([]);
  const [cards, setCards] = useState([]);
  const [decks, setDecks] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded = 0;
    let stops = [];
    const markReady = () => { loaded += 1; if (active && loaded === 3) setReady(true); };
    import('./revisionStore.js').then((store) => {
      if (!active) return;
      stops = [
        store.subscribeRevisionRecords(user.uid, (items) => { if (active) recordsSetter(items); markReady(); }, markReady),
        store.subscribeFlashcards(user.uid, (items) => { if (active) cardsSetter(items); markReady(); }, markReady),
        store.subscribeFlashcardDecks(user.uid, (items) => { if (active) setDecks(items); markReady(); }, markReady),
      ];
    }).catch(() => { if (active) setReady(true); });
    function recordsSetter(items) { setRecords(items); }
    function cardsSetter(items) { setCards(items); }
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  const today = dateKey();
  const scheduled = records.filter((item) => item.kind === 'topic' && item.status === 'scheduled');
  const due = scheduled.filter((item) => item.scheduledDate === today);
  const overdue = scheduled.filter((item) => item.scheduledDate < today);
  const upcoming = scheduled.filter((item) => item.scheduledDate > today);
  const activeDeckIds = new Set(decks.filter((deck) => deck.status !== 'archived').map((deck) => deck.id));
  const cardsDue = cards.filter((card) => card.status !== 'archived' && activeDeckIds.has(card.deckId) && (!card.dueDate || card.dueDate <= today));
  const nextTopic = [...due, ...overdue].sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)))[0];
  return <section className="panel dashboard-revision-summary"><div className="panel-heading"><div><h2>Revision check-in</h2><p>Scheduled topics and flashcards ready to practise</p></div><a className="panel-link" href="/revision">Open Revision <ArrowRight size={14} /></a></div><div className="dashboard-revision-metrics"><a href="/revision"><BookMarked size={16} /><span><strong>{ready ? due.length : '…'}</strong><small>Due today</small></span></a><a href="/revision"><CalendarDays size={16} /><span><strong>{ready ? overdue.length : '…'}</strong><small>Overdue</small></span></a><a href="/revision"><CalendarDays size={16} /><span><strong>{ready ? upcoming.length : '…'}</strong><small>Upcoming</small></span></a><a href="/revision?tab=flashcards"><Layers3 size={16} /><span><strong>{ready ? cardsDue.length : '…'}</strong><small>Cards due</small></span></a></div><div className="dashboard-revision-actions">{nextTopic ? <a className="revision-secondary" href={`/study-mode?subject=${encodeURIComponent(nextTopic.subjectId || '')}&chapter=${encodeURIComponent(nextTopic.chapterId || '')}&topic=${encodeURIComponent(nextTopic.topicId || '')}`}><BookOpen size={14} /> Study {nextTopic.topicName || 'a due topic'}</a> : <a className="revision-secondary" href="/revision">View revision queue <ArrowRight size={14} /></a>}<a className="revision-primary" href="/revision?tab=flashcards"><Layers3 size={14} /> Practise flashcards</a></div></section>;
}

function DashboardExamSummary({ user }) {
  const [exams, setExams] = useState([]);
  const [results, setResults] = useState([]);
  const [syllabus, setSyllabus] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded = 0;
    let stops = [];
    const markReady = () => { loaded += 1; if (active && loaded >= 3) setReady(true); };
    import('./examStore.js').then((store) => {
      if (!active) return;
      stops = [
        store.subscribeExams(user.uid, (items) => { if (active) setExams(items); markReady(); }, markReady),
        store.subscribeExamResults(user.uid, (items) => { if (active) setResults(items); markReady(); }, markReady),
        store.subscribeExamSyllabus(user.uid, (items) => { if (active) setSyllabus(items); markReady(); }, markReady),
      ];
    }).catch(() => { if (active) setReady(true); });
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  const today = dateKey();
  const upcoming = exams.filter((exam) => !['completed', 'cancelled'].includes(exam.status) && exam.examDate >= today).sort((a, b) => String(a.examDate).localeCompare(String(b.examDate)));
  const next = upcoming[0];
  const nextProgress = next ? examSyllabusProgress(syllabus.filter((item) => item.examId === next.id)) : null;
  const latest = results[0];
  const days = next ? examDaysRemaining(next.examDate, today) : null;
  return <section className="panel dashboard-exam-summary"><div className="panel-heading"><div><h2>Examination check-in</h2><p>Upcoming dates, preparation and recent marks</p></div><a className="panel-link" href="/examinations">Open Examinations <ArrowRight size={14} /></a></div>{!ready ? <DashboardEmptyState icon={GraduationCap} title="Loading examinations" description="Your upcoming dates and results are being loaded." compact /> : exams.length || results.length ? <><div className="dashboard-exam-metrics"><a href="/examinations"><CalendarDays size={16} /><span><strong>{upcoming.length}</strong><small>Upcoming exams</small></span></a><a href="/examinations"><Target size={16} /><span><strong>{nextProgress ? `${nextProgress.percentage}%` : '—'}</strong><small>Next exam prepared</small></span></a><a href="/examinations?tab=results"><TrendingUp size={16} /><span><strong>{latest ? `${Number(latest.percentage).toFixed(1)}%` : '—'}</strong><small>Latest result</small></span></a></div><div className="dashboard-exam-next">{next ? <a href="/examinations"><span><GraduationCap size={15} /></span><strong>{next.title}</strong><small>{next.subjectName || 'No subject'} · {days === 0 ? 'Today' : `In ${days} day${days === 1 ? '' : 's'}`}</small><b>{nextProgress?.total ? `${nextProgress.prepared}/${nextProgress.total} topics prepared` : 'Add syllabus topics'}</b></a> : <p>No upcoming examinations. <a href="/examinations">Add an examination <ArrowRight size={12} /></a></p>}</div></> : <DashboardEmptyState icon={GraduationCap} title="No examinations added yet" description="Add your next exam date, connect its topics and track your preparation." href="/examinations" actionLabel="Open Examinations" compact />}</section>;
}

function DashboardResourcesSummary({ user }) {
  const [resources, setResources] = useState([]);
  const [notes, setNotes] = useState([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded = 0;
    const stops = [];
    const done = () => { loaded += 1; if (active && loaded === 2) setReady(true); };
    import('./resourcesStore.js').then(({ subscribeResources, subscribeNotes }) => {
      if (!active) return;
      stops.push(subscribeResources(user.uid, (items) => { if (active) setResources(items); done(); }, () => { if (active) { setFailed(true); setReady(true); } }));
      stops.push(subscribeNotes(user.uid, (items) => { if (active) setNotes(items); done(); }, () => { if (active) { setFailed(true); setReady(true); } }));
    }).catch(() => { if (active) { setFailed(true); setReady(true); } });
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  const latestResource = resources[0];
  const latestNote = notes[0];
  return <section className="panel dashboard-resources-panel"><div className="panel-heading"><div><h2>Resources &amp; notes</h2><p>Your saved study materials and writing</p></div><a className="panel-link" href="/resources">Open library <ArrowRight size={14} /></a></div>
    {!ready ? <DashboardEmptyState icon={Compass} title="Loading your library" description="Your saved resources and notes are being loaded." compact /> : failed ? <DashboardEmptyState icon={Compass} title="Library summary unavailable" description="Open Resources to check your saved materials." href="/resources" actionLabel="Open Resources" compact /> : resources.length || notes.length ? <><div className="dashboard-resource-counts"><a href="/resources?view=resources"><strong>{resources.length}</strong><span>resources</span></a><a href="/resources?view=notes"><strong>{notes.length}</strong><span>notes</span></a><span><strong>{resources.filter((item) => item.bookmarked).length + notes.filter((item) => item.bookmarked).length}</strong><span>bookmarked</span></span></div><div className="dashboard-resource-recent">{[latestNote && { kind: 'Note', title: latestNote.title || 'Untitled note', item: latestNote }, latestResource && { kind: latestResource.type === 'link' ? 'Link' : 'File', title: latestResource.name, item: latestResource }].filter(Boolean).sort((a, b) => dashboardTimestamp(b.item.updatedAt || b.item.uploadedAt || b.item.createdAt) - dashboardTimestamp(a.item.updatedAt || a.item.uploadedAt || a.item.createdAt)).map((entry) => <a href={`/resources?view=${entry.kind === 'Note' ? 'notes' : 'resources'}`} key={`${entry.kind}-${entry.item.id}`}><span><Compass size={14} /></span><span><strong>{entry.title}</strong><small>{entry.kind}{entry.item.topicName ? ` · ${entry.item.topicName}` : ''}</small></span><ArrowRight size={13} /></a>)}</div></> : <DashboardEmptyState icon={Compass} title="Your library is ready" description="Save a resource or write a note for your next study session." href="/resources" actionLabel="Open Resources" compact />}
  </section>;
}

function dashboardTimestamp(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  return Number(value || 0);
}

function DashboardGoalsHabits({ user, sessions, tasks, subjects }) {
  const [goals, setGoals] = useState([]);
  const [habits, setHabits] = useState([]);
  const [records, setRecords] = useState([]);
  const [revisionRecords, setRevisionRecords] = useState([]);
  const [exams, setExams] = useState([]);
  const [examResults, setExamResults] = useState([]);
  const [examSyllabus, setExamSyllabus] = useState([]);
  const [topicStatuses, setTopicStatuses] = useState({});
  const [ready, setReady] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    let active = true;
    let stops = [];
    Promise.all([import('./goalsHabitsStore.js'), import('./revisionStore.js'), import('./examStore.js')]).then(([goalsStore, revisionStore, examStore]) => {
      if (!active) return;
      stops = [
        goalsStore.subscribeGoals(user.uid, (items) => { if (active) { setGoals(items); setReady(true); } }, () => { if (active) setReady(true); }),
        goalsStore.subscribeHabits(user.uid, (items) => { if (active) { setHabits(items); setReady(true); } }, () => { if (active) setReady(true); }),
        goalsStore.subscribeHabitRecords(user.uid, (items) => { if (active) { setRecords(items); setReady(true); } }, () => { if (active) setReady(true); }),
        revisionStore.subscribeRevisionRecords(user.uid, (items) => { if (active) { setRevisionRecords(items); setReady(true); } }, () => { if (active) setReady(true); }),
        examStore.subscribeExams(user.uid, (items) => { if (active) { setExams(items); setReady(true); } }, () => { if (active) setReady(true); }),
        examStore.subscribeExamResults(user.uid, (items) => { if (active) { setExamResults(items); setReady(true); } }, () => { if (active) setReady(true); }),
        examStore.subscribeExamSyllabus(user.uid, (items) => { if (active) { setExamSyllabus(items); setReady(true); } }, () => { if (active) setReady(true); }),
      ];
    }).catch(() => { if (active) setReady(true); });
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [user.uid]);
  useEffect(() => {
    let active = true;
    const linked = [...new Set(goals.filter((goal) => goal.measurement === 'topics' && goal.subjectId && goal.topicId).map((goal) => goal.subjectId))];
    if (!linked.length) { setTopicStatuses({}); return undefined; }
    import('./subjectStore.js').then(({ getSubjectDetails }) => Promise.all(linked.map((id) => getSubjectDetails(user.uid, id)))).then((details) => {
      if (!active) return;
      const next = {};
      details.filter(Boolean).forEach((subject) => subject.chapters.forEach((chapter) => chapter.topics.forEach((topic) => { next[topic.id] = topic.status; })));
      setTopicStatuses(next);
    }).catch(() => { if (active) setTopicStatuses({}); });
    return () => { active = false; };
  }, [goals, user.uid]);
  const today = dateKey();
  const activeGoals = goals.filter((goal) => goal.status === 'active').slice(0, 3);
  const dueHabits = habits.filter((habit) => habitDueToday(habit, records, today));
  const activeHabitIds = new Set(habits.filter((habit) => habit.status === 'active').map((habit) => habit.id));
  const completedToday = records.filter((record) => record.date === today && record.status === 'completed' && activeHabitIds.has(record.habitId)).length;
  const upcoming = goals.filter((goal) => goal.status === 'active' && goal.deadline && goal.deadline >= today).sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 2);
  const markDone = async (habit) => {
    setActionError('');
    const nextRecords = [...records.filter((record) => !(record.habitId === habit.id && record.date === today)), { habitId: habit.id, date: today, status: 'completed' }];
    const streak = habitStreak(habit, nextRecords, today);
    try {
      const { recordHabitOccurrence } = await import('./goalsHabitsStore.js');
      await recordHabitOccurrence(user.uid, habit, today, 'completed', '', streak);
    }
    catch (error) { setActionError(error?.message || 'Habit completion could not be saved.'); }
  };
  return <section className="panel dashboard-goals-panel gh-dashboard-panel"><div className="panel-heading"><div><h2>Goals &amp; habits</h2><p>Progress, today’s plans, and your next deadlines</p></div><a className="panel-link" href="/goals">Open Goals <ArrowRight size={14} /></a></div>
    {!ready ? <DashboardEmptyState icon={Target} title="Loading your goals and habits" description="Your saved progress will appear here." compact /> : <>
      <div className="gh-dashboard-summary"><div><small>Active goals</small><strong>{goals.filter((goal) => goal.status === 'active').length}</strong></div><div><small>Completed today</small><strong>{completedToday}</strong></div><div><small>Scheduled today</small><strong>{dueHabits.length}</strong></div></div>
      {activeGoals.length ? <div className="gh-dashboard-goals">{activeGoals.map((goal) => { const progress = goalProgress(goal, { sessions, tasks, subjects, topicStatuses, revisionRecords, exams, examResults, examSyllabus }); return <a href="/goals" key={goal.id}><span><strong>{goal.title}</strong><small>{goal.deadline ? `Due ${goal.deadline}` : goal.category}</small></span><span><i><em style={{ width: `${progress.percent}%` }} /></i><b>{Math.round(progress.percent)}%</b></span></a>; })}</div> : <DashboardEmptyState icon={Target} title="No active goals yet" description="Set a target that matches what you want to work toward." href="/goals" actionLabel="Create a goal" compact />}
      <div className="gh-dashboard-habits"><div className="gh-dashboard-subhead"><strong>Today’s habits</strong><a href="/habits">View habits <ArrowRight size={12} /></a></div>{dueHabits.length ? dueHabits.slice(0, 3).map((habit) => { const streak = habitStreak(habit, records, today); const complete = records.some((record) => record.habitId === habit.id && record.date === today && record.status === 'completed'); return <div key={habit.id}><span><strong>{habit.name}</strong><small><Flame size={11} /> {streak.current} streak occurrences</small></span>{complete ? <b className="done"><Check size={13} /> Done</b> : <button onClick={() => markDone(habit)}><Check size={13} /> Mark done</button>}</div>; }) : <p>No habits scheduled for today. You can review the week in Habits.</p>}{dueHabits.length > 3 && <a className="gh-dashboard-more" href="/habits">+ {dueHabits.length - 3} more scheduled</a>}</div>
      {upcoming.length > 0 && <div className="gh-dashboard-deadlines"><CalendarDays size={13} /><span>Coming up: {upcoming.map((goal) => `${goal.title} · ${goal.deadline}`).join('  /  ')}</span></div>}
      {actionError && <p className="gh-dashboard-error">{actionError}</p>}
    </>}
  </section>;
}

function DashboardMetric({ title, value, note, icon: Icon, tone }) {
  return <article className="stat-card dashboard-metric"><div className="stat-top"><span>{title}</span><span className={`stat-icon ${tone}`}><Icon size={17} /></span></div><strong className="stat-value">{value}</strong><div className="stat-bottom"><span>{note}</span></div></article>;
}

function DashboardEmptyState({ icon: Icon, title, description, href, actionLabel, compact = false }) {
  return <div className={`dashboard-empty ${compact ? 'dashboard-empty-compact' : ''}`}><span className="dashboard-empty-icon"><Icon size={18} /></span><div className="dashboard-empty-copy"><strong>{title}</strong><p>{description}</p></div>{href && <a href={href}>{actionLabel} <ArrowRight size={14} /></a>}</div>;
}

function DashboardAction({ icon: Icon, title, description, href }) {
  return <a className="dashboard-action-card" href={href}><span><Icon size={18} /></span><div><strong>{title}</strong><small>{description}</small></div><ArrowRight size={15} /></a>;
}

function PlaceholderPage({ data, icon: Icon, action }) {
  const [title, description] = data;
  return <div className="placeholder-page"><div className="placeholder-breadcrumb"><a href="/dashboard">Dashboard</a><span>/</span>{title}</div><div className="placeholder-content"><div className="placeholder-icon"><Icon size={25} strokeWidth={1.6} /></div><div className="eyebrow">YOUR LEARNING SPACE</div><h1>{title}</h1><p>{description}</p>{action && <a href={action.href} className="primary-button settings-onboarding-action">{action.label} <ArrowRight size={16} /></a>}<div className="coming-card"><span className="coming-symbol"><Sparkles size={17} /></span><div><strong>A little more room to grow</strong><p>This section is part of the Egiye foundation. Its study tools will be introduced in a future phase.</p></div></div><a href="/dashboard" className="text-link"><ArrowLeft size={15} /> Back to your dashboard</a></div></div>;
}

function FirebaseAuthPage({ mode, configured, loading, error, success, onSubmit, onGoogle, logoHref = '/' }) {
  const isLogin = mode === 'login';
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot-password';
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');
  const resetComplete = isLogin && new URLSearchParams(window.location.search).get('reset') === 'success';
  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setLocalError('');
    if (isLogin) values.rememberMe = values.rememberMe === 'on';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(values.email || '').trim())) return setLocalError('Enter a valid email address.');
    if (!isForgot && String(values.password || '').length < 8) return setLocalError('Use a password with at least 8 characters.');
    if (isRegister && values.password !== values.confirmPassword) return setLocalError('Your passwords do not match.');
    if (isRegister && String(values.fullName || '').trim().length < 2) return setLocalError('Enter your full name.');
    if (isRegister && !values.acceptTerms) return setLocalError('Accept the terms to create your account.');
    onSubmit(values);
  };
  const title = isRegister ? 'Begin where you are.' : isForgot ? 'Reset your password.' : 'Welcome back.';
  const description = isRegister ? 'Create an account and make room for progress.' : isForgot ? 'We’ll email you a secure link to choose a new password.' : 'Sign in to pick up where you left off.';
  const resetMessage = resetComplete ? 'Your password was reset. You can now sign in with your new password.' : '';

  return <div className="auth-page"><div className="auth-side"><a href="/" className="auth-back"><ArrowLeft size={16} /> Back to home</a><div className="auth-art"><span className="auth-sun" /><span className="auth-line line-a" /><span className="auth-line line-b" /><span className="auth-plant">✳</span><span className="auth-quote">“Progress happens<br />one step at a time.”</span><span className="auth-quote-caption">A reminder from Egiye</span></div><div className="auth-side-foot">Plan Smarter. Learn Better. Move Forward.</div></div>
    <main className="auth-main"><div className="auth-form-wrap"><Logo href={logoHref} /><div className="auth-heading"><div className="eyebrow">A SPACE FOR YOUR NEXT STEP</div><h1>{title}</h1><p>{description}</p></div>
      {!configured && <div className="auth-config-notice" role="status"><CircleHelp size={17} /><span><strong>Firebase setup required.</strong> Add your web app values to <code>.env.local</code> to enable account access.</span></div>}
      <form onSubmit={submit} noValidate>
        {isRegister && <label><span className="form-field-heading">Full name <span className="required-star">*</span></span><div className="input-wrap"><input name="fullName" type="text" placeholder="Your name" autoComplete="name" minLength="2" maxLength="80" required disabled={loading || !configured} /></div></label>}
        <label><span className="form-field-heading">Email address <span className="required-star">*</span></span><div className="input-wrap"><Mail size={17} /><input name="email" type="email" placeholder="you@example.com" autoComplete="email" required disabled={loading || !configured} /></div></label>
        {!isForgot && <label><span className="form-field-heading">Password <span className="required-star">*</span></span><div className="input-wrap"><LockKeyhole size={17} /><input name="password" type={showPassword ? 'text' : 'password'} placeholder={isRegister ? 'At least 8 characters' : 'Your password'} autoComplete={isLogin ? 'current-password' : 'new-password'} minLength="8" required disabled={loading || !configured} /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)} disabled={loading}><span>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</span></button></div></label>}
        {isRegister && <label><span className="form-field-heading">Confirm password <span className="required-star">*</span></span><div className="input-wrap"><LockKeyhole size={17} /><input name="confirmPassword" type={showPassword ? 'text' : 'password'} placeholder="Enter your password again" autoComplete="new-password" minLength="8" required disabled={loading || !configured} /></div></label>}
        {isLogin && <div className="form-options"><label className="remember"><input type="checkbox" name="rememberMe" defaultChecked disabled={loading || !configured} />Remember me</label><a className="text-link" href="/forgot-password">Forgot password?</a></div>}
        {isRegister && <label className="terms-check"><input type="checkbox" name="acceptTerms" required disabled={loading || !configured} /><span>I agree to Egiye’s <a href="/terms">Terms &amp; Conditions</a> and acknowledge the <a href="/privacy">Privacy Policy</a>. <span className="required-star">*</span></span></label>}
        <button className="primary-button auth-submit" type="submit" disabled={loading || !configured}>{loading ? <><LoaderCircle size={16} className="auth-spinner" /> Please wait…</> : <>{isForgot ? 'Send reset link' : isLogin ? 'Sign in' : 'Create account'} <ArrowRight size={17} /></>}</button>
        {localError && <span className="auth-local-error" role="alert">{localError}</span>}
        {error && <div className="form-message auth-error" role="alert"><CircleHelp size={16} />{error}</div>}
        {(success || resetMessage) && <div className="auth-success-message" role="status"><MailCheck size={17} />{success || resetMessage}</div>}
      </form>
      {isLogin && configured && <><div className="auth-divider"><span>or</span></div><button type="button" className="google-button" onClick={onGoogle} disabled={loading}><GoogleMark /> Continue with Google</button></>}
      <div className="auth-switch">{isLogin ? <>New to Egiye? <a href="/register">Create an account</a></> : isRegister ? <>Already have an account? <a href="/login">Sign in</a></> : <>Remembered your password? <a href="/login">Back to sign in</a></>}</div>
      <div className="auth-legal">Account access is protected by Firebase Authentication. Read our <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms &amp; Conditions</a>.</div>
    </div><div className="auth-mobile-foot"><Logo href={logoHref} /><span>Plan Smarter. Learn Better. Move Forward.</span></div></main>
  </div>;
}

function GoogleMark() {
  return <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.72 7.18l7.62 5.91c4.45-4.12 7.14-10.19 7.14-17.56z"/><path fill="#FBBC05" d="M10.54 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.95 23.95 0 0 0 0 21.56l7.98-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.14 15.91-5.89l-7.62-5.91c-2.12 1.42-4.84 2.27-8.29 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>;
}

const onboardingSteps = [
  { id: 'education', label: 'Education' },
  { id: 'preferences', label: 'Study preferences' },
  { id: 'availability', label: 'Availability' },
  { id: 'goals', label: 'Goals' },
  { id: 'review', label: 'Review' },
];

const initialOnboarding = {
  education: { level: '', institution: '', classOrGrade: '', academicYear: '', fieldOfStudy: '', preferredLanguage: 'English' },
  preferences: { dailyTargetHours: '', studyDays: [], studyPeriods: [], sessionMinutes: '', breakMinutes: '', focusAreas: '' },
  availability: { days: [], periods: [], dailyHours: '' },
  goals: { selected: [], personal: '' },
  currentStep: 'welcome',
};

function buildOnboardingDraft(saved, editing) {
  const { profile: _profile, ...savedDraft } = saved || {};
  return {
    ...initialOnboarding,
    ...savedDraft,
    education: { ...initialOnboarding.education, ...(savedDraft.education || {}) },
    preferences: { ...initialOnboarding.preferences, ...(savedDraft.preferences || {}) },
    availability: { ...initialOnboarding.availability, ...(savedDraft.availability || {}) },
    goals: { ...initialOnboarding.goals, ...(savedDraft.goals || {}) },
    currentStep: editing ? 'education' : saved?.currentStep || 'welcome',
  };
}

function OnboardingWizard({ user, initialProfile, editing, completionView, onSave, onExit, onSignOut }) {
  const [draft, setDraft] = useState(() => buildOnboardingDraft(initialProfile, editing));
  const startOnDone = completionView && initialProfile?.completed;
  const [activeStep, setActiveStep] = useState(() => startOnDone ? 'done' : buildOnboardingDraft(initialProfile, editing).currentStep);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const displayName = user?.displayName?.trim() || user?.email?.split('@')[0] || 'there';
  const activeIndex = onboardingSteps.findIndex((step) => step.id === activeStep);

  const updateSection = (section, field, value) => {
    setDraft((current) => ({ ...current, [section]: { ...current[section], [field]: value } }));
    setError(''); setSavedNotice('');
  };
  const toggleChoice = (section, field, value) => {
    const selected = draft[section][field] || [];
    updateSection(section, field, selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  };
  const persist = async (nextStep, completed = false) => {
    setSaving(true); setError(''); setSavedNotice('');
    const keepCompleted = completed || (editing && initialProfile?.completed);
    const nextDraft = { ...draft, currentStep: keepCompleted ? 'completed' : nextStep };
    try {
      await onSave(nextDraft, keepCompleted);
      setDraft(nextDraft);
      if (keepCompleted) {
        if (!completed) {
          setSavedNotice('Your preferences are saved.');
          return true;
        }
        setActiveStep('done');
        navigate(editing ? '/onboarding?edit=1&complete=1' : '/onboarding?complete=1');
      } else setSavedNotice('Progress saved to your account.');
      return true;
    } catch (saveError) {
      setError(`We couldn’t save this information: ${saveError?.message || 'Please try again.'}`);
      return false;
    } finally { setSaving(false); }
  };
  const next = async () => {
    if (activeStep === 'education' && !draft.education.level) {
      setError('Choose your education level to continue.');
      return;
    }
    const nextId = onboardingSteps[Math.min(activeIndex + 1, onboardingSteps.length - 1)].id;
    if (await persist(nextId)) setActiveStep(nextId);
  };
  const previous = async () => {
    if (activeStep === 'education') { setActiveStep('welcome'); return; }
    const previousId = onboardingSteps[Math.max(activeIndex - 1, 0)].id;
    if (await persist(previousId)) setActiveStep(previousId);
  };
  const skip = async () => {
    const nextId = onboardingSteps[Math.min(activeIndex + 1, onboardingSteps.length - 1)].id;
    if (await persist(nextId)) setActiveStep(nextId);
  };
  const saveAndExit = async () => {
    if (activeStep === 'welcome') { onExit(); return; }
    if (await persist(activeStep)) onExit();
  };
  const saveAndSignOut = async () => {
    if (activeStep !== 'welcome' && !(await persist(activeStep))) return;
    await onSignOut();
  };

  if (activeStep === 'done') return <main className="onboarding-shell"><header className="onboarding-top"><Logo href="/dashboard" /><span className="onboarding-user">{displayName}</span></header><section className="onboarding-done"><span className="onboarding-done-mark"><Check size={27} /></span><div className="eyebrow">YOUR SPACE IS READY</div><h1>You’re all set, {displayName}.</h1><p>Your learning profile is saved. You can update your preferences any time from Settings.</p><button className="primary-button" onClick={() => { navigate('/dashboard'); }}>Go to your dashboard <ArrowRight size={17} /></button></section></main>;

  const welcome = activeStep === 'welcome';
  const languageOptions = ['English', 'Bengali', 'Hindi', 'Arabic', 'Spanish', 'French', 'Other'];
  const educationLevels = ['School', 'College', 'Undergraduate', 'Postgraduate', 'Professional learning', 'Self-learning'];
  const studyHourOptions = Array.from({ length: 30 }, (_, index) => String((index + 1) / 2));
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const periods = ['Early morning', 'Morning', 'Afternoon', 'Evening', 'Late evening'];
  const goals = ['Complete a syllabus', 'Prepare for an examination', 'Improve academic performance', 'Build consistent study habits', 'Learn a new skill', 'Complete a course'];
  const level = draft.education.level;
  const classRelevant = ['School', 'College'].includes(level);
  const yearRelevant = ['Undergraduate', 'Postgraduate'].includes(level);
  const fieldRelevant = ['College', 'Undergraduate', 'Postgraduate', 'Professional learning', 'Self-learning'].includes(level);

  return <main className="onboarding-shell"><header className="onboarding-top"><Logo href="/dashboard" /><div className="onboarding-top-actions">{savedNotice && <span className="onboarding-saved"><Check size={14} /> {savedNotice}</span>}<button className="onboarding-text-button" onClick={saveAndSignOut} disabled={saving}>Sign out</button></div></header>
    <div className="onboarding-content">
      {welcome ? <section className="onboarding-welcome"><span className="onboarding-welcome-icon"><Sparkles size={24} /></span><div className="eyebrow">WELCOME TO EGIYE</div><h1>Welcome, {displayName}.</h1><p className="onboarding-lede">Set up your personal learning workspace around what you study, when you study, and what you want to achieve.</p><div className="onboarding-intro-grid"><article><span><BookOpen size={18} /></span><strong>Your learning, organised</strong><p>Share what you’re learning and the subjects you want to focus on.</p></article><article><span><CalendarDays size={18} /></span><strong>A rhythm that suits you</strong><p>Tell us when and how long you usually like to study.</p></article><article><span><Target size={18} /></span><strong>Goals with direction</strong><p>Choose a few things you’d like your study time to help you achieve.</p></article></div><button className="primary-button" onClick={() => { setActiveStep('education'); setDraft((current) => ({ ...current, currentStep: 'education' })); }}>Start setup <ArrowRight size={17} /></button><p className="onboarding-privacy-note">You can skip optional questions and update these answers later.</p></section> : <section className="onboarding-panel">
        <div className="onboarding-progress-heading"><div><div className="eyebrow">PERSONALISE YOUR STUDY SPACE</div><h1>{editing ? 'Update your preferences.' : 'A few details to get started.'}</h1></div><span>Step {activeIndex + 1} of {onboardingSteps.length}</span></div>
        <div className="onboarding-stepper" aria-label="Onboarding progress">{onboardingSteps.map((step, index) => <div key={step.id} className={`onboarding-step-marker ${index <= activeIndex ? 'step-current' : ''} ${index < activeIndex ? 'step-past' : ''}`}><span>{index < activeIndex ? <Check size={13} /> : index + 1}</span><small>{step.label}</small></div>)}</div>
        <div className="onboarding-form-content">
          {activeStep === 'education' && <><div className="onboarding-question"><h2>Tell us what you’re learning.</h2><p>This helps Egiye use language and examples that make sense for you.</p></div><label className="onboarding-field"><span className="form-field-heading">Education level <span className="required-star">*</span></span><select value={level} onChange={(event) => updateSection('education','level',event.target.value)}><option value="">Choose your education level</option>{educationLevels.map((item) => <option key={item}>{item}</option>)}</select></label><div className="onboarding-field-grid"><label className="onboarding-field"><span className="form-field-heading">Institution <span className="optional-label">(optional)</span></span><input value={draft.education.institution} onChange={(event) => updateSection('education','institution',event.target.value)} placeholder="School, college or organisation" /></label><label className="onboarding-field">Preferred language<select value={draft.education.preferredLanguage} onChange={(event) => updateSection('education','preferredLanguage',event.target.value)}>{languageOptions.map((item) => <option key={item}>{item}</option>)}</select></label></div>{classRelevant && <label className="onboarding-field"><span className="form-field-heading">Class or grade <span className="optional-label">(optional)</span></span><input value={draft.education.classOrGrade} onChange={(event) => updateSection('education','classOrGrade',event.target.value)} placeholder="For example, Grade 10" /></label>}{yearRelevant && <label className="onboarding-field"><span className="form-field-heading">Academic year <span className="optional-label">(optional)</span></span><input value={draft.education.academicYear} onChange={(event) => updateSection('education','academicYear',event.target.value)} placeholder="For example, Year 2" /></label>}{fieldRelevant && <label className="onboarding-field"><span className="form-field-heading">Field of study or major <span className="optional-label">(optional)</span></span><input value={draft.education.fieldOfStudy} onChange={(event) => updateSection('education','fieldOfStudy',event.target.value)} placeholder="For example, Biology or Design" /></label>}</>}
          {activeStep === 'preferences' && <><div className="onboarding-question"><h2>What study rhythm feels right?</h2><p>These are starting preferences, not a schedule. You can change them whenever you like.</p></div><label className="onboarding-field"><span className="form-field-heading">Daily study target <span className="optional-label">(optional)</span></span><select value={draft.preferences.dailyTargetHours} onChange={(event) => updateSection('preferences','dailyTargetHours',event.target.value)}><option value="">Not set</option>{studyHourOptions.map((item) => <option key={item} value={item}>{item} {item === '1' ? 'hour' : 'hours'}</option>)}</select></label><ChoiceGroup title="Preferred study days" hint="Optional · choose any that suit you" items={days} selected={draft.preferences.studyDays} onToggle={(item) => toggleChoice('preferences','studyDays',item)} /><ChoiceGroup title="Preferred study hours" hint="Optional · time of day" items={periods} selected={draft.preferences.studyPeriods} onToggle={(item) => toggleChoice('preferences','studyPeriods',item)} /><div className="onboarding-field-grid"><label className="onboarding-field"><span className="form-field-heading">Typical session duration <span className="optional-label">(optional)</span></span><select value={draft.preferences.sessionMinutes} onChange={(event) => updateSection('preferences','sessionMinutes',event.target.value)}><option value="">Not set</option>{['25','30','45','60','90'].map((item) => <option key={item} value={item}>{item} minutes</option>)}</select></label><label className="onboarding-field"><span className="form-field-heading">Preferred break <span className="optional-label">(optional)</span></span><select value={draft.preferences.breakMinutes} onChange={(event) => updateSection('preferences','breakMinutes',event.target.value)}><option value="">Not set</option>{['5','10','15','20','30'].map((item) => <option key={item} value={item}>{item} minutes</option>)}</select></label></div><label className="onboarding-field"><span className="form-field-heading">Subjects or learning areas <span className="optional-label">(optional)</span></span><input value={draft.preferences.focusAreas} onChange={(event) => updateSection('preferences','focusAreas',event.target.value)} placeholder="For example, Biology, Maths, UX design" /><small>Separate multiple subjects with commas.</small></label></>}
          {activeStep === 'availability' && <><div className="onboarding-question"><h2>When are you usually available?</h2><p>This is general availability only. Egiye won’t create or schedule sessions yet.</p></div><ChoiceGroup title="Available days" hint="Optional · choose any" items={days} selected={draft.availability.days} onToggle={(item) => toggleChoice('availability','days',item)} /><ChoiceGroup title="Available time periods" hint="Optional · choose any" items={periods} selected={draft.availability.periods} onToggle={(item) => toggleChoice('availability','periods',item)} /><label className="onboarding-field"><span className="form-field-heading">Daily available study time <span className="optional-label">(optional)</span></span><select value={draft.availability.dailyHours} onChange={(event) => updateSection('availability','dailyHours',event.target.value)}><option value="">Not set</option>{studyHourOptions.map((item) => <option key={item} value={item}>{item} {item === '1' ? 'hour' : 'hours'}</option>)}</select></label></>}
          {activeStep === 'goals' && <><div className="onboarding-question"><h2>What would you like to work toward?</h2><p>Choose any goals that feel useful. You can leave this blank and add a personal goal later.</p></div><ChoiceGroup title="Learning goals" hint="Optional · choose any" items={goals} selected={draft.goals.selected} onToggle={(item) => toggleChoice('goals','selected',item)} /><label className="onboarding-field"><span className="form-field-heading">Your own goal <span className="optional-label">(optional)</span></span><textarea rows="3" maxLength="240" value={draft.goals.personal} onChange={(event) => updateSection('goals','personal',event.target.value)} placeholder="What would you like to achieve?" /></label></>}
          {activeStep === 'review' && <><div className="onboarding-question"><h2>Review your study profile.</h2><p>Here’s what will be saved to your private Egiye workspace. You can edit any section before finishing.</p></div><ReviewGroup title="Education" onEdit={() => setActiveStep('education')} rows={[["Level", draft.education.level],['Institution',draft.education.institution],['Class or grade',draft.education.classOrGrade],['Academic year',draft.education.academicYear],['Field of study',draft.education.fieldOfStudy],['Language',draft.education.preferredLanguage]]} /><ReviewGroup title="Study preferences" onEdit={() => setActiveStep('preferences')} rows={[["Daily target",draft.preferences.dailyTargetHours ? `${draft.preferences.dailyTargetHours} hours` : 'Not set'],['Study days',draft.preferences.studyDays.join(', ')],['Preferred hours',draft.preferences.studyPeriods.join(', ')],['Session length',draft.preferences.sessionMinutes ? `${draft.preferences.sessionMinutes} minutes` : 'Not set'],['Break length',draft.preferences.breakMinutes ? `${draft.preferences.breakMinutes} minutes` : 'Not set'],['Focus areas',draft.preferences.focusAreas]]} /><ReviewGroup title="Availability" onEdit={() => setActiveStep('availability')} rows={[["Available days",draft.availability.days.join(', ')],['Time periods',draft.availability.periods.join(', ')],['Daily hours',draft.availability.dailyHours ? `${draft.availability.dailyHours} hours` : 'Not set']]} /><ReviewGroup title="Goals" onEdit={() => setActiveStep('goals')} rows={[["Selected goals",draft.goals.selected.join(', ')],['Personal goal',draft.goals.personal]]} /></>}
        </div>
        {error && <div className="onboarding-error" role="alert"><CircleHelp size={16} />{error}</div>}
        <div className="onboarding-actions"><div>{activeStep !== 'education' && <button className="onboarding-previous" onClick={previous} disabled={saving}><ArrowLeft size={15} /> Previous</button>}</div><div className="onboarding-actions-right">{activeStep !== 'review' && activeStep !== 'education' && <button className="onboarding-skip" onClick={skip} disabled={saving}>Skip optional questions</button>}{activeStep !== 'review' ? <button className="primary-button" onClick={next} disabled={saving}>{saving ? <><LoaderCircle className="auth-spinner" size={16} /> Saving…</> : <>Save & continue <ArrowRight size={16} /></>}</button> : <button className="primary-button" onClick={() => persist('completed',true)} disabled={saving}>{saving ? <><LoaderCircle className="auth-spinner" size={16} /> Saving…</> : <>Complete setup <Check size={16} /></>}</button>}</div></div>
        <button className="onboarding-save-exit" onClick={saveAndExit} disabled={saving}>{saving ? 'Saving your progress…' : 'Save progress and exit'}</button>
      </section>}
    </div>
  </main>;
}

function ChoiceGroup({ title, hint, items, selected = [], onToggle }) {
  return <fieldset className="onboarding-choice-group"><legend>{title} <small>{hint}</small></legend><div className="onboarding-chips">{items.map((item) => <button key={item} type="button" aria-pressed={selected.includes(item)} className={selected.includes(item) ? 'choice-selected' : ''} onClick={() => onToggle(item)}>{selected.includes(item) && <Check size={13} />}{item}</button>)}</div></fieldset>;
}

function ReviewGroup({ title, rows, onEdit }) {
  const usefulRows = rows.filter(([, value]) => Array.isArray(value) ? value.length > 0 : Boolean(value?.trim?.() || value));
  return <section className="review-group"><div><h3>{title}</h3><button onClick={onEdit}>Edit</button></div>{usefulRows.length ? <dl>{usefulRows.map(([label,value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl> : <p>No answers yet. This section is optional.</p>}</section>;
}

function ProfileUnavailable({ error, onRetry, onSignOut, logoHref = '/' }) {
  return <main className="verify-page"><Logo href={logoHref} /><section className="verify-card"><span className="verify-icon"><CircleHelp size={23} /></span><div className="eyebrow">PROFILE NOT AVAILABLE</div><h1>We couldn’t load your workspace.</h1><p>Your account is still signed in, but Egiye couldn’t reach the service that holds your saved profile. Check your connection, then retry. If the issue continues, confirm Cloud Firestore is enabled for your Firebase project.</p><div className="form-message auth-error" role="alert">{error}</div><button className="primary-button auth-submit" onClick={onRetry}><RefreshCw size={16} /> Try again</button><button className="verify-signout" onClick={onSignOut}>Sign out</button></section></main>;
}

function VerificationPage({ user, configured, loading, error, success, onResend, onCheck, onSignOut, logoHref = '/' }) {
  return <main className="verify-page"><Logo href={logoHref} /><div className="verify-card"><span className="verify-icon"><MailCheck size={24} /></span><div className="eyebrow">ONE QUICK STEP</div><h1>Check your inbox.</h1><p>We sent a verification link to <strong>{user?.email || 'your email address'}</strong>. Open it to confirm your email, then come back here.</p>{!configured && <div className="auth-config-notice"><CircleHelp size={17} />Firebase setup is required before email verification can work.</div>}{error && <div className="form-message auth-error" role="alert">{error}</div>}{success && <div className="auth-success-message" role="status"><MailCheck size={17} />{success}</div>}<button className="primary-button auth-submit" onClick={onCheck} disabled={loading || !configured}>{loading ? <LoaderCircle size={16} className="auth-spinner" /> : <RefreshCw size={16} />} I’ve verified my email</button><button className="verify-resend" onClick={onResend} disabled={loading || !configured}>Resend verification email</button><button className="verify-signout" onClick={onSignOut}>Sign out</button></div></main>;
}

export default App;
