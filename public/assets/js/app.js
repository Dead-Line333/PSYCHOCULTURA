import { mountTripBackground } from './background.js';
import { api, ApiError } from './api.js';
import {
  DEFAULT_LOCALE, t, normalizeLocale, routePath, searchPath, deskPath, categoryPath, loginPath,
} from './i18n.js';
import { switchLocalePath, prefixedPath } from './route.js';
import { parseRoute } from './route.js';
import { renderHeader, renderFooter, loadingScreen, errorState, emptyState, escapeHtml } from './ui.js';
import { showToast } from './toast.js';
import { confirmDialog, closeAllDialogs } from './dialog.js';
import { renderHome } from './pages/home.js';
import { renderArchive, renderSearch } from './pages/archive.js';
import { renderCategories } from './pages/categories.js';
import { renderCategory } from './pages/category.js';
import { renderTags } from './pages/tags.js';
import { renderTimeline } from './pages/timeline.js';
import { renderArticle } from './pages/article.js';
import { renderEditor } from './pages/editor.js';
import { renderDesk } from './pages/desk.js';
import { renderLogin } from './pages/login.js';
import { getAuth, can, isAuthenticated, refreshAuth, logoutAdminAccount, markAuthExpired } from './auth.js';

const main = document.getElementById('main');
const appRoot = document.getElementById('app');
const headerRoot = document.getElementById('site-header');
const footerRoot = document.getElementById('site-footer');
const motionHost = document.querySelector('[data-trip-canvas]');

let siteSettings = {};
let currentRoute = null;
let currentPathKey = '';
let routeToken = 0;
let pageSetup = null;
let unsaved = false;
let randomBusy = false;
let backgroundHandle = null;
let currentCleanup = null;
let drawerOpener = null;
const drawerCategoryCache = { zh: null, en: null };
let drawerCategoryToken = 0;
const THEME_KEY = 'psychocultura-theme';

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function syncThemeButtons(locale = currentRoute?.locale || DEFAULT_LOCALE) {
  const copy = t(locale);
  const theme = currentTheme();
  const light = theme === 'light';
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.setAttribute('aria-pressed', String(light));
    button.setAttribute('aria-label', light ? copy.switchToNight : copy.switchToDay);
    const label = button.querySelector('[data-theme-label]');
    if (label) label.textContent = light ? copy.dayMode : copy.nightMode;
    const icon = button.querySelector('[data-theme-icon]');
    if (icon) icon.textContent = light ? '☀' : '☾';
  }
}

function applyTheme(theme, { persist = true } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#e8ddc9' : '#12002a');
  if (persist) {
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private context */ }
  }
  syncThemeButtons();
}

const pageResolvers = {
  home: renderHome,
  archive: renderArchive,
  search: renderSearch,
  categories: renderCategories,
  category: renderCategory,
  tags: renderTags,
  timeline: renderTimeline,
  article: renderArticle,
  editor: renderEditor,
  desk: renderDesk,
  login: renderLogin,
};

function pathKey() {
  return `${location.pathname}${location.search}`;
}

function syncMotionButtons(locale) {
  if (!backgroundHandle) return;
  const copy = t(locale);
  const running = backgroundHandle.running;
  for (const button of document.querySelectorAll('[data-motion-toggle]')) {
    button.setAttribute('aria-pressed', String(!running));
    const label = button.querySelector('[data-motion-label]');
    if (label) label.textContent = running ? copy.pauseMotion : copy.resumeMotion;
    const icon = button.querySelector('[data-motion-icon]');
    if (icon) icon.textContent = running ? 'Ⅱ' : '▶';
  }
}

function updateClock(locale = currentRoute?.locale || DEFAULT_LOCALE) {
  const clock = document.querySelector('[data-clock]');
  if (!clock) return;
  const now = new Date();
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(now);
  const zone = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', timeZoneName: 'short',
  }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value || '';
  clock.textContent = `${time} ${zone}`.trim();
}

function drawerElement() {
  return document.querySelector('[data-site-drawer]');
}

function drawerMenuButton() {
  return document.querySelector('[data-menu-open]');
}

function setBackgroundInert(value) {
  for (const element of [document.getElementById('main'), document.getElementById('site-footer'), document.querySelector('.mobile-bar')]) {
    if (!element) continue;
    if (value) element.setAttribute('inert', '');
    else element.removeAttribute('inert');
  }
}

