import { t, formatDate, formatNumber, articlePath, categoryPath, archivePath, searchPath, editorPath, deskPath, routePath, otherLocale, loginPath } from './i18n.js';
import { switchLocalePath } from './route.js';

export const escapeHtml = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const safeAccent = (value) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#ff2e88';
const safeUrl = (value) => /^(https?:\/\/|\/assets\/|\/uploads\/)/i.test(String(value || '')) ? String(value) : '';

const iconPaths = {
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20H4z"/><path d="M9 20v-6h6v6"/>',
  archive: '<path d="M5 6h14M5 12h14M5 18h14"/><path d="M8 3v3M16 3v3M8 18v3M16 18v3"/>',
  categories: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>',
  timeline: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  desk: '<path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="M14 7.5 16.5 10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3.5 7h6l2 2h9v10h-17z"/>',
  copy: '<rect x="6" y="6" width="11" height="13"/><path d="M9 6V3h11v13h-3"/>',
  arrow: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v2"/>',
  logout: '<path d="M10 5H5v14h5"/><path d="M14 8l4 4-4 4M8 12h10"/>',
  user: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20c.7-4 3.2-6 7-6s6.3 2 7 6"/>',
};

export function uiIcon(name, className = '') {
  return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name] || ''}</svg>`;
}

export function brandMark(className = '') {
  return `<svg class="brand-mark ${className}" viewBox="0 0 40 40" aria-hidden="true" shape-rendering="crispEdges">
    <rect x="16" y="0" width="8" height="8" fill="#00e5ff"/>
    <rect x="8" y="8" width="8" height="8" fill="#ff2e88"/>
    <rect x="24" y="8" width="8" height="8" fill="#ff2e88"/>
    <rect x="0" y="16" width="8" height="8" fill="#b6ff3b"/>
    <rect x="16" y="16" width="8" height="8" fill="#fff6ff"/>
    <rect x="32" y="16" width="8" height="8" fill="#ffe600"/>
    <rect x="8" y="24" width="8" height="8" fill="#9d4eff"/>
    <rect x="24" y="24" width="8" height="8" fill="#ff7a00"/>
    <rect x="16" y="32" width="8" height="8" fill="#00e5ff"/>
  </svg>`;
}

function navActive(routeName, navName) {
  if (navName === routeName) return true;
  if (navName === 'archive' && ['article', 'archive'].includes(routeName)) return true;
  if (navName === 'categories' && ['categories', 'category', 'tags'].includes(routeName)) return true;
  if (navName === 'desk' && routeName === 'editor') return true;
  return false;
}

export function navItems(locale, { authenticated = false } = {}) {
  const copy = t(locale);
  const items = [
    ['home', copy.nav.home, routePath(locale)],
    ['archive', copy.nav.archive, routePath(locale, ['archive'])],
    ['categories', copy.nav.categories, routePath(locale, ['categories'])],
    ['timeline', copy.nav.timeline, routePath(locale, ['timeline'])],
    ['search', copy.nav.search, routePath(locale, ['search'])],
  ];
  if (authenticated) items.push(['desk', copy.nav.desk, deskPath(locale)]);
  return items;
}

export function renderHeader({ locale, route, settings = {}, auth = {} }) {
  const copy = t(locale);
  const authenticated = Boolean(auth?.authenticated);
  const accountName = auth?.user?.displayName || auth?.user?.username || '';
  const adminTools = authenticated
    ? `<a class="drawer-tool" href="${editorPath(locale)}">${uiIcon('plus')}<span>${escapeHtml(copy.newEntry)}</span></a>
       <a class="drawer-tool" href="${deskPath(locale)}">${uiIcon('desk')}<span>${escapeHtml(copy.editorialDesk)}</span></a>
       <a class="drawer-tool" href="${deskPath(locale, 'categories')}">${uiIcon('folder')}<span>${escapeHtml(copy.manageCategories)}</span></a>
       <a class="drawer-tool" href="${deskPath(locale, 'timeline')}">${uiIcon('timeline')}<span>${escapeHtml(copy.manageTimeline)}</span></a>
       <a class="drawer-tool" href="${deskPath(locale, 'copy')}">${uiIcon('copy')}<span>${escapeHtml(copy.manageCopy)}</span></a>
       <button class="drawer-tool drawer-tool--logout" type="button" data-logout>${uiIcon('logout')}<span>${escapeHtml(copy.adminLogout)} · ${escapeHtml(accountName)}</span></button>`
    : `<a class="drawer-tool" href="${loginPath(locale)}">${uiIcon('lock')}<span>${escapeHtml(copy.adminLogin)}</span></a>
       <p class="drawer-login-note">${escapeHtml(copy.adminOnlyNote)}</p>`;
  const isLight = document.documentElement.dataset.theme === 'light';
  const themeLabel = isLight ? copy.dayMode : copy.nightMode;
  const themeAria = isLight ? copy.switchToNight : copy.switchToDay;
  const themeIcon = isLight ? '☀' : '☾';
  const other = locale === 'zh' ? 'en' : 'zh';
  const pathname = window.location.pathname;
  const search = window.location.search;
  const hash = window.location.hash;
  const altPath = switchLocalePath(pathname, other, search, hash);
  const nav = navItems(locale, { authenticated }).map(([key, label, href], index) => `
    <a class="nav-link ${navActive(route.routeName, key) ? 'is-active' : ''}" href="${href}" ${navActive(route.routeName, key) ? 'aria-current="page"' : ''}>
      <span class="nav-index">${String(index + 1).padStart(2, '0')}</span>
      <span class="nav-label">${escapeHtml(label)}</span>
    </a>
  `).join('');

  const otherNav = t(other).nav;
  const drawerRows = navItems(locale, { authenticated }).map(([key, label, href], index) => {
    const active = navActive(route.routeName, key);
    return `
    <a class="drawer-nav-row ${active ? 'is-active' : ''}" href="${href}" data-drawer-link ${active ? 'aria-current="page"' : ''}>
      <span class="drawer-icon-wrap">${uiIcon(key === 'home' ? 'home' : key === 'archive' ? 'archive' : key === 'categories' ? 'categories' : key === 'timeline' ? 'timeline' : key === 'search' ? 'search' : 'desk')}</span>
      <span class="drawer-row-copy"><span class="drawer-row-label">${escapeHtml(label)}</span><span class="drawer-row-sub">${escapeHtml(otherNav[key] || '')}</span></span>
      <span class="drawer-row-index">${String(index + 1).padStart(2, '0')}</span>
      <span class="drawer-chevron" aria-hidden="true">›</span>
    </a>
  `;
  }).join('');

  return `<header class="site-header">
    <div class="mobile-bar">
      <button class="mobile-menu-button" type="button" data-menu-open aria-expanded="false" aria-controls="site-drawer" aria-haspopup="dialog" aria-label="${escapeHtml(copy.menuOpen)}">
        ${uiIcon('menu')}<span>${escapeHtml(copy.menuButton)}</span>
      </button>
      <a class="mobile-brand" href="${routePath(locale)}" aria-label="PSYCHOCULTURA — ${escapeHtml(copy.nav.home)}">
        ${brandMark('brand-mark--mobile')}
        <span>PSYCHO<em>CULTURA</em></span>
      </a>
      <div class="mobile-actions">
        <button class="mobile-icon-button mobile-theme-button" type="button" data-theme-toggle aria-pressed="${isLight}" aria-label="${escapeHtml(themeAria)}">
          <span data-theme-icon aria-hidden="true">${themeIcon}</span><span class="sr-only" data-theme-label>${escapeHtml(themeLabel)}</span>
        </button>
        <a class="mobile-icon-button mobile-search-link" href="${searchPath(locale)}" aria-label="${escapeHtml(copy.search)}">
          ${uiIcon('search')}
        </a>
      </div>
    </div>

    <div class="drawer-scrim" data-menu-close aria-hidden="true"></div>
    <aside class="site-drawer" id="site-drawer" data-site-drawer role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="drawer-title" inert>
      <div class="drawer-head">
        <div class="drawer-brand-block">
          ${brandMark('brand-mark--drawer')}
          <div>
            <p class="drawer-wordmark">PSYCHOCULTURA</p>
            <p class="drawer-sub">${escapeHtml(copy.brandSub)}</p>
          </div>
        </div>
        <button class="drawer-close" type="button" data-menu-close aria-label="${escapeHtml(copy.menuClose)}">
          ${uiIcon('close')}
        </button>
      </div>
      <div class="drawer-scroll">
        <div class="drawer-kicker"><span class="live-dot"></span>${escapeHtml(copy.openArchive)} · ${escapeHtml(copy.liveEdition)}</div>
        <h2 class="drawer-title" id="drawer-title">${escapeHtml(copy.drawerHeading)}</h2>
        <form class="drawer-search" role="search" data-global-search action="${searchPath(locale)}">
          ${uiIcon('search')}
          <input name="q" type="search" placeholder="${escapeHtml(copy.searchPlaceholder)}" aria-label="${escapeHtml(copy.search)}" autocomplete="off">
          <button type="submit" class="drawer-search-button">${escapeHtml(copy.search)}</button>
        </form>

        <section class="drawer-section" aria-labelledby="drawer-navigate-label">
          <div class="drawer-section-head">
            <p class="eyebrow" id="drawer-navigate-label">${escapeHtml(copy.drawerNav)}</p>
            <span class="drawer-section-en">INDEX</span>
          </div>
          <nav class="drawer-nav" aria-label="${escapeHtml(copy.drawerNav)}">${drawerRows}</nav>
        </section>

        <section class="drawer-section drawer-section--categories" data-drawer-categories aria-labelledby="drawer-categories-label">
          <div class="drawer-section-head">
            <p class="eyebrow" id="drawer-categories-label">${escapeHtml(copy.drawerCategories)}</p>
            <a class="drawer-section-link" href="${routePath(locale, ['categories'])}">${escapeHtml(copy.viewAll)}</a>
          </div>
          <div class="drawer-category-list" data-drawer-category-list>
            <p class="drawer-loading">${escapeHtml(copy.drawerLoading)}</p>
          </div>
        </section>

        <section class="drawer-section" aria-labelledby="drawer-tools-label">
          <div class="drawer-section-head">
            <p class="eyebrow" id="drawer-tools-label">${escapeHtml(copy.drawerTools)}</p>
          </div>
          <div class="drawer-tools">${adminTools}</div>
        </section>

        <div class="drawer-footer">
          <div class="drawer-footer-controls">
            <div class="drawer-lang">
              <span class="eyebrow">${escapeHtml(copy.language)}</span>
              <div class="language-switch">
                ${locale === 'zh' ? '<span aria-current="true" lang="zh-Hant">中文</span>' : `<a href="${altPath}" hreflang="zh-Hant">中文</a>`}
                <span aria-hidden="true">/</span>
                ${locale === 'en' ? '<span aria-current="true">EN</span>' : `<a href="${altPath}" hreflang="en">EN</a>`}
              </div>
            </div>
            <button class="motion-toggle theme-toggle" type="button" data-theme-toggle aria-pressed="${isLight}" aria-label="${escapeHtml(themeAria)}">
              <span data-theme-icon aria-hidden="true">${themeIcon}</span><span data-theme-label>${escapeHtml(themeLabel)}</span>
            </button>
            <button class="motion-toggle" type="button" data-motion-toggle aria-pressed="false">
              <span data-motion-icon aria-hidden="true">Ⅱ</span><span data-motion-label>${escapeHtml(copy.pauseMotion)}</span>
            </button>
          </div>
          <p class="drawer-disclaimer">${escapeHtml(copy.drawerDisclaimer)}</p>
          <p class="drawer-coord">PSYCHOCULTURA / OPEN STACK / ${new Date().getFullYear()}</p>
        </div>
      </div>
    </aside>

    <div class="utility-strip">
      <div class="utility-left">
        <span class="live-status"><i class="live-dot"></i>${escapeHtml(copy.openArchive)}</span>
        <span class="utility-separator" aria-hidden="true">/</span>
        <span class="utility-edition">${escapeHtml(copy.edition)}</span>
        <span class="utility-separator utility-separator--wide" aria-hidden="true">/</span>
        <span class="utility-live">${escapeHtml(copy.liveEdition)}</span>
      </div>
      <div class="utility-right">
        ${authenticated
          ? `<span class="utility-account" title="${escapeHtml(copy.adminLoggedInAs)}">${uiIcon('user')}<span>${escapeHtml(accountName)}</span></span>
             <button class="account-action" type="button" data-logout>${escapeHtml(copy.adminLogout)}</button>`
          : `<a class="account-action account-login" href="${loginPath(locale)}">${escapeHtml(copy.adminLogin)}</a>`}
        <span class="utc-clock"><span class="utility-key">${escapeHtml(copy.localTime)}</span> <span data-clock>—</span></span>
        <button class="motion-toggle theme-toggle" type="button" data-theme-toggle aria-pressed="${isLight}" aria-label="${escapeHtml(themeAria)}">
          <span data-theme-icon aria-hidden="true">${themeIcon}</span><span data-theme-label>${escapeHtml(themeLabel)}</span>
        </button>
        <button class="motion-toggle" type="button" data-motion-toggle aria-pressed="false">
          <span data-motion-icon aria-hidden="true">Ⅱ</span><span data-motion-label>${escapeHtml(copy.pauseMotion)}</span>
        </button>
        <div class="language-switch" aria-label="${escapeHtml(copy.switchLanguage)}">
          ${locale === 'zh' ? '<span aria-current="true" lang="zh-Hant">中</span>' : `<a href="${altPath}" hreflang="zh-Hant">中</a>`}
          <span aria-hidden="true">/</span>
          ${locale === 'en' ? '<span aria-current="true">EN</span>' : `<a href="${altPath}" hreflang="en">EN</a>`}
        </div>
      </div>
    </div>

    <div class="masthead">
      <a class="brand" href="${routePath(locale)}" aria-label="PSYCHOCULTURA — ${escapeHtml(copy.nav.home)}">
        ${brandMark('brand-mark--header')}
        <span class="brand-copy">
          <span class="brand-name">PSYCHO<em>CULTURA</em></span>
          <span class="brand-sub">${escapeHtml(copy.brandSub)}</span>
        </span>
      </a>
      <div class="masthead-aside">
        <span class="masthead-coordinate">FILE / 00°00′00″</span>
        ${authenticated
          ? `<span class="masthead-account"><span class="live-dot"></span>${escapeHtml(accountName)}</span>
             <a class="btn btn-small btn-primary" href="${editorPath(locale)}"><span aria-hidden="true">＋</span> ${escapeHtml(copy.newEntry)}</a>
             <a class="desk-link" href="${deskPath(locale)}">${escapeHtml(copy.manageArchive)}</a>`
          : `<a class="desk-link masthead-login" href="${loginPath(locale)}">${escapeHtml(copy.adminLogin)}</a>`}
      </div>
    </div>

    <div class="nav-band">
      <nav class="primary-nav" aria-label="Primary navigation">${nav}</nav>
      <form class="quick-search" role="search" data-global-search action="${searchPath(locale)}">
        <label class="sr-only" for="quick-search-input">${escapeHtml(copy.search)}</label>
        <input id="quick-search-input" name="q" type="search" placeholder="${escapeHtml(copy.searchPlaceholder)}" autocomplete="off">
        <button type="submit" aria-label="${escapeHtml(copy.search)}">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m13.3 13.3 4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
        </button>
      </form>
    </div>
  </header>`;
}

export function renderFooter({ locale, route, settings = {}, auth = {} }) {
  const copy = t(locale);
  const note = settings[`footer_note_${locale}`] || copy.footerNote;
  const links = [
    [copy.nav.archive, routePath(locale, ['archive'])],
    [copy.nav.categories, routePath(locale, ['categories'])],
    [copy.nav.timeline, routePath(locale, ['timeline'])],
    [copy.nav.search, routePath(locale, ['search'])],
  ];
  if (auth?.authenticated) {
    links.push([copy.manageArchive, deskPath(locale)], [copy.newEntry, editorPath(locale)]);
  } else {
    links.push([copy.adminLogin, loginPath(locale)]);
  }
  const nav = links.map(([label, href]) => `<a href="${href}">${escapeHtml(label)}</a>`).join('');
  return `<footer class="site-footer">
    <div class="footer-top">
      <div class="footer-identity">
        ${brandMark('brand-mark--footer')}
        <div>
          <p class="footer-wordmark">PSYCHOCULTURA</p>
          <p class="footer-sub">${escapeHtml(copy.brandSub)}</p>
        </div>
      </div>
      <nav class="footer-nav" aria-label="Footer">${nav}</nav>
    </div>
    <div class="footer-mission">
      <p>${escapeHtml(note)}</p>
      <div class="footer-badges">
        <span><i class="live-dot"></i>${escapeHtml(copy.openArchive)}</span>
        <span>${escapeHtml(copy.backgroundCredit)}</span>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© ${new Date().getFullYear()} PSYCHOCULTURA · ${escapeHtml(copy.footnote)}</span>
      <span class="footer-mono">OPEN ACCESS / CONTINUOUS REVISION</span>
      <span class="footer-folio">FIELD / 00°00′00″</span>
    </div>
  </footer>`;
}

export function statusLabel(locale, status) {
  const copy = t(locale);
  return copy[status] || status;
}

export function statusBadge(locale, status, extra = '') {
  return `<span class="status-pill status-pill--${escapeHtml(status)}">${escapeHtml(statusLabel(locale, status))}${extra ? ` · ${escapeHtml(extra)}` : ''}</span>`;
}

export function categoryTag(category, locale, { link = true, className = '' } = {}) {
  if (!category) return '';
  const name = category.name || (locale === 'zh' ? category.nameZh : category.nameEn);
  if (!link) return `<span class="category-tag ${className}" style="--accent:${safeAccent(category.accent)}"><i></i>${escapeHtml(name)}</span>`;
  return `<a class="category-tag ${className}" href="${categoryPath(locale, category.slug)}" style="--accent:${safeAccent(category.accent)}"><i></i>${escapeHtml(name)}</a>`;
}

export function tagLinks(tags = [], locale, limit = Infinity) {
  return tags.slice(0, limit).map((tag) => (
    `<a class="tag-chip" href="${archivePath(locale, { tag })}">${escapeHtml(tag)}</a>`
  )).join('');
}

export function articleCard(article, { locale, variant = 'default', index = null } = {}) {
  const copy = t(locale);
  const href = articlePath(locale, article.slug);
  const accent = safeAccent(article.category?.accent);
  const cover = safeUrl(article.coverImage);
  const title = article.title || article.titles?.[locale] || copy.untitled;
  const subtitle = article.subtitle || '';
  const date = formatDate(article.updatedAt, locale, 'short');
  const indexLabel = index !== null ? String(index + 1).padStart(2, '0') : null;
  const coverMarkup = cover
    ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" decoding="async">`
    : `<span class="cover-fallback" aria-hidden="true"><span>${escapeHtml((article.category?.name || 'PSYCHOCULTURA').slice(0, 1))}</span></span>`;
  return `<article class="article-card article-card--${variant}" style="--accent:${accent}">
    <a class="card-media" href="${href}" tabindex="-1" aria-hidden="true">
      <span class="card-index">${indexLabel || (article.featured ? copy.featuredLabel : copy.openFile)}</span>
      ${coverMarkup}
      <span class="card-media-line" aria-hidden="true"></span>
    </a>
    <div class="card-body">
      <div class="card-meta-top">
        ${categoryTag(article.category, locale)}
        <span class="card-date">${escapeHtml(date)}</span>
      </div>
      <h3 class="card-title"><a href="${href}">${escapeHtml(title)}</a></h3>
      ${subtitle ? `<p class="card-subtitle">${escapeHtml(subtitle)}</p>` : ''}
      <div class="card-meta-bottom">
        <span>${escapeHtml(copy.readingTime(article.readingMinutes || 1))}</span>
        ${article.featured ? `<span class="card-featured">${escapeHtml(copy.featuredLabel)}</span>` : ''}
      </div>
    </div>
  </article>`;
}

