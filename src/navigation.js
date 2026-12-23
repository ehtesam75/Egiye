const appRoutes = new Set([
  'analytics', 'dashboard', 'examinations', 'forgot-password', 'goals', 'habits',
  'login', 'onboarding', 'planner', 'privacy', 'register', 'resources', 'revision',
  'settings', 'study-mode', 'subjects', 'tasks', 'terms', 'verify-email',
]);

export function navigate(path) {
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }

  const destination = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (destination === current) return;

  window.history.pushState({}, '', destination);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function handleAppLinkClick(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;

  const url = new URL(link.href);
  if (url.origin !== window.location.origin) return;
  const isLegacyRoute = url.hash.startsWith('#/');
  if (url.hash && !isLegacyRoute && url.pathname === window.location.pathname) return;

  const destination = isLegacyRoute ? new URL(url.hash.slice(1), url.origin) : url;
  const route = destination.pathname.split('/').filter(Boolean)[0] || 'home';
  if (route !== 'home' && !appRoutes.has(route)) return;

  event.preventDefault();
  navigate(`${destination.pathname}${destination.search}${isLegacyRoute ? '' : url.hash}`);
}