function closeMobileDrawer({ restoreFocus = true } = {}) {
  const drawer = drawerElement();
  if (!drawer) return;
  const wasOpen = document.body.classList.contains('drawer-open');
  document.body.classList.remove('drawer-open');
  drawer.setAttribute('aria-hidden', 'true');
  drawer.setAttribute('inert', '');
  setBackgroundInert(false);
  drawerMenuButton()?.setAttribute('aria-expanded', 'false');
  if (wasOpen && restoreFocus) {
    const focusTarget = drawerOpener instanceof HTMLElement && drawerOpener.isConnected
      ? drawerOpener
      : drawerMenuButton();
    if (focusTarget) requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
  }
  drawerOpener = null;
}

function openMobileDrawer() {
  const drawer = drawerElement();
  if (!drawer) return;
  drawerOpener = document.activeElement;
  drawer.removeAttribute('inert');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  setBackgroundInert(true);
  drawerMenuButton()?.setAttribute('aria-expanded', 'true');
  hydrateDrawerCategories(currentRoute?.locale || DEFAULT_LOCALE, { force: true });
  requestAnimationFrame(() => {
    drawer.querySelector('[data-menu-close]')?.focus({ preventScroll: true });
  });
}

function renderDrawerCategories(categories, locale) {
  const list = document.querySelector('[data-drawer-category-list]');
  if (!list) return;
  const copy = t(locale);
  if (!categories?.length) {
    list.innerHTML = `<p class="drawer-loading">${escapeHtml(copy.drawerNoCategories)}</p>`;
    return;
  }
  const activeCategory = currentRoute?.routeName === 'category' ? currentRoute.params.slug : null;
  list.innerHTML = categories.map((category, index) => {
    const active = category.slug === activeCategory;
    return `
    <a class="drawer-category-row ${active ? 'is-active' : ''}" href="${categoryPath(locale, category.slug)}" data-drawer-link ${active ? 'aria-current="page"' : ''}>
      <span class="drawer-category-swatch" style="--accent:${escapeHtml(category.accent || '#ff2e88')}"></span>
      <span class="drawer-row-copy">
        <span class="drawer-row-label">${escapeHtml(category.name)}</span>
        <span class="drawer-row-sub">${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)} · ${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span>
      </span>
      <span class="drawer-chevron" aria-hidden="true">›</span>
    </a>
  `;
  }).join('');
}

async function hydrateDrawerCategories(locale = currentRoute?.locale || DEFAULT_LOCALE, { force = false } = {}) {
  if (!document.querySelector('[data-drawer-category-list]')) return;
  const targetLocale = normalizeLocale(locale);
  const token = ++drawerCategoryToken;
  let categories = drawerCategoryCache[targetLocale];
  if (categories?.length) renderDrawerCategories(categories, targetLocale);
  if (!force && categories) return;
  try {
    const data = await api.categories(targetLocale);
    if (token !== drawerCategoryToken) return;
    categories = data.items || [];
    drawerCategoryCache[targetLocale] = categories;
    if (currentRoute?.locale === targetLocale) renderDrawerCategories(categories, targetLocale);
  } catch {
    if (token !== drawerCategoryToken) return;
    const copy = t(targetLocale);
    const list = document.querySelector('[data-drawer-category-list]');
    if (list && !categories?.length) list.innerHTML = `<p class="drawer-loading">${escapeHtml(copy.drawerNoCategories)}</p>`;
  }
}