export function featuredDossier(article, locale) {
  const copy = t(locale);
  if (!article) {
    return `<aside class="dossier dossier--empty">
      <p class="eyebrow">${escapeHtml(copy.featuredDossier)}</p>
      <p class="dossier-empty-copy">${escapeHtml(copy.emptyArchive)}</p>
      <a class="text-link" href="${editorPath(locale)}">${escapeHtml(copy.createFirstEntry)} <span aria-hidden="true">↗</span></a>
    </aside>`;
  }
  const href = articlePath(locale, article.slug);
  const cover = safeUrl(article.coverImage);
  const accent = safeAccent(article.category?.accent);
  return `<aside class="dossier" style="--accent:${accent}">
    <div class="dossier-topline">
      <p class="eyebrow"><span class="live-dot"></span>${escapeHtml(copy.featuredDossier)}</p>
      <span class="dossier-number">№ 001</span>
    </div>
    <a class="dossier-image" href="${href}" aria-hidden="true" tabindex="-1">
      ${cover ? `<img src="${escapeHtml(cover)}" alt="">` : '<span></span>'}
      <span class="dossier-image-index">${escapeHtml(copy.featuredKicker)}</span>
    </a>
    <div class="dossier-content">
      ${categoryTag(article.category, locale, { link: false })}
      <h2 class="dossier-title"><a href="${href}">${escapeHtml(article.title)}</a></h2>
      <p class="dossier-sub">${escapeHtml(article.subtitle)}</p>
      <div class="dossier-bottom">
        <a class="text-link" href="${href}">${escapeHtml(copy.openFile)} <span aria-hidden="true">→</span></a>
        <span class="dossier-meta">${escapeHtml(copy.readingTime(article.readingMinutes || 1))}</span>
      </div>
    </div>
  </aside>`;
}

