import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child;
let base;
let tempDir;
let cookie;
let draftSlug = 'security-draft-secret';
let publishedSlug = 'security-public-link';
let logs = '';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function request(pathname, { method = 'GET', body, useCookie = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (useCookie && cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html or plain text */ }
  return { response, status: response.status, headers: response.headers, text, json };
}

function articlePayload({ slug, status, title, content = '' }) {
  return {
    slug,
    categoryId: 1,
    status,
    featured: false,
    coverImage: '',
    references: [],
    images: [],
    translations: {
      zh: { title, subtitle: '', content: content || title, tags: ['security-test'] },
      en: { title: `${title} EN`, subtitle: '', content: content || title, tags: ['security-test'] },
    },
  };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'psychocultura-security-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      PSYCHOCULTURA_DB: path.join(tempDir, 'security.db'),
      PSYCHOCULTURA_DATA_DIR: path.join(tempDir, 'data'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr.on('data', (chunk) => { logs += chunk.toString(); });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const health = await fetch(`${base}/api/health`);
      if (health.ok) break;
    } catch { /* server still booting */ }
    await sleep(50);
  }
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200, `server did not start:\n${logs}`);

  const setup = await request('/api/auth/setup', {
    method: 'POST',
    body: { username: 'admin', displayName: 'Security Tester', password: 'security-test-password' },
  });
  assert.equal(setup.status, 201, setup.text);
  cookie = setup.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'setup should set a session cookie');

  const draft = await request('/api/admin/articles', {
    method: 'POST', useCookie: true,
    body: articlePayload({ slug: draftSlug, status: 'draft', title: 'DRAFT_SECRET_TITLE', content: 'draft secret body' }),
  });
  assert.equal(draft.status, 201, draft.text);

  const archived = await request('/api/admin/articles', {
    method: 'POST', useCookie: true,
    body: articlePayload({ slug: 'security-archived-secret', status: 'archived', title: 'ARCHIVED_SECRET_TITLE', content: 'archived secret body' }),
  });
  assert.equal(archived.status, 201, archived.text);

  const published = await request('/api/admin/articles', {
    method: 'POST', useCookie: true,
    body: articlePayload({
      slug: publishedSlug,
      status: 'published',
      title: 'Security Public Link',
      content: 'A public article. See [[security-draft-secret|hidden label]] and [[security-archived-secret|archived label]].',
    }),
  });
  assert.equal(published.status, 201, published.text);
});

after(async () => {
  if (child && !child.killed) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      sleep(1000),
    ]);
  }
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

test('CSP is present and blocks inline script', async () => {
  const page = await request('/zh');
  assert.equal(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  assert.ok(csp, 'CSP header is missing');
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(page.text, /\/assets\/js\/theme-init\.js/);
});

test('anonymous API cannot enumerate drafts or archived articles', async () => {
  for (const status of ['all', 'draft', 'archived']) {
    const result = await request(`/api/articles?status=${status}&limit=100`);
    assert.equal(result.status, 200, result.text);
    const slugs = result.json.items.map((article) => article.slug);
    assert.ok(!slugs.includes(draftSlug), `draft leaked through status=${status}`);
    assert.ok(!slugs.includes('security-archived-secret'), `archived file leaked through status=${status}`);
    assert.ok(!result.text.includes('DRAFT_SECRET_TITLE'), 'draft title leaked');
  }

  const directDraft = await request(`/api/articles/${draftSlug}`);
  assert.equal(directDraft.status, 404);
  const directArchived = await request('/api/articles/security-archived-secret');
  assert.equal(directArchived.status, 404);

  const stats = await request('/api/stats?locale=zh');
  assert.equal(stats.status, 200);
  assert.equal(stats.json.drafts, undefined, 'public stats should not reveal draft counts');
  assert.equal(stats.json.archived, undefined, 'public stats should not reveal archived counts');

  const categories = await request('/api/categories?locale=zh');
  assert.equal(categories.status, 200);
  assert.ok(categories.json.items.every((category) => category.totalCount === undefined), 'public categories should not reveal total draft counts');
});

test('wikilinks and related entries do not reveal unpublished titles', async () => {
  const page = await request(`/api/articles/${publishedSlug}`);
  assert.equal(page.status, 200, page.text);
  assert.ok(!page.text.includes('DRAFT_SECRET_TITLE'), 'draft title leaked through a wikilink');
  assert.ok(!page.text.includes('ARCHIVED_SECRET_TITLE'), 'archived title leaked through a wikilink');
  assert.ok(!page.json.related.some((article) => article.slug === draftSlug), 'draft leaked through related entries');
});

test('article.read may read drafts and archived records', async () => {
  const list = await request('/api/articles?status=all&limit=100', { useCookie: true });
  assert.equal(list.status, 200);
  const slugs = list.json.items.map((article) => article.slug);
  assert.ok(slugs.includes(draftSlug));
  assert.ok(slugs.includes('security-archived-secret'));

  const direct = await request(`/api/articles/${draftSlug}`, { useCookie: true });
  assert.equal(direct.status, 200);
  assert.match(direct.text, /DRAFT_SECRET_TITLE/);
});

test('SVG import is rejected and replace writes a pre-import backup', async () => {
  const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  const archive = {
    format: 'psychocultura-archive',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {},
    categories: [{
      slug: 'security-room', nameZh: '安全測試', nameEn: 'Security Test',
      descriptionZh: '', descriptionEn: '', accent: '#ff2e88', position: 0,
    }],
    articles: [{
      slug: 'security-imported', categorySlug: 'security-room',
      titleZh: '匯入測試', titleEn: 'Imported', subtitleZh: '', subtitleEn: '',
      contentZh: '匯入測試內容', contentEn: 'Imported content', tagsZh: [], tagsEn: [],
      coverImage: '', references: [], images: [], status: 'published', featured: false,
    }],
    events: [],
    media: { '/evil.svg': `data:image/svg+xml;base64,${svgPayload}` },
  };

  const merge = await request('/api/transfer/import', {
    method: 'POST', useCookie: true, body: { mode: 'merge', archive },
  });
  assert.equal(merge.status, 200, merge.text);
  assert.equal(merge.json.mediaFiles, 0, 'SVG media must not be materialised');
  const uploadsDir = path.join(tempDir, 'data', 'uploads');
  const uploadedSvg = fs.existsSync(uploadsDir)
    ? fs.readdirSync(uploadsDir).filter((file) => file.endsWith('.svg'))
    : [];
  assert.deepEqual(uploadedSvg, []);
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, 'legacy.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const legacySvg = await fetch(`${base}/uploads/legacy.svg`);
  assert.equal(legacySvg.status, 404, 'uploaded SVG must never be served');

  const replace = await request('/api/transfer/import', {
    method: 'POST', useCookie: true, body: { mode: 'replace', archive },
  });
  assert.equal(replace.status, 200, replace.text);
  assert.ok(replace.json.backupFile, 'replace should report a backup file');
  const backupPath = path.join(tempDir, 'data', 'backups', replace.json.backupFile);
  assert.ok(fs.existsSync(backupPath), 'pre-import backup does not exist');
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.equal(backup.format, 'psychocultura-archive');
  assert.ok(backup.articles.some((article) => article.slug === publishedSlug), 'backup should capture pre-import content');
  assert.ok(!backup.users && !backup.sessions && !backup.audit_log, 'backup must not contain auth material');
});
