import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  listPublicArticles, getPublicArticle, randomPublicArticle, listCategories,
  listTags, listEvents, getStats, getSettings, getAdminArticle, listAdminArticles,
  listAdminEvents, resolveInternalLink, normalizeLocale,
} from './repo.js';
import {
  createArticle, updateArticle, deleteArticle, setArticleStatus,
  createCategory, updateCategory, deleteCategory,
  createEvent, updateEvent, deleteEvent, updateSettings, recordMediaUpload,
} from './editorial.js';
import {
  isSetupRequired, isSetupTokenRequired, setupAdmin, loginAdmin, revokeSession,
  isResetTokenConfigured, resetAdminPassword,
  getSessionUser, sessionCookie, clearSessionCookie,
} from './auth.js';
import { exportArchive, importArchive } from './transfer.js';
import { requirePermission, requireAnyPermission, assertSameOrigin } from './policy.js';
import { hasPermission, PERMISSIONS } from './permissions.js';
import { PUBLIC_DIR, UPLOADS_DIR } from './paths.js';
import { renderMarkdown } from './markdown.js';
import { HttpError, badRequest } from './errors.js';
import { createSubmission, getSubmissionByToken, approveSubmission, rejectSubmission } from './submissions.js';
import { sendMail, SITE_URL, ADMIN_EMAIL } from './mail.js';

const PORT = Number(process.env.PORT || 4173);
// Local default is loopback only. Containers/hosting set PSYCHOCULTURA_HOST=0.0.0.0.
const HOST = process.env.PSYCHOCULTURA_HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "frame-src 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, error) {
  const status = error instanceof HttpError ? error.status : 500;
  if (status >= 500) console.error(error);
  sendJson(res, status, {
    error: error.message || 'Internal server error',
    ...(error.details ? { details: error.details } : {}),
  });
}

function readJsonBody(req, limitBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let length = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      length += chunk.length;
      if (length > limitBytes) {
        const error = new HttpError(413, '請求內容過大');
        req.destroy(error);
        reject(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(badRequest('JSON 格式不正確'));
      }
    });
    req.on('error', reject);
  });
}

async function serveFile(req, res, filePath, { cache = 'public, max-age=3600' } = {}) {
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': cache,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

async function serveIndex(res) {
  const index = path.join(PUBLIC_DIR, 'index.html');
  const html = await fsp.readFile(index, 'utf8');
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME['.html'],
    'Cache-Control': 'no-cache',
  });
  res.end(html);
}