export function heroTitle(title, locale) {
  const lines = String(title || '').split(/\r?\n/).filter((line) => line.trim());
  while (lines.length < 2) lines.push('');
  return `<h1 class="hero-title ${locale === 'zh' ? 'hero-title--zh' : 'hero-title--en'}" aria-label="${escapeHtml(lines.join(' '))}">
    ${lines.map((line, index) => `<span class="hero-line ${index === lines.length - 1 ? 'hero-line--accent' : ''}">${escapeHtml(line)}</span>`).join('')}
  </h1>`;
}

export function pageHead({ kicker = '', title, lede = '', extra = '', className = '' }) {
  return `<header class="page-head ${className}">
    <div class="page-head-main">
      ${kicker ? `<p class="eyebrow">${escapeHtml(kicker)}</p>` : ''}
      <h1 class="page-title">${escapeHtml(title)}</h1>
    </div>
    <div class="page-head-side">
      ${lede ? `<p class="page-lede">${escapeHtml(lede)}</p>` : ''}
      ${extra}
    </div>
  </header>`;
}

export function sectionHead({ index = '', title, side = '', action = '', className = '' }) {
  return `<header class="section-head ${className}">
    <div class="section-head-main">
      ${index ? `<p class="eyebrow">${escapeHtml(index)}</p>` : ''}
      <h2>${title}</h2>
    </div>
    <div class="section-head-side">
      ${side ? `<p class="section-copy">${side}</p>` : ''}
      ${action}
    </div>
  </header>`;
}

