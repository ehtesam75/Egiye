import { useEffect, useState } from 'react';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen,
  BookMarked, CalendarDays, Check, ChevronDown, CircleHelp, Clock3,
  Command, Compass, GraduationCap, LayoutDashboard, LockKeyhole, Mail,
  Menu, MoreHorizontal, Plus, Sparkles, Target, TrendingUp, X,
} from 'lucide-react';

const sections = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'planner', label: 'Study Planner', icon: CalendarDays },
  { id: 'subjects', label: 'My Subjects', icon: BookOpen },
  { id: 'tasks', label: 'My Tasks', icon: Check },
  { id: 'study-mode', label: 'Study Mode', icon: Clock3 },
  { id: 'analytics', label: 'Analytics', icon: TrendingUp },
  { id: 'revision', label: 'Revision', icon: BookMarked },
  { id: 'examinations', label: 'Examinations', icon: GraduationCap },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'resources', label: 'Resources', icon: Compass },
  { id: 'settings', label: 'Settings', icon: Command },
];

const descriptions = {
  planner: ['Study Planner', 'A thoughtful plan makes room for focused learning. Your study calendar will live here.'],
  subjects: ['My Subjects', 'Keep your courses, study materials and progress together in one place.'],
  tasks: ['My Tasks', 'See what needs your attention and keep your next steps clear.'],
  'study-mode': ['Study Mode', 'Settle into a focused session and give one subject your full attention.'],
  analytics: ['Analytics', 'Look back at your study habits and see the progress you are building.'],
  revision: ['Revision', 'Bring important topics back at the right time and make learning stick.'],
  examinations: ['Examinations', 'Keep exam dates, preparation and milestones on your radar.'],
  goals: ['Goals', 'Choose a direction, set meaningful milestones and celebrate steady progress.'],
  resources: ['Resources', 'Gather the notes, links and materials that support your learning.'],
  settings: ['Settings', 'Make Egiye feel like your own space for learning.'],
};