async function serveUpload(req, res, pathname) {
  const name = pathname.replace(/^\/uploads\//, '');
  const safeName = path.basename(decodeURIComponent(name));
  if (!safeName || safeName !== decodeURIComponent(name)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  // Imported SVG is never allowed: SVG is an XSS-capable document when opened
  // directly. Uploads are raster-only, including legacy files on disk.
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(path.extname(safeName).toLowerCase())) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const filePath = path.join(UPLOADS_DIR, safeName);
  await serveFile(req, res, filePath, { cache: 'public, max-age=86400' });
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('無效的識別碼');
  return id;
}

async function handleUpload(req, res) {
  const body = await readJsonBody(req, 8 * 1024 * 1024);
  const dataUrl = String(body?.data || '');
  const match = /^data:image\/(png|jpeg|webp|gif);base64,([a-zA-Z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw badRequest('只接受 PNG、JPEG、WebP 或 GIF 圖片');
  const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw badRequest('圖片是空的');
  if (buffer.length > 5 * 1024 * 1024) throw new HttpError(413, '封面圖片上限為 5 MB');
  const filename = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  await fsp.writeFile(path.join(UPLOADS_DIR, filename), buffer);
  return { url: `/uploads/${filename}`, bytes: buffer.length };
}

function publicStats(stats) {
  const safe = { ...stats };
  delete safe.drafts;
  delete safe.archived;
  return safe;
}

function publicCategories(categories) {
  return categories.map((category) => {
    const { totalCount, ...publishedView } = category;
    return publishedView;
  });
}

function authPayload(user) {
  const setupRequired = isSetupRequired();
  return {
    authenticated: Boolean(user),
    setupRequired,
    setupTokenRequired: setupRequired && isSetupTokenRequired(),
    user: user || null,
    permissions: user?.permissions || [],
  };
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();

// Number of trusted reverse proxies in front of this server (0 = none, the default).
// Behind a proxy every request arrives from the proxy's address, so the throttle would
// treat all visitors as one person. With PSYCHOCULTURA_TRUST_PROXY=1 we read the address
// the nearest proxy appended to X-Forwarded-For; entries further left are client-supplied
// and ignored. Only set this when a proxy really is in front.
const TRUSTED_PROXY_HOPS = Math.max(0, Math.floor(Number(process.env.PSYCHOCULTURA_TRUST_PROXY) || 0));

function clientIp(req) {
  const direct = String(req.socket?.remoteAddress || 'local');
  if (!TRUSTED_PROXY_HOPS) return direct;
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',').map((part) => part.trim()).filter(Boolean);
  return forwarded[forwarded.length - TRUSTED_PROXY_HOPS] || direct;
}

function assertLoginAllowed(ip) {
  const entry = loginFailures.get(ip);
  if (!entry) return;
  if (entry.resetAt <= Date.now()) { loginFailures.delete(ip); return; }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    throw new HttpError(429, '嘗試次數過多，請稍後再試');
  }
}

function recordLoginFailure(ip) {
  const now = Date.now();
  if (loginFailures.size > 1000) {
    for (const [key, entry] of loginFailures) if (entry.resetAt <= now) loginFailures.delete(key);
  }
  const entry = loginFailures.get(ip);
  if (!entry || entry.resetAt <= now) loginFailures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else entry.count += 1;
}

function clearLoginFailures(ip) {
  loginFailures.delete(ip);
}

async function handleApi(req, res, url) {
  const pathname = decodeURIComponent(url.pathname);
  const { searchParams } = url;
  const method = req.method || 'GET';
  const locale = normalizeLocale(searchParams.get('locale'));

  // SameSite=Strict is the primary CSRF boundary; enforce same-origin for
  // every mutating API call as a second, explicit boundary.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) assertSameOrigin(req);
  const authUser = getSessionUser(req);
  const canReadUnpublished = hasPermission(authUser, PERMISSIONS.ARTICLE_READ);

  if (pathname === '/api/auth/session' && method === 'GET') {
    return sendJson(res, 200, authPayload(authUser));
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    const ip = clientIp(req);
    assertLoginAllowed(ip);
    const body = await readJsonBody(req, 256 * 1024);
    let result;
    try {
      result = await setupAdmin(body, { ip, userAgent: req.headers['user-agent'] || '' });
    } catch (error) {
      // A wrong setup token counts like a failed login, so it cannot be brute-forced.
      if (error instanceof HttpError && error.status === 403) recordLoginFailure(ip);
      throw error;
    }
    return sendJson(res, 201, authPayload(result.user), {
      'Set-Cookie': sessionCookie(result.session.token, result.session.maxAge),
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const ip = clientIp(req);
    assertLoginAllowed(ip);
    const body = await readJsonBody(req, 256 * 1024);
    try {
      const result = await loginAdmin(body, { ip, userAgent: req.headers['user-agent'] || '' });
      clearLoginFailures(ip);
      return sendJson(res, 200, authPayload(result.user), {
        'Set-Cookie': sessionCookie(result.session.token, result.session.maxAge),
      });
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) recordLoginFailure(ip);
      throw error;
    }
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    revokeSession(req);
    return sendJson(res, 200, { authenticated: false, loggedOut: true }, {
      'Set-Cookie': clearSessionCookie(),
    });
  }

  if (pathname === '/api/transfer/export' && method === 'GET') {
    requirePermission(authUser, PERMISSIONS.ARCHIVE_EXPORT);
    const bundle = await exportArchive({ actor: authUser });
    return sendJson(res, 200, bundle, {
      'Content-Disposition': `attachment; filename="psychocultura-archive-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  }

  if (pathname === '/api/transfer/import' && method === 'POST') {
    requirePermission(authUser, PERMISSIONS.ARCHIVE_IMPORT);
    const body = await readJsonBody(req, 40 * 1024 * 1024);
    return sendJson(res, 200, await importArchive(body?.archive, {
      mode: body?.mode,
      actor: authUser,
    }));
  }

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, archive: 'PSYCHOCULTURA', time: new Date().toISOString() });
  }

  if (pathname === '/api/home' && method === 'GET') {
    const featured = listPublicArticles({ locale, featured: true, limit: 4, sort: 'featured' });
    const recent = listPublicArticles({ locale, limit: 6, sort: 'recent' });
    const categories = publicCategories(listCategories({ locale }));
    const tags = listTags(locale);
    const stats = publicStats(getStats(locale));
    const events = listEvents({ locale, featuredOnly: true, limit: 5 });
    const settings = getSettings();
    const random = randomPublicArticle(locale);
    return sendJson(res, 200, { featured: featured.items, recent: recent.items, categories, tags, stats, events, settings, random });
  }

  if (pathname === '/api/articles' && method === 'GET') {
    // Public search is published-only even if a caller asks for status=all.
    // Authenticated holders of article.read may request drafts/archives.
    const requestedStatus = searchParams.get('status');
    const allowedStatus = canReadUnpublished ? (requestedStatus || 'published') : 'published';
    return sendJson(res, 200, listPublicArticles({
      locale,
      status: allowedStatus,
      category: searchParams.get('category') || '',
      tag: searchParams.get('tag') || '',
      q: searchParams.get('q') || '',
      sort: searchParams.get('sort') || 'recent',
      limit: searchParams.get('limit') || 24,
      offset: searchParams.get('offset') || 0,
    }));
  }

  if (pathname === '/api/articles/random' && method === 'GET') {
    const article = randomPublicArticle(locale);
    if (!article) throw new HttpError(404, '典藏中還沒有文章');
    return sendJson(res, 200, article);
  }

  if (pathname.startsWith('/api/articles/') && method === 'GET') {
    const slug = decodeURIComponent(pathname.slice('/api/articles/'.length));
    if (!slug) throw badRequest('缺少文章 slug');
    const article = getPublicArticle(slug, locale, { includeUnpublished: canReadUnpublished });
    if (!article) throw new HttpError(404, '找不到這篇文章');
    return sendJson(res, 200, article);
  }

  if (pathname === '/api/categories' && method === 'GET') {
    const items = listCategories({ locale });
    return sendJson(res, 200, { items: canReadUnpublished ? items : publicCategories(items) });
  }

  if (pathname === '/api/tags' && method === 'GET') {
    return sendJson(res, 200, { items: listTags(locale) });
  }

  if (pathname === '/api/events' && method === 'GET') {
    return sendJson(res, 200, {
      items: listEvents({
        locale,
        featuredOnly: searchParams.get('featured') === '1',
        limit: searchParams.get('limit') || 100,
      }),
    });
  }

  if (pathname === '/api/stats' && method === 'GET') {
    const stats = getStats(locale);
    return sendJson(res, 200, canReadUnpublished ? stats : publicStats(stats));
  }

  if (pathname === '/api/settings' && method === 'GET') {
    return sendJson(res, 200, { settings: getSettings() });
  }

  if (pathname === '/api/preview' && method === 'POST') {
    requireAnyPermission(authUser, [PERMISSIONS.ARTICLE_CREATE, PERMISSIONS.ARTICLE_UPDATE]);
    const body = await readJsonBody(req, 2 * 1024 * 1024);
    const references = Array.isArray(body?.references) ? body.references : [];
    const rendered = renderMarkdown(String(body?.markdown || ''), {
      locale: normalizeLocale(body?.locale),
      references,
      resolveLink: (target, targetLocale) => resolveInternalLink(target, targetLocale, { includeUnpublished: true }),
    });
    return sendJson(res, 200, rendered);
  }

  if (pathname === '/api/uploads' && method === 'POST') {
    requirePermission(authUser, PERMISSIONS.MEDIA_UPLOAD);
    const upload = await handleUpload(req, res);
    recordMediaUpload(authUser, { url: upload.url, bytes: upload.bytes });
    return sendJson(res, 201, upload);
  }

  // ---- administrative surface (single-admin, permission-gated) ----

  if (pathname === '/api/admin/articles' && method === 'GET') {
    requirePermission(authUser, PERMISSIONS.ARTICLE_READ);
    return sendJson(res, 200, {
      items: listAdminArticles({
        q: searchParams.get('q') || '',
        status: searchParams.get('status') || 'all',
        category: searchParams.get('category') || '',
        tag: searchParams.get('tag') || '',
        locale,
      }),
    });
  }

  if (pathname === '/api/admin/articles' && method === 'POST') {
    const body = await readJsonBody(req);
    return sendJson(res, 201, createArticle(authUser, body));
  }

  const statusMatch = /^\/api\/admin\/articles\/(\d+)\/status$/.exec(pathname);
  if (statusMatch && method === 'PUT') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, setArticleStatus(authUser, parseId(statusMatch[1]), String(body?.status || '')));
  }

  if (pathname.startsWith('/api/admin/articles/') && pathname !== '/api/admin/articles/') {
    const id = parseId(decodeURIComponent(pathname.slice('/api/admin/articles/'.length)));
    if (method === 'GET') {
      requirePermission(authUser, PERMISSIONS.ARTICLE_READ);
      const article = getAdminArticle(id);
      if (!article) throw new HttpError(404, '找不到文章');
      return sendJson(res, 200, article);
    }
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, updateArticle(authUser, id, body));
    }
    if (method === 'DELETE') {
      if (!deleteArticle(authUser, id)) throw new HttpError(404, '找不到文章');
      return sendJson(res, 200, { deleted: true, id });
    }
  }

  if (pathname === '/api/categories' && method === 'POST') {
    const body = await readJsonBody(req);
    return sendJson(res, 201, createCategory(authUser, body));
  }

  if (pathname.startsWith('/api/categories/') && pathname !== '/api/categories/') {
    const id = parseId(decodeURIComponent(pathname.slice('/api/categories/'.length)));
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, updateCategory(authUser, id, body));
    }
    if (method === 'DELETE') {
      deleteCategory(authUser, id);
      return sendJson(res, 200, { deleted: true, id });
    }
  }

  if (pathname === '/api/admin/events' && method === 'GET') {
    requirePermission(authUser, PERMISSIONS.TIMELINE_MANAGE);
    return sendJson(res, 200, { items: listAdminEvents() });
  }

  if (pathname === '/api/admin/events' && method === 'POST') {
    const body = await readJsonBody(req);
    return sendJson(res, 201, createEvent(authUser, body));
  }

  if (pathname.startsWith('/api/admin/events/') && pathname !== '/api/admin/events/') {
    const id = parseId(decodeURIComponent(pathname.slice('/api/admin/events/'.length)));
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, updateEvent(authUser, id, body));
    }
    if (method === 'DELETE') {
      if (!deleteEvent(authUser, id)) throw new HttpError(404, '找不到事件');
      return sendJson(res, 200, { deleted: true, id });
    }
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, updateSettings(authUser, body?.settings || body));
  }

  throw new HttpError(404, '找不到 API 路徑');
}

// ---- public submissions + magic-link review ----

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

async function readFormBody(req, limitBytes = 512 * 1024) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limitBytes) throw new HttpError(413, '請求內容過大');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

const SUBMIT_WINDOW_MS = 60 * 60 * 1000;
const SUBMIT_MAX_PER_WINDOW = 5;
const submitAttempts = new Map();

function assertSubmitAllowed(ip) {
  const now = Date.now();
  const entry = submitAttempts.get(ip);
  if (entry && entry.resetAt > now && entry.count >= SUBMIT_MAX_PER_WINDOW) {
    throw new HttpError(429, '投稿太頻繁，請稍後再試');
  }
  if (!entry || entry.resetAt <= now) submitAttempts.set(ip, { count: 1, resetAt: now + SUBMIT_WINDOW_MS });
  else entry.count += 1;
}

function pageShell({ locale, title, body }) {
  const zh = locale !== 'en';
  // Same shell as public/index.html: the preserved trip-canvas background,
  // page-shell scaffolding and header/footer placeholders, which
  // submit-page.js fills with the original renderHeader/renderFooter.
  return `<!doctype html><html lang="${zh ? 'zh-Hant' : 'en'}" data-locale="${zh ? 'zh' : 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="#12002a">
<script src="/assets/js/theme-init.js"></script>
<title>${escapeHtml(title)} · PSYCHOCULTURA</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/fonts.css">
<link rel="stylesheet" href="/assets/css/pixel-fonts.css">
<link rel="stylesheet" href="/assets/css/base.css">
<link rel="stylesheet" href="/assets/css/pages.css">
<link rel="stylesheet" href="/assets/css/theme-light.css">
</head><body data-page="submit">
<div class="trip" aria-hidden="true">
<canvas class="trip-canvas" data-trip-canvas></canvas>
<div class="trip-scrim"></div>
</div>
<a class="skip-link" href="#main">${zh ? '跳至主要內容' : 'Skip to content'}</a>
<div class="page-shell">
<header id="site-header"><noscript><a class="submit-noscript-brand" href="/${zh ? 'zh' : 'en'}">PSYCHOCULTURA</a></noscript></header>
<main id="main" tabindex="-1">
<section class="submit-panel"><div class="submit-panel-copy">${body}</div></section>
</main>
<footer id="site-footer"></footer>
</div>
<script type="module" src="/assets/js/submit-page.js"></script>
</body></html>`;
}

function sendPage(res, status, html) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function submitPageHtml(locale, message = '') {
  const zh = locale !== 'en';
  const body = `
<p class="eyebrow submit-kicker">SUBMIT · 投稿</p>
<h1 class="submit-title">${zh ? '向檔案館投稿' : 'Submit to the archive'}</h1>
<div class="opsec">
<strong>${zh ? '通信安全警示' : 'OpSec warning'}</strong><br>
${zh
    ? '請重視通信隱私。請勿使用境內商業郵箱（如 QQ、網易 163），避免自動化審查攔截與實名風險。推薦使用無痕模式下免手機號註冊的 Outlook，或端到端加密的 Proton Mail、Tuta。'
    : 'Protect your privacy. Do not use mainland commercial mailboxes (QQ, 163) — automated screening and real-name risk. Use Outlook registered without a phone number in a private window, or end-to-end encrypted Proton Mail / Tuta.'}
</div>
${message ? `<p class="form-status">${escapeHtml(message)}</p>` : ''}
<form class="submit-form" method="post" action="/api/submit">
<input type="hidden" name="locale" value="${locale}">
<label class="field"><span class="field-label">${zh ? '標題' : 'Title'}</span><input type="text" name="title" maxlength="200" required></label>
<label class="field"><span class="field-label">${zh ? '筆名 / 代號' : 'Pen name'}</span><input type="text" name="author_name" maxlength="80" required></label>
<label class="field"><span class="field-label">${zh ? '聯絡郵箱' : 'Contact email'}</span><input type="email" name="author_email" maxlength="254" required></label>
<label class="field"><span class="field-label">${zh ? '正文（Markdown）' : 'Manuscript (Markdown)'}</span><textarea name="content_markdown" required></textarea></label>
<input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
<div class="submit-actions"><button class="btn btn-primary" type="submit">${zh ? '投遞稿件' : 'Submit'} <span aria-hidden="true">→</span></button></div>
</form>`;
  return pageShell({ locale, title: zh ? '投稿' : 'Submit', body });
}

async function handleSubmit(req, res) {
  assertSameOrigin(req);
  const params = await readFormBody(req);
  const locale = params.get('locale') === 'en' ? 'en' : 'zh';
  // Honeypot: bots fill the hidden field. Silently accept, store nothing.
  if (String(params.get('website_url') || '').trim()) {
    return sendPage(res, 200, pageShell({ locale, title: '投稿', body: '<h1 class="submit-title">已收到，謝謝。</h1>' }));
  }
  assertSubmitAllowed(clientIp(req));
  let submission;
  try {
    submission = createSubmission({
      title: params.get('title'),
      author_name: params.get('author_name'),
      author_email: params.get('author_email'),
      content_markdown: params.get('content_markdown'),
    });
  } catch (error) {
    return sendPage(res, error instanceof HttpError ? error.status : 500,
      submitPageHtml(locale, error.message || '投稿失敗'));
  }
  await sendMail({
    to: ADMIN_EMAIL,
    subject: `[PSYCHOCULTURA 投稿] ${submission.title}`,
    text: `新投稿待審核\n\n標題：${submission.title}\n筆名：${submission.authorName}\n郵箱：${submission.authorEmail}\n\n審核連結（一次性）：${SITE_URL}/zh/review?token=${submission.token}\n`,
  });
  return sendPage(res, 200, pageShell({
    locale,
    title: locale === 'en' ? 'Received' : '已收到',
    body: `<p class="eyebrow submit-kicker">SUBMIT · 投稿</p><h1 class="submit-title">${locale === 'en' ? 'Received. Thank you.' : '已收到，謝謝。'}</h1><p class="submit-lede">${locale === 'en' ? 'The keeper will review it and write back to your email.' : '館長審核後會回信到你的郵箱。'}</p>`,
  }));
}

// GET only renders a preview — mail scanners prefetch links, so this route
// must never mutate the database. Decisions happen via POST below.
function handleReviewPage(req, res, url) {
  const token = url.searchParams.get('token') || '';
  const submission = getSubmissionByToken(token);
  if (!submission || submission.status !== 'pending') {
    return sendPage(res, 404, pageShell({
      locale: 'zh', title: '連結無效',
      body: '<p class="eyebrow submit-kicker">REVIEW · 審校</p><h1 class="submit-title">審核連結無效或已使用。</h1>',
    }));
  }
  const { html } = renderMarkdown(submission.content_markdown, { locale: 'zh' });
  const body = `
<p class="eyebrow submit-kicker">REVIEW · 審校</p>
<h1 class="submit-title">${escapeHtml(submission.title)}</h1>
<div class="review-meta">筆名：${escapeHtml(submission.author_name)}<br>郵箱：${escapeHtml(submission.author_email)}<br>投遞：${escapeHtml(submission.created_at)}</div>
<article class="prose review-body">${html}</article>
<form class="submit-form review-form" method="post" action="/api/review/decision">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<input type="hidden" name="action" value="approve">
<div class="submit-actions"><button class="btn btn-primary" type="submit">批准（建立草稿） <span aria-hidden="true">→</span></button></div>
</form>
<form class="submit-form review-form" method="post" action="/api/review/decision">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<input type="hidden" name="action" value="reject">
<label class="field"><span class="field-label">駁回修改意見</span><textarea name="reason" style="min-height:120px"></textarea></label>
<div class="submit-actions"><button type="submit" class="btn btn-ghost">附理由駁回</button></div>
</form>`;
  return sendPage(res, 200, pageShell({ locale: 'zh', title: '審校', body }));
}

async function handleReviewDecision(req, res) {
  assertSameOrigin(req);
  const params = await readFormBody(req, 64 * 1024);
  const token = params.get('token') || '';
  const action = params.get('action') || '';
  try {
    if (action === 'approve') {
      const submission = approveSubmission(token);
      await sendMail({
        to: submission.author_email,
        subject: '[PSYCHOCULTURA] 你的稿件已通過審核',
        text: `${submission.author_name} 你好，\n\n你的稿件《${submission.title}》已通過審核，正在編輯排版，發布後會再通知你。謝謝投稿。\n\nPSYCHOCULTURA\n${SITE_URL}\n`,
      });
      return sendPage(res, 200, pageShell({
        locale: 'zh', title: '已批准',
        body: `<p class="eyebrow submit-kicker">REVIEW · 審校</p><h1 class="submit-title">已批准，草稿已建立。</h1><p class="submit-lede">到工作桌補分類與英文版後發布。</p>`,
      }));
    }
    if (action === 'reject') {
      const submission = rejectSubmission(token, params.get('reason') || '');
      await sendMail({
        to: submission.author_email,
        subject: '[PSYCHOCULTURA] 關於你的投稿',
        text: `${submission.author_name} 你好，\n\n謝謝你投遞《${submission.title}》。這次未能採用，館長的修改意見如下：\n\n${submission.reject_reason || '（未附意見）'}\n\n歡迎修改後再投。\n\nPSYCHOCULTURA\n${SITE_URL}\n`,
      });
      return sendPage(res, 200, pageShell({
        locale: 'zh', title: '已駁回',
        body: '<p class="eyebrow submit-kicker">REVIEW · 審校</p><h1 class="submit-title">已駁回，通知信已寄出。</h1>',
      }));
    }
    throw badRequest('未知操作');
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    return sendPage(res, status, pageShell({
      locale: 'zh', title: '審校',
      body: `<p class="eyebrow submit-kicker">REVIEW · 審校</p><h1 class="submit-title">${escapeHtml(error.message || '操作失敗')}</h1>`,
    }));
  }
}

// Emergency owner password-reset page. Only exists while
// PSYCHOCULTURA_RESET_TOKEN is set; remove that variable to close it.
function resetPageHtml(message = '') {
  const safe = String(message).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>重設管理員密碼 · PSYCHOCULTURA</title>
<style>body{font-family:serif;background:#14110d;color:#ece5d8;display:grid;place-items:center;min-height:100vh;margin:0}
main{width:min(92vw,380px)}label{display:block;margin:14px 0 6px}input{width:100%;padding:10px;box-sizing:border-box}
button{margin-top:18px;width:100%;padding:12px;cursor:pointer}p.msg{color:#e8b4b4}</style></head>
<body><main><h1>重設管理員密碼</h1>${safe ? `<p class="msg">${safe}</p>` : ''}
<form method="post" action="/zh/reset-password">
<label>使用者名稱<input name="username" autocomplete="username" required></label>
<label>重設暗號<input name="resetToken" type="password" required></label>
<label>新密碼（至少 10 個字元）<input name="password" type="password" autocomplete="new-password" minlength="10" required></label>
<button type="submit">重設密碼</button></form></main></body></html>`;
}

function sendResetPage(res, status, message = '') {
  const body = resetPageHtml(message);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function handleResetPage(req, res) {
  if (!isResetTokenConfigured()) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  if (req.method === 'GET' || req.method === 'HEAD') return sendResetPage(res, 200);
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, HEAD, POST', ...SECURITY_HEADERS });
    return res.end('Method not allowed');
  }
  assertSameOrigin(req);
  const ip = clientIp(req);
  assertLoginAllowed(ip);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 64 * 1024) throw new HttpError(413, '請求內容過大');
    chunks.push(chunk);
  }
  const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  try {
    await resetAdminPassword({
      username: params.get('username') || '',
      resetToken: params.get('resetToken') || '',
      password: params.get('password') || '',
    });
  } catch (error) {
    if (error instanceof HttpError && error.status === 403) recordLoginFailure(ip);
    return sendResetPage(res, error instanceof HttpError ? error.status : 500, error.message || '重設失敗');
  }
  clearLoginFailures(ip);
  return sendResetPage(res, 200, '密碼已重設。請到 /zh/login 用新密碼登入，並記得移除 PSYCHOCULTURA_RESET_TOKEN 環境變數。');
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400); res.end('Bad request'); return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400); res.end('Bad request'); return;
  }

  try {
    if (pathname === '/zh/submit' || pathname === '/en/submit') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
        return res.end('Method not allowed');
      }
      return sendPage(res, 200, submitPageHtml(pathname.startsWith('/en/') ? 'en' : 'zh'));
    }

    if (pathname === '/api/submit' && req.method === 'POST') {
      await handleSubmit(req, res);
      return;
    }

    if (pathname === '/zh/review') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
        return res.end('Method not allowed');
      }
      return handleReviewPage(req, res, url);
    }

    if (pathname === '/api/review/decision' && req.method === 'POST') {
      await handleReviewDecision(req, res);
      return;
    }

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }

    if (pathname === '/zh/reset-password') {
      await handleResetPage(req, res);
      return;
    }

    if (pathname.startsWith('/uploads/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
        return res.end('Method not allowed');
      }
      await serveUpload(req, res, pathname);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/')) {
      const assetPath = path.resolve(PUBLIC_DIR, `.${pathname}`);
      if (!assetPath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
        res.writeHead(403); return res.end('Forbidden');
      }
      await serveFile(req, res, assetPath, { cache: 'no-cache' });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      // Honest SPA fallback: no extension means a client-side route.
      if (path.extname(pathname)) {
        const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
        if (filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
          return await serveFile(req, res, filePath);
        }
      }
      return await serveIndex(res);
    }

    res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
    res.end('Method not allowed');
  } catch (error) {
    if (!res.headersSent) sendError(res, error);
    else res.end();
  } finally {
    const ms = Date.now() - started;
    if (ms > 1000) console.log(`${req.method} ${pathname} ${ms}ms`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`PSYCHOCULTURA → http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