export function emptyState({ title, text = '', action = '' }) {
  return `<div class="empty-state">
    <div class="empty-mark" aria-hidden="true">∅</div>
    <h2>${escapeHtml(title)}</h2>
    ${text ? `<p>${escapeHtml(text)}</p>` : ''}
    ${action || ''}
  </div>`;
}

export function errorState({ locale, message = '' }) {
  const copy = t(locale);
  return `<section class="error-state">
    <p class="eyebrow">ERROR / ARCHIVE</p>
    <h1>${escapeHtml(copy.errorTitle)}</h1>
    <p>${escapeHtml(copy.errorHint)}</p>
    ${message ? `<pre class="error-detail">${escapeHtml(message)}</pre>` : ''}
    <div class="error-actions">
      <button type="button" class="btn btn-primary" data-reload>${escapeHtml(copy.retry)}</button>
      <a class="btn btn-quiet" href="${routePath(locale)}">${escapeHtml(copy.backHome)}</a>
    </div>
  </section>`;
}

export function breadcrumbs(items = []) {
  return `<nav class="breadcrumbs" aria-label="Breadcrumb">${items.map((item, index) => (
    index === items.length - 1
      ? `<span aria-current="page">${escapeHtml(item.label)}</span>`
      : `<a href="${item.href}">${escapeHtml(item.label)}</a><span class="crumb-sep" aria-hidden="true">/</span>`
  )).join('')}</nav>`;
}

