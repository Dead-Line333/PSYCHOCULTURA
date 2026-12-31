// Chrome for the server-rendered submit/review pages. Reuses the exact
// original pieces — trip-canvas background, renderHeader/renderFooter —
// instead of a second, drifting copy of the site furniture.
import { mountTripBackground } from './background.js';
import { renderHeader, renderFooter, escapeHtml } from './ui.js';
import { t, normalizeLocale, searchPath, categoryPath } from './i18n.js';
import { api } from './api.js';
import { getAuth, refreshAuth, logoutAdminAccount } from './auth.js';

const locale = normalizeLocale(document.documentElement.dataset.locale);
const copy = t(locale);
const headerRoot = document.getElementById('site-header');
const footerRoot = document.getElementById('site-footer');
const THEME_KEY = 'psychocultura-theme';
let siteSettings = {};

const backgroundHandle = mountTripBackground({
  canvas: document.querySelector('[data-trip-canvas]'),
  root: document.querySelector('.trip'),
});

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function syncChromeButtons() {
  const light = currentTheme() === 'light';
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.setAttribute('aria-pressed', String(light));
    button.setAttribute('aria-label', light ? copy.switchToNight : copy.switchToDay);
    const label = button.querySelector('[data-theme-label]');
    if (label) label.textContent = light ? copy.dayMode : copy.nightMode;
    const icon = button.querySelector('[data-theme-icon]');
    if (icon) icon.textContent = light ? '☀' : '☾';
  }
  for (const button of document.querySelectorAll('[data-motion-toggle]')) {
    button.setAttribute('aria-pressed', String(!backgroundHandle.running));
    const label = button.querySelector('[data-motion-label]');
    if (label) label.textContent = backgroundHandle.running ? copy.pauseMotion : copy.resumeMotion;
    const icon = button.querySelector('[data-motion-icon]');
    if (icon) icon.textContent = backgroundHandle.running ? 'Ⅱ' : '▶';
  }
}

function updateClock() {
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

function renderChrome() {
  const route = { routeName: 'submit' };
  headerRoot.innerHTML = renderHeader({ locale, route, settings: siteSettings, auth: getAuth() });
  footerRoot.innerHTML = renderFooter({ locale, route, settings: siteSettings, auth: getAuth() });
  syncChromeButtons();
  updateClock();
  hydrateDrawerCategories();
}

async function hydrateDrawerCategories() {
  const list = document.querySelector('[data-drawer-category-list]');
  if (!list) return;
  try {
    const data = await api.categories(locale);
    const categories = data.items || [];
    if (!categories.length) {
      list.innerHTML = `<p class="drawer-loading">${escapeHtml(copy.drawerNoCategories)}</p>`;
      return;
    }
    list.innerHTML = categories.map((category) => `
      <a class="drawer-category-row" href="${categoryPath(locale, category.slug)}" data-drawer-link>
        <span class="drawer-category-swatch" style="--accent:${escapeHtml(category.accent || '#ff2e88')}"></span>
        <span class="drawer-row-copy">
          <span class="drawer-row-label">${escapeHtml(category.name)}</span>
          <span class="drawer-row-sub">${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)} · ${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span>
        </span>
        <span class="drawer-chevron" aria-hidden="true">›</span>
      </a>
    `).join('');
  } catch {
    list.innerHTML = `<p class="drawer-loading">${escapeHtml(copy.drawerNoCategories)}</p>`;
  }
}

function closeDrawer() {
  const drawer = document.querySelector('[data-site-drawer]');
  document.body.classList.remove('drawer-open');
  drawer?.setAttribute('aria-hidden', 'true');
  drawer?.setAttribute('inert', '');
  document.querySelector('[data-menu-open]')?.setAttribute('aria-expanded', 'false');
}

function openDrawer() {
  const drawer = document.querySelector('[data-site-drawer]');
  if (!drawer) return;
  drawer.removeAttribute('inert');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  document.querySelector('[data-menu-open]')?.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => drawer.querySelector('[data-menu-close]')?.focus({ preventScroll: true }));
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('[data-menu-open]')) { event.preventDefault(); openDrawer(); return; }
  if (event.target.closest('[data-menu-close]')) { event.preventDefault(); closeDrawer(); return; }
  if (event.target.closest('[data-theme-toggle]')) {
    event.preventDefault();
    const next = currentTheme() === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'light' ? '#e8ddc9' : '#12002a');
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private context */ }
    syncChromeButtons();
    return;
  }
  if (event.target.closest('[data-motion-toggle]')) {
    event.preventDefault();
    backgroundHandle.setMotion(!backgroundHandle.running);
    syncChromeButtons();
    return;
  }
  if (event.target.closest('[data-logout]')) {
    event.preventDefault();
    try { await logoutAdminAccount(); } catch { /* already signed out */ }
    closeDrawer();
    renderChrome();
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target.closest('[data-global-search]');
  if (!form) return;
  event.preventDefault();
  const q = String(new FormData(form).get('q') || '').trim();
  window.location.href = searchPath(locale, q ? { q } : {});
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('drawer-open')) closeDrawer();
});

renderChrome();
setInterval(updateClock, 1000);

(async () => {
  try { await refreshAuth(); } catch { /* public page remains readable */ }
  try {
    const data = await api.settings();
    siteSettings = data.settings || {};
  } catch { siteSettings = {}; }
  renderChrome();
})();
