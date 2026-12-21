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
    { id: 'feature-ai', icon: Sparkles, title: 'AI Study Recommendations', text: 'Future personalised suggestions can help you decide what to focus on next.' },
  ];
  const navTo = (event, id) => {
    event.preventDefault();
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const linkTo = (id, label, className = '') => <a className={className} href={`#${id}`} onClick={(event) => navTo(event, id)}>{label}</a>;

  return <div className="landing public-site" id="home">
    <header className="public-nav">
      <div className="public-nav-inner"><Logo />
        <button className="public-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        <nav className={`public-links ${menuOpen ? 'public-links-open' : ''}`} aria-label="Public navigation">
          {linkTo('home', 'Home')}{linkTo('features', 'Features')}{linkTo('how-it-works', 'How It Works')}{linkTo('about', 'About')}
          <a href="#/login" onClick={() => setMenuOpen(false)}>Login</a>
          <a className="public-nav-cta" href="#/register" onClick={() => setMenuOpen(false)}>Get Started Free <ArrowRight size={15} /></a>
        </nav>
      </div>
    </header>

    <main>
      <section className="public-hero" aria-labelledby="hero-heading">
        <div className="public-hero-copy"><div className="public-eyebrow"><span /> PLAN · STUDY · TRACK · IMPROVE</div>
          <h1 id="hero-heading">Plan your studies.<br />Move forward <em>with intent.</em></h1>
          <p>Egiye brings your subjects, study plans and completed work together—so you can see what you did, what’s next and where to focus.</p>
          <div className="public-hero-actions"><a className="primary-button" href="#/register">Get Started Free <ArrowRight size={17} /></a>{linkTo('features', <>Explore Features <ArrowDownRight size={16} /></>, 'public-secondary-link')}</div>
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

      <section className="public-ribbon" aria-label="Egiye learning cycle"><span>A CLEARER STUDY ROUTINE</span><div><i><CalendarDays size={16} /> A plan you can follow</i><b>→</b><i><Check size={16} /> Work you can track</i><b>→</b><i><TrendingUp size={16} /> Progress you can learn from</i></div></section>

      <section className="public-section steps-section" id="how-it-works" aria-labelledby="steps-heading">
        <div className="section-heading"><div><div className="public-eyebrow">A SIMPLE LEARNING LOOP</div><h2 id="steps-heading">A better routine, <em>step by step.</em></h2></div><p>Connect the work you plan with the work you complete, then use what you learn to plan the next week.</p></div>
        <div className="steps-grid">{steps.map(({ number, type, icon: Icon, title, text }) => <article className="step-card" key={number}><div className="step-card-head"><span className="step-number">{number}</span><span className="step-icon"><Icon size={18} /></span></div><StepIllustration type={type} /><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>

      <section className="public-section capabilities-section" id="features" aria-labelledby="features-heading">
        <div className="section-heading"><div><div className="public-eyebrow">YOUR LEARNING, IN ONE PLACE</div><h2 id="features-heading">Tools for the whole <em>study cycle.</em></h2></div><p>From organising a subject to reviewing your progress, Egiye is designed to make each part of studying easier to manage.</p></div>
        <div className="capability-grid">{capabilities.map((item, index) => <CapabilityCard key={item.id} item={item} index={index} />)}</div>
        <p className="capability-note"><Sparkles size={15} /> These are planned capabilities; some are still in development.</p>
      </section>

      <section className="dashboard-showcase" id="dashboard-preview" aria-labelledby="preview-heading">
        <div className="showcase-copy"><div className="public-eyebrow">A LOOK INSIDE EGIYE</div><h2 id="preview-heading">See the plan.<br />See what <em>happened.</em></h2><p>Bring today’s study time, completed work, subject progress and upcoming activities into one calm view.</p><span className="illustrative-label"><span /> Illustrative dashboard preview</span><ul><li><Check size={15} /> Study hours and daily completion</li><li><Check size={15} /> Progress across your subjects</li><li><Check size={15} /> Weekly rhythm and what’s up next</li></ul></div>
        <DashboardShowcase />
      </section>

      <section className="public-section why-section" id="about" aria-labelledby="why-heading">
        <div className="why-visual"><div className="why-visual-top"><span className="why-symbol"><TrendingUp size={19} /></span><span>PLANNED & ACTUAL</span></div><div className="why-metric"><strong>3 <i>of</i> 4</strong><span>planned sessions completed</span></div><div className="why-compare"><span>PLANNED</span><div><i style={{width:'80%'}} /></div><strong>4</strong></div><div className="why-compare actual"><span>COMPLETED</span><div><i style={{width:'60%'}} /></div><strong>3</strong></div><div className="why-insight"><span><Sparkles size={14} /></span><p>Biology has had less study time this week.</p></div></div>
        <div className="why-copy"><div className="public-eyebrow">MORE THAN A CHECKLIST</div><h2 id="why-heading">Connect your <em>intention</em> to your effort.</h2><p>A to-do list can tell you what’s next. A calendar can show you when. Egiye is designed to bring your plan and your completed study together, so you can make more informed choices.</p><div className="why-benefits"><div><span>01</span><strong>Compare planned and completed study</strong></div><div><span>02</span><strong>Spot subjects that need more attention</strong></div><div><span>03</span><strong>Make learning progress measurable</strong></div><div><span>04</span><strong>Build consistency through small adjustments</strong></div></div></div>
      </section>

      <section className="public-final-cta"><div className="cta-decoration cta-decoration-one" /><div className="cta-decoration cta-decoration-two" /><div className="public-eyebrow">YOUR NEXT STEP STARTS HERE</div><h2>Make a plan.<br />Move forward <em>with purpose.</em></h2><p>Bring a little more direction to your study week.</p><a className="primary-button cta-light-button" href="#/register">Get Started Free <ArrowRight size={17} /></a></section>
    </main>

    <footer className="public-footer">
      <div className="footer-main"><div className="footer-brand-column"><Logo /><p>A clearer way to plan, study, track and improve—one step at a time.</p><span>Plan Better. Learn Better. Move Forward.</span></div>
        <div className="footer-link-column"><strong>Explore</strong>{linkTo('home','Home')}{linkTo('features','Features')}{linkTo('how-it-works','How It Works')}{linkTo('about','About')}</div>
        <div className="footer-link-column"><strong>Features</strong>{linkTo('feature-planner','Study Planner')}{linkTo('feature-subjects','Subjects & Topics')}{linkTo('feature-tasks','Task Tracking')}{linkTo('feature-timer','Focus Timer')}{linkTo('feature-analytics','Study Analytics')}{linkTo('feature-revision','Revision Management')}{linkTo('feature-exams','Examinations')}{linkTo('feature-goals','Personal Goals')}{linkTo('feature-ai','AI Recommendations')}</div>
        <div className="footer-link-column footer-contact" id="contact"><strong>Contact</strong><span>Contact details coming soon.</span><a href="#/login">Login</a><a href="#/register">Get Started Free</a></div>
      </div>
      <div className="footer-legal-notes"><p id="privacy">Privacy Policy placeholder: details will be published before account access is available.</p><p id="terms">Terms of Service placeholder: terms will be published before account access is available.</p><div><a href="#privacy" onClick={(event) => navTo(event,'privacy')}>Privacy Policy</a><a href="#terms" onClick={(event) => navTo(event,'terms')}>Terms of Service</a><span>© {new Date().getFullYear()} Egiye</span></div></div>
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