export function loadingScreen(locale) {
  const copy = t(locale);
  return `<div class="loading-screen">
    <span class="loading-glyph" aria-hidden="true">▚</span>
    <span>${escapeHtml(copy.loading)}</span>
    <span class="loading-line" aria-hidden="true"></span>
  </div>`;
}

export function skeletonCards(count = 3) {
  return `<div class="skeleton-grid">${Array.from({ length: count }, () => `<div class="skeleton-card"><span></span><span></span><span></span></div>`).join('')}</div>`;
}

export function searchForm(locale, { value = '', action = searchPath(locale), compact = false, placeholder = null } = {}) {
  const copy = t(locale);
  const id = `archive-search-${Math.random().toString(36).slice(2)}`;
  return `<form class="archive-search ${compact ? 'archive-search--compact' : ''}" role="search" data-global-search action="${action}">
    <label class="sr-only" for="${id}">${escapeHtml(copy.search)}</label>
    <span class="search-field-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m13.3 13.3 4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
    </span>
    <input id="${id}" name="q" type="search" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder || copy.searchPlaceholder)}" autocomplete="off">
    <button class="btn btn-primary btn-small" type="submit">${escapeHtml(copy.search)}</button>
  </form>`;
}

export function timelinePreview(events, locale) {
  const copy = t(locale);
  if (!events.length) return `<p class="timeline-empty">${escapeHtml(copy.timelineEmpty)}</p>`;
  return `<ol class="timeline-list timeline-list--compact">${events.map((event) => `
    <li class="timeline-item">
      <span class="timeline-year">${escapeHtml(event.label || event.year || '—')}</span>
      <div class="timeline-body">
        <h3 class="timeline-title">${event.article ? `<a href="${articlePath(locale, event.article.slug)}">${escapeHtml(event.title)}</a>` : escapeHtml(event.title)}</h3>
        <p>${escapeHtml(event.description)}</p>
        ${event.article ? `<a class="timeline-more" href="${articlePath(locale, event.article.slug)}">${escapeHtml(copy.openFile)} <span aria-hidden="true">→</span></a>` : ''}
      </div>
    </li>
  `).join('')}</ol>`;
}

export function tagCloud(tags, locale) {
  if (!tags.length) return '';
  return `<div class="tag-cloud">${tags.map((item) => `<a class="tag-cloud-item" href="${archivePath(locale, { tag: item.tag })}"><span>${escapeHtml(item.tag)}</span><em>${formatNumber(item.count, locale)}</em></a>`).join('')}</div>`;
}

export function navLinkFor(locale, key) {
  const routeNames = {
    home: [],
    archive: ['archive'],
    categories: ['categories'],
    timeline: ['timeline'],
    search: ['search'],
    desk: null,
  };
  if (key === 'desk') return deskPath(locale);
  return routePath(locale, routeNames[key] || []);
}

export function safeAccentValue(value) {
  return safeAccent(value);
}

export function coverImageOrFallback(article, className = '', locale = 'zh') {
  const cover = safeUrl(article?.coverImage);
  if (cover) return `<img class="${className}" src="${escapeHtml(cover)}" alt="" loading="lazy" decoding="async">`;
  return `<span class="${className} cover-fallback"><span>${escapeHtml((article?.category?.name || article?.title || 'P').slice(0, 1))}</span></span>`;
}

export { safeUrl };