function trapDrawerFocus(event) {
  if (event.key !== 'Tab' || !document.body.classList.contains('drawer-open')) return;
  const drawer = drawerElement();
  if (!drawer) return;
  const focusable = [...drawer.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.hasAttribute('inert') && el.getClientRects().length > 0);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function renderChrome(locale, route) {
  const auth = getAuth();
  headerRoot.innerHTML = renderHeader({ locale, route, settings: siteSettings, auth });
  footerRoot.innerHTML = renderFooter({ locale, route, settings: siteSettings, auth });
  syncMotionButtons(locale);
  syncThemeButtons(locale);
  updateClock(locale);
}

function setLoading(locale) {
  main.setAttribute('aria-busy', 'true');
  appRoot.innerHTML = loadingScreen(locale);
}

function installRevealObserver(root) {
  const items = root.querySelectorAll('[data-reveal]');
  if (!('IntersectionObserver' in window)) {
    items.forEach((item) => { item.dataset.revealed = 'true'; });
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.dataset.revealed = 'true';
        observer.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  items.forEach((item) => observer.observe(item));
}

function notFoundPage(locale) {
  const copy = t(locale);
  return {
    html: `<section class="notfound">${emptyState({
      title: copy.notFoundTitle,
      text: copy.notFoundText,
      action: `<a class="btn btn-primary" href="${routePath(locale)}">${escapeHtml(copy.backHome)}</a>`,
    })}</section>`,
    title: `${copy.notFoundTitle} — PSYCHOCULTURA`,
  };
}

function buildContext(locale, route) {
  const paths = {
    home: routePath(locale),
    archive: routePath(locale, ['archive']),
    categories: routePath(locale, ['categories']),
    timeline: routePath(locale, ['timeline']),
    tags: routePath(locale, ['tags']),
    search: routePath(locale, ['search']),
    desk: deskPath(locale),
  };
  return {
    locale,
    route,
    query: route.query,
    paths,
    navigate,
    auth: getAuth(),
    can,
    refresh: () => renderRoute({ preserveScroll: true, fromRefresh: true }),
    setUnsaved(value) { unsaved = Boolean(value); },
    isUnsaved: () => unsaved,
  };
}

async function leaveGuard() {
  if (!unsaved) return true;
  const locale = currentRoute?.locale || DEFAULT_LOCALE;
  const copy = t(locale);
  return confirmDialog({
    title: copy.unsavedShort,
    text: copy.unsavedChanges,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    danger: false,
  });
}

async function navigate(url, { replace = false, preserveScroll = false, fromRefresh = false } = {}) {
  const target = new URL(url, location.origin);
  if (target.origin !== location.origin) {
    location.href = target.href;
    return;
  }
  const destination = `${target.pathname}${target.search}${target.hash}`;
  const here = `${location.pathname}${location.search}${location.hash}`;
  if (destination === here) {
    if (target.hash) {
      const el = document.querySelector(target.hash);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return;
  }
  if (!fromRefresh && !(await leaveGuard())) return;
  closeMobileDrawer({ restoreFocus: false });
  unsaved = false;
  if (replace) history.replaceState({}, '', destination);
  else history.pushState({}, '', destination);
  await renderRoute({ preserveScroll });
}

async function fetchRandomAndGo(locale) {
  if (randomBusy) return;
  randomBusy = true;
  const copy = t(locale);
  showToast(copy.randomLoading);
  try {
    const article = await api.random(locale);
    await navigate(`/${locale}/article/${encodeURIComponent(article.slug)}`);
  } catch (error) {
    showToast(error.message || copy.randomError, 'warning');
  } finally {
    randomBusy = false;
  }
}

function resolvePage(locale, route) {
  const resolver = pageResolvers[route.routeName];
  if (!resolver) return notFoundPage(locale);
  return resolver(buildContext(locale, route));
}

async function renderRoute({ preserveScroll = false, fromRefresh = false } = {}) {
  const token = ++routeToken;
  let route = parseRoute(location.pathname, location.search);

  // A bare URL is interpreted in the archive's default language.
  if (!route.hasLocale) {
    const suffix = location.pathname === '/' ? '' : location.pathname;
    const target = prefixedPath(DEFAULT_LOCALE, suffix, location.search, location.hash);
    history.replaceState({}, '', target);
    route = parseRoute(location.pathname, location.search);
  }

  const locale = normalizeLocale(route.locale);
  const protectedRoute = route.routeName === 'editor' || route.routeName === 'desk';
  if (protectedRoute && !isAuthenticated()) {
    const next = `${location.pathname}${location.search}`;
    history.replaceState({}, '', loginPath(locale, next));
    route = parseRoute(location.pathname, location.search);
  } else if (route.routeName === 'login' && isAuthenticated()) {
    history.replaceState({}, '', deskPath(locale));
    route = parseRoute(location.pathname, location.search);
  }
  currentRoute = route;
  currentPathKey = pathKey();
  document.documentElement.lang = locale === 'zh' ? 'zh-Hant' : 'en';
  const skip = document.querySelector('.skip-link');
  if (skip) skip.textContent = t(locale).skipToContent;
  document.documentElement.dataset.locale = locale;
  document.body.dataset.page = route.routeName;

  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch { /* page cleanup must not block navigation */ }
    currentCleanup = null;
  }
  closeAllDialogs();
  closeMobileDrawer({ restoreFocus: false });
  const previousScroll = window.scrollY;
  renderChrome(locale, route);
  hydrateDrawerCategories(locale);
  setLoading(locale);
  if (!preserveScroll) window.scrollTo(0, 0);

  try {
    if (route.routeName === '404' || route.routeName === 'unprefixed') {
      throw Object.assign(new Error(t(locale).notFoundTitle), { pageNotFound: true });
    }
    const result = await resolvePage(locale, route);
    if (token !== routeToken) return;
    if (!result) throw new Error('Empty page result');

    appRoot.innerHTML = result.html;
    document.title = result.title || 'PSYCHOCULTURA';
    const meta = document.querySelector('meta[name="description"]');
    if (meta && result.description) meta.setAttribute('content', result.description);
    main.setAttribute('aria-busy', 'false');

    pageSetup = typeof result.setup === 'function' ? result.setup : null;
    if (pageSetup) await pageSetup(appRoot, buildContext(locale, route));
    currentCleanup = typeof result.cleanup === 'function' ? result.cleanup : null;
    installRevealObserver(appRoot);

    if (preserveScroll && fromRefresh) {
      window.scrollTo({ top: previousScroll, behavior: 'instant' });
    } else if (location.hash) {
      requestAnimationFrame(() => {
        const target = document.querySelector(location.hash);
        if (target) target.scrollIntoView({ block: 'start' });
        else window.scrollTo(0, 0);
      });
    } else if (!preserveScroll) {
      window.scrollTo(0, 0);
    }
    main.focus({ preventScroll: true });
    syncMotionButtons(locale);
    syncThemeButtons(locale);
    updateClock(locale);
    if (route.routeName !== 'editor') unsaved = false;
  } catch (error) {
    if (token !== routeToken) return;
    currentCleanup?.();
    currentCleanup = null;
    if (error?.pageNotFound || (error instanceof ApiError && error.status === 404)) {
      const fallback = notFoundPage(locale);
      appRoot.innerHTML = fallback.html;
      document.title = fallback.title;
    } else {
      console.error(error);
      appRoot.innerHTML = errorState({ locale, message: error?.message || '' });
      document.title = `${t(locale).errorTitle} — PSYCHOCULTURA`;
    }
    main.setAttribute('aria-busy', 'false');
    installRevealObserver(appRoot);
    if (!preserveScroll) window.scrollTo(0, 0);
    syncMotionButtons(locale);
    syncThemeButtons(locale);
  }
}

function interceptLinks(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest('a[href]');
  if (!anchor) return;
  if (anchor.target && anchor.target !== '_self') return;
  if (anchor.hasAttribute('download')) return;
  if (anchor.hasAttribute('data-full-reload')) return;
  const raw = anchor.getAttribute('href');
  if (!raw || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) return;
  if (raw.startsWith('#')) return;
  let url;
  try { url = new URL(anchor.href, location.origin); } catch { return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/uploads/')) return;
  if (url.pathname.startsWith('/api/')) return;

  const samePath = url.pathname === location.pathname && url.search === location.search;
  if (samePath && url.hash) return;
  event.preventDefault();
  navigate(`${url.pathname}${url.search}${url.hash}`);
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('[data-menu-open]')) {
    event.preventDefault();
    openMobileDrawer();
    return;
  }
  if (event.target.closest('[data-menu-close]')) {
    event.preventDefault();
    closeMobileDrawer();
    return;
  }

  const themeButton = event.target.closest('[data-theme-toggle]');
  if (themeButton) {
    event.preventDefault();
    applyTheme(currentTheme() === 'light' ? 'dark' : 'light');
    return;
  }

  const motionButton = event.target.closest('[data-motion-toggle]');
  if (motionButton) {
    event.preventDefault();
    if (!backgroundHandle) return;
    backgroundHandle.setMotion(!backgroundHandle.running);
    syncMotionButtons(currentRoute?.locale || DEFAULT_LOCALE);
    return;
  }

  const logoutButton = event.target.closest('[data-logout]');
  if (logoutButton) {
    event.preventDefault();
    const locale = currentRoute?.locale || DEFAULT_LOCALE;
    const copy = t(locale);
    if (!(await leaveGuard())) return;
    try {
      await logoutAdminAccount();
      showToast(copy.adminSignedOut, 'success');
    } catch (error) {
      showToast(error?.message || copy.adminSignedOut, 'warning');
    }
    unsaved = false;
    closeMobileDrawer({ restoreFocus: false });
    if (currentRoute?.routeName === 'editor' || currentRoute?.routeName === 'desk') {
      await navigate(routePath(locale), { replace: true });
    } else {
      await renderRoute({ preserveScroll: true, fromRefresh: true });
    }
    return;
  }

  const randomButton = event.target.closest('[data-random]');
  if (randomButton) {
    event.preventDefault();
    const locale = currentRoute?.locale || DEFAULT_LOCALE;
    await fetchRandomAndGo(locale);
    return;
  }

  const reloadButton = event.target.closest('[data-reload]');
  if (reloadButton) {
    event.preventDefault();
    window.location.reload();
    return;
  }

  const copyButton = event.target.closest('[data-copy-link]');
  if (copyButton) {
    event.preventDefault();
    const locale = currentRoute?.locale || DEFAULT_LOCALE;
    const copy = t(locale);
    try {
      await navigator.clipboard.writeText(location.href);
      showToast(copy.copied, 'success');
    } catch {
      showToast(copy.copyFailed, 'warning');
    }
    return;
  }

  interceptLinks(event);
});

document.addEventListener('submit', (event) => {
  const form = event.target.closest('[data-global-search]');
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const q = String(data.get('q') || '').trim();
  const locale = currentRoute?.locale || DEFAULT_LOCALE;
  navigate(searchPath(locale, q ? { q } : {}));
});

let authRedirecting = false;
window.addEventListener('psychocultura:unauthorized', async () => {
  if (authRedirecting) return;
  authRedirecting = true;
  const locale = currentRoute?.locale || DEFAULT_LOCALE;
  markAuthExpired();
  try { await refreshAuth(); } catch { /* remain anonymous */ }
  if (!isAuthenticated()) {
    const next = `${location.pathname}${location.search}`;
    const login = loginPath(locale, next);
    if (location.pathname !== `/${locale}/login`) {
      closeAllDialogs();
      closeMobileDrawer({ restoreFocus: false });
      history.replaceState({}, '', login);
      try { await renderRoute({ fromRefresh: true }); } catch { /* page shows its own error */ }
      showToast(t(locale).adminSessionExpired, 'warning');
    }
  }
  authRedirecting = false;
});

window.addEventListener('popstate', () => {
  if (unsaved) {
    // The browser has already moved. Re-render the current URL and let the
    // user continue; a destructive silent navigation must not win.
    renderRoute().catch(() => {});
    return;
  }
  renderRoute();
});

window.addEventListener('beforeunload', (event) => {
  if (!unsaved) return;
  event.preventDefault();
  event.returnValue = '';
});

window.addEventListener('psychocultura:settings', (event) => {
  siteSettings = event.detail || siteSettings;
  if (currentRoute) {
    renderChrome(currentRoute.locale, currentRoute);
  }
});

document.addEventListener('keydown', (event) => {
  if (document.body.classList.contains('drawer-open')) {
    trapDrawerFocus(event);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMobileDrawer();
      return;
    }
  }
  const target = event.target;
  const typing = target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable);
  if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const search = headerRoot.querySelector('.quick-search input');
    if (search) {
      event.preventDefault();
      search.focus();
    } else if (window.matchMedia('(max-width: 800px)').matches) {
      event.preventDefault();
      openMobileDrawer();
    }
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 800) closeMobileDrawer({ restoreFocus: false });
});

window.addEventListener('popstate', () => closeMobileDrawer({ restoreFocus: false }));

async function boot() {
  const initial = parseRoute(location.pathname, location.search);
  const initialLocale = normalizeLocale(initial.locale);
  applyTheme(currentTheme(), { persist: false });
  backgroundHandle = mountTripBackground({ canvas: motionHost, root: document.querySelector('.trip') });
  try { await refreshAuth(); } catch { /* public archive remains readable */ }
  try {
    const data = await api.settings();
    siteSettings = data.settings || {};
  } catch {
    siteSettings = {};
  }
  await renderRoute();
  setInterval(() => updateClock(currentRoute?.locale || initialLocale), 1000);
}

boot().catch((error) => {
  console.error(error);
  const locale = normalizeLocale(parseRoute(location.pathname).locale);
  headerRoot.innerHTML = '';
  footerRoot.innerHTML = '';
  appRoot.innerHTML = errorState({ locale, message: error?.message || '' });
});