function Logo({ light = false }) {
  return <a className={`brand ${light ? 'brand-light' : ''}`} href="#/" aria-label="Egiye home">
    <span className="brand-mark"><span /><span /><span /></span>
    <span className="brand-word">Egiye</span>
  </a>;
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [formMessage, setFormMessage] = useState('');

  useEffect(() => {
    const change = () => {
      setRoute(readRoute());
      setMobileOpen(false);
      setNoticeOpen(false);
      setFormMessage('');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  if (route === 'login' || route === 'register') {
    return <AuthPage mode={route} message={formMessage} onSubmit={() => setFormMessage('Accounts are not connected yet. Your details have not been saved.')} />;
  }
  if (route === 'home') return <LandingPage />;

  const active = sections.find((item) => item.id === route) || sections[0];
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  return <div className="app-shell">
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-head"><Logo /><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={19} /></button></div>
      <a href="#/dashboard" className="workspace-switch"><span className="workspace-icon">S</span><span><strong>Study space</strong><small>Personal workspace</small></span><ChevronDown size={15} /></a>
      <div className="nav-caption">YOUR SPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {sections.map(({ id, label, icon: Icon }) => <a key={id} href={`#/${id}`} onClick={() => setMobileOpen(false)} className={`nav-link ${route === id ? 'nav-active' : ''}`} aria-current={route === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === 'tasks' && <span className="nav-count">4</span>}
        </a>)}
      </nav>
      <div className="sidebar-bottom"><div className="tip-card"><div className="tip-icon"><Sparkles size={15} /></div><strong>Small steps add up.</strong><p>A little progress each day goes a long way.</p><span className="tip-dots"><i /><i /><i /></span></div>
        <a href="#/settings" className="profile-row"><span className="avatar">AR</span><span className="profile-name"><strong>Alex Rahman</strong><small>Student account</small></span><MoreHorizontal size={18} /></a>
      </div>
    </aside>

    <div className="main-frame">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button><div className="crumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{active.label}</strong></div></div>
        <div className="topbar-right"><span className="top-date">{date}</span><div className="notice-wrap"><button className={`icon-button notification-button ${noticeOpen ? 'notice-active' : ''}`} aria-label="Notifications" aria-expanded={noticeOpen} onClick={() => setNoticeOpen(!noticeOpen)}><Bell size={19} /><i /></button>
          {noticeOpen && <div className="notice-popover"><div className="notice-title">Notifications <span>0 new</span></div><div className="notice-empty"><span><Bell size={17} /></span><strong>You’re all caught up</strong><small>New updates will appear here.</small></div></div>}</div>
          <a href="#/settings" className="top-profile"><span className="avatar avatar-small">AR</span><ChevronDown size={14} /></a></div>
      </header>
      <main className="app-content">{route === 'dashboard' ? <Dashboard /> : <PlaceholderPage data={descriptions[active.id] || descriptions.planner} icon={active.icon} />}</main>
    </div>
  </div>;
}

function readRoute() {
  const value = window.location.hash.replace(/^#\/?/, '').split('/')[0];
  return value || 'home';
}

function LandingPage() {
  return <div className="landing">
    <header className="landing-nav"><Logo /><nav><a href="#features" onClick={(e)=>{e.preventDefault();document.getElementById('features')?.scrollIntoView({behavior:'smooth'});}}>What you can do</a><a href="#/login">Log in</a><a className="landing-cta" href="#/register">Get started <ArrowRight size={16} /></a></nav></header>
    <main>
      <section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot" /> YOUR LEARNING, WITH DIRECTION</div><h1>Make space for<br />your <em>next step.</em></h1><p className="hero-lede">A calmer way to organise your studies, build momentum and see how far you’ve come.</p><div className="hero-actions"><a className="primary-button" href="#/register">Get started for free <ArrowRight size={17} /></a><a className="text-link" href="#/login">I already have an account <ArrowUpRight size={16} /></a></div><div className="hero-note"><span className="note-avatars"><i>A</i><i>M</i><i>S</i></span><span>Made for the way <strong>you</strong> learn</span></div></div>
        <div className="hero-art" aria-label="Preview of the Egiye study dashboard"><div className="art-glow" /><div className="preview-window"><div className="preview-top"><div className="preview-brand"><span className="tiny-mark"><i /><i /><i /></span>Egiye</div><div className="preview-dots"><i /><i /><i /></div></div><div className="preview-body"><div className="preview-greeting"><div><span>MONDAY, OCTOBER 21</span><h3>A good day to make progress.</h3></div><span className="preview-avatar">A</span></div><div className="preview-cards"><div className="preview-stat"><small>STUDY TIME</small><strong>2<span>h</span> 40<span>m</span></strong><div className="mini-bars">{[25,43,33,58,40,72,52,87,60,100,72,91].map((h,i)=><i key={i} style={{height:`${h}%`}} />)}</div></div><div className="preview-stat preview-progress"><small>WEEKLY GOAL</small><div className="progress-ring"><span>68<small>%</small></span></div><b>4 of 6 hours</b></div></div><div className="preview-plan-head"><strong>Up next</strong><span>View plan <ArrowRight size={11} /></span></div><div className="preview-event"><span className="event-color" /><div><strong>Biology · Cell structure</strong><small>Review notes · 45 min</small></div><span className="event-time">10:30</span></div><div className="preview-event"><span className="event-color event-gold" /><div><strong>Mathematics · Functions</strong><small>Practice problems · 30 min</small></div><span className="event-time">11:30</span></div></div></div><div className="floating-streak"><span><TrendingUp size={17} /></span><div><strong>One day at a time</strong><small>Steady progress feels good</small></div><ArrowUpRight size={15} /></div><div className="floating-check"><Check size={16} /></div></div>
      </section>
      <section className="trust-strip"><span>YOUR STUDY LIFE, IN ONE PLACE</span><div><i><CalendarDays size={17} /> Thoughtful planning</i><i><BookOpen size={17} /> Focused learning</i><i><TrendingUp size={17} /> Visible progress</i></div></section>
      <section className="feature-section" id="features"><div className="feature-intro"><div className="eyebrow">A LITTLE MORE CLARITY</div><h2>Make your effort<br />work <em>for you.</em></h2><p>Good study habits grow from small, repeatable steps. Egiye is being built to help you make those steps feel simpler.</p><a href="#/register" className="text-link">Take your first step <ArrowRight size={15} /></a></div><div className="feature-grid"><Feature icon={CalendarDays} number="01" title="Plan with intention" text="Shape your week around the subjects and priorities that matter." /><Feature icon={Clock3} number="02" title="Find your focus" text="Create a little room for distraction-free learning, one session at a time." /><Feature icon={TrendingUp} number="03" title="Notice your progress" text="See your effort add up and find a rhythm that works for you." /><Feature icon={Sparkles} number="04" title="Keep growing" text="A personal study space designed to grow with your learning journey." /></div></section>
      <section className="closing-banner"><div><span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span><h2>Let’s make progress<br />feel <em>possible.</em></h2></div><a className="primary-button button-cream" href="#/register">Create your free account <ArrowRight size={17} /></a><div className="closing-orbit orbit-one" /><div className="closing-orbit orbit-two" /></section>
    </main>
    <footer className="landing-footer"><Logo /><span>Plan Better. Learn Better. Move Forward.</span><small>© 2026 Egiye</small></footer>
  </div>;
}

function Feature({ icon: Icon, number, title, text }) {
  return <article className="feature-card"><div className="feature-card-top"><span className="feature-icon"><Icon size={18} /></span><small>{number}</small></div><h3>{title}</h3><p>{text}</p></article>;
}

function Dashboard() {
  const bars = [38,52,43,68,48,74,54,83,62,72,47,88,57,75,49,91,61,81,53,72,45,64,42,78,55,93,61,75];
  const today = new Date();
  const todayLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(today);
  const todayLongLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(today);
  const weekLabel = (daysAgo) => {
    const date = new Date(today);
    date.setDate(date.getDate() - daysAgo);
    return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date);
  };
  return <div className="dashboard"><div className="dash-heading"><div><div className="eyebrow dash-eyebrow">{todayLongLabel.toUpperCase()}</div><h1>Good morning, Alex <span className="wave">✳</span></h1><p>A fresh week, a fresh chance to move forward.</p></div><a className="primary-button dash-action" href="#/planner"><Plus size={17} /> Plan a study session</a></div>
    <div className="sample-banner"><span><Sparkles size={15} /></span><p><strong>Sample dashboard</strong> — this preview uses an example account, figures and activities. No account is connected.</p><button aria-label="Dismiss sample data note" onClick={(e) => e.currentTarget.parentElement.remove()}><X size={16} /></button></div>
    <section className="stats-grid" aria-label="Study overview"><StatCard title="Study time" value="2h 40m" note="Today so far" icon={Clock3} tone="green" trend="+25 min" /><StatCard title="Tasks completed" value="3 of 5" note="2 still to go" icon={Check} tone="gold" trend="This week" /><StatCard title="Current streak" value="4 days" note="Keep your rhythm" icon={TrendingUp} tone="blue" trend="Your best: 8" /><StatCard title="Weekly goal" value="68%" note="4h 05m of 6h" icon={Target} tone="rose" trend="1h 55m left" /></section>
    <div className="dash-columns"><section className="panel weekly-panel"><div className="panel-heading"><div><h2>Your study rhythm</h2><p>A little consistency goes a long way.</p></div><span className="period-select">This week</span></div><div className="chart-summary"><strong>8h 20m</strong><span><span className="trend-pill"><ArrowUpRight size={13} /> 12%</span> from last week</span></div><div className="bar-chart" aria-label="Sample study hours over the past four weeks"><div className="chart-ylabels"><span>4h</span><span>3h</span><span>2h</span><span>1h</span><span>0</span></div><div className="chart-area"><div className="chart-grid"><i /><i /><i /><i /><i /></div><div className="chart-bars">{bars.map((height,index)=><span key={index} className={`${index > 20 ? 'bar-current' : ''} ${index === 25 ? 'bar-highlight' : ''}`} style={{height:`${height}%`}} />)}</div><div className="chart-days"><span>{weekLabel(21)}</span><span>{weekLabel(14)}</span><span>{weekLabel(7)}</span><span>{weekLabel(0)}</span></div></div></div></section>
      <section className="panel today-panel"><div className="panel-heading"><div><h2>Today’s plan</h2><p>{todayLabel}</p></div><a className="panel-link" href="#/planner">Full plan <ArrowRight size={14} /></a></div><div className="timeline"><Timeline time="09:00" title="Biology: Cell structure" subtitle="Review notes · 45 min" color="green" done /><Timeline time="10:30" title="Mathematics: Functions" subtitle="Practice problems · 30 min" color="gold" /><Timeline time="13:00" title="English: Reading" subtitle="Chapter 4 · 40 min" color="blue" /></div><a className="add-activity" href="#/planner"><Plus size={15} /> Add an activity</a></section></div>
    <div className="dash-columns lower-columns"><section className="panel subjects-panel"><div className="panel-heading"><div><h2>Subject progress</h2><p>Sample progress for this week</p></div><a className="panel-link" href="#/subjects">All subjects <ArrowRight size={14} /></a></div><Subject name="Biology" meta="3 study sessions" percent="78%" width="78%" tone="green" initials="BI" /><Subject name="Mathematics" meta="2 study sessions" percent="56%" width="56%" tone="gold" initials="MA" /><Subject name="English" meta="1 study session" percent="34%" width="34%" tone="blue" initials="EN" /></section>
      <section className="panel tasks-panel"><div className="panel-heading"><div><h2>On your list</h2><p>A few things to keep in mind</p></div><a className="panel-link" href="#/tasks">See all <ArrowRight size={14} /></a></div><TaskItem title="Finish biology mind map" subtitle="Biology · Today" checked /><TaskItem title="Review function exercises" subtitle="Mathematics · Today" /><TaskItem title="Read chapter four" subtitle="English · Tomorrow" /><div className="task-footer"><span>Sample tasks · 2 remaining</span><ArrowDownRight size={15} /></div></section></div>
    <footer className="dash-footer"><span>Keep showing up for yourself.</span><span>Egiye · Plan Better. Learn Better. Move Forward.</span></footer>
  </div>;
}

function StatCard({ title, value, note, icon: Icon, tone, trend }) {
  return <article className="stat-card"><div className="stat-top"><span>{title}</span><span className={`stat-icon ${tone}`}><Icon size={17} /></span></div><strong className="stat-value">{value}</strong><div className="stat-bottom"><span>{note}</span><span className="stat-trend">{trend}</span></div></article>;
}

function Timeline({ time, title, subtitle, color, done }) {
  return <div className={`timeline-row ${done ? 'timeline-done' : ''}`}><span className="timeline-time">{time}</span><span className={`timeline-dot ${color}`}>{done && <Check size={10} />}</span><div className="timeline-info"><strong>{title}</strong><small>{subtitle}</small></div>{done && <span className="done-label">DONE</span>}</div>;
}

function Subject({ name, meta, percent, width, tone, initials }) {
  return <div className="subject-row"><span className={`subject-avatar ${tone}`}>{initials}</span><div className="subject-main"><div className="subject-label"><strong>{name}</strong><span>{meta}</span></div><div className={`subject-track ${tone}`}><i style={{width}} /></div></div><strong className="subject-percent">{percent}</strong></div>;
}

function TaskItem({ title, subtitle, checked }) {
  return <div className={`task-item ${checked ? 'task-checked' : ''}`}><span className={`task-check ${checked ? 'checked' : ''}`}>{checked && <Check size={13} />}</span><div><strong>{title}</strong><small>{subtitle}</small></div><MoreHorizontal className="task-more" size={17} aria-hidden="true" /> </div>;
}

function PlaceholderPage({ data, icon: Icon }) {
  const [title, description] = data;
  return <div className="placeholder-page"><div className="placeholder-breadcrumb"><a href="#/dashboard">Dashboard</a><span>/</span>{title}</div><div className="placeholder-content"><div className="placeholder-icon"><Icon size={25} strokeWidth={1.6} /></div><div className="eyebrow">YOUR LEARNING SPACE</div><h1>{title}</h1><p>{description}</p><div className="coming-card"><span className="coming-symbol"><Sparkles size={17} /></span><div><strong>A little more room to grow</strong><p>This section is part of the Egiye foundation. Its study tools will be introduced in a future phase.</p></div></div><a href="#/dashboard" className="text-link"><ArrowLeft size={15} /> Back to your dashboard</a></div></div>;
}

function AuthPage({ mode, message, onSubmit }) {
  const isLogin = mode === 'login';
  return <div className="auth-page"><div className="auth-side"><a href="#/" className="auth-back"><ArrowLeft size={16} /> Back to home</a><div className="auth-art"><span className="auth-sun" /><span className="auth-line line-a" /><span className="auth-line line-b" /><span className="auth-plant">✳</span><span className="auth-quote">“Progress happens<br />one step at a time.”</span><span className="auth-quote-caption">A reminder from Egiye</span></div><div className="auth-side-foot">Plan Better. Learn Better. Move Forward.</div></div><main className="auth-main"><div className="auth-form-wrap"><Logo /><div className="auth-heading"><div className="eyebrow">A SPACE FOR YOUR NEXT STEP</div><h1>{isLogin ? 'Welcome back.' : 'Begin where you are.'}</h1><p>{isLogin ? 'Sign in to pick up where you left off.' : 'Create an account and make room for progress.'}</p></div><form onSubmit={(event) => { event.preventDefault(); onSubmit(); }}><label>Email address<div className="input-wrap"><Mail size={17} /><input type="email" placeholder="you@example.com" required autoComplete="email" /></div></label><label>Password<div className="input-wrap"><LockKeyhole size={17} /><input type="password" placeholder="At least 8 characters" minLength="8" required autoComplete={isLogin ? 'current-password' : 'new-password'} /></div></label>{!isLogin && <label>Confirm password<div className="input-wrap"><LockKeyhole size={17} /><input type="password" placeholder="Enter your password again" minLength="8" required autoComplete="new-password" /></div></label>}<div className="auth-demo-note">Demo only · Account details are not stored or sent.</div><button className="primary-button auth-submit" type="submit">{isLogin ? 'Sign in' : 'Create account'} <ArrowRight size={17} /></button>{message && <div className="form-message" role="status"><CircleHelp size={16} />{message}</div>}</form><div className="auth-switch">{isLogin ? 'New to Egiye?' : 'Already have an account?'} <a href={isLogin ? '#/register' : '#/login'}>{isLogin ? 'Create an account' : 'Sign in'}</a></div><div className="auth-legal">Account access will be available in a future phase.</div></div><div className="auth-mobile-foot"><Logo /><span>Plan Better. Learn Better. Move Forward.</span></div></main></div>;
}

export default App;
