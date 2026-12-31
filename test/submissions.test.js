import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let child; let base; let tempDir; let logs = '';

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'psychocultura-submit-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      PSYCHOCULTURA_DATA_DIR: path.join(tempDir, 'data'),
      ADMIN_EMAIL: 'admin@example.com',
      SITE_URL: base,
      RESEND_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (c) => { logs += c.toString(); });
  child.stderr.on('data', (c) => { logs += c.toString(); });
  for (let i = 0; i < 100; i += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* booting */ }
    await sleep(50);
  }
  assert.fail(`server did not start:\n${logs}`);
});

after(() => { child?.kill('SIGTERM'); });

function postForm(pathname, fields) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

// Read the queued admin mail straight from the temp DB via a fresh connection.
async function outbox() {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(tempDir, 'data', 'psychocultura.db'), { readOnly: true });
  const rows = db.prepare('SELECT * FROM mail_outbox ORDER BY id').all();
  const subs = db.prepare('SELECT * FROM submissions ORDER BY id').all();
  const drafts = db.prepare("SELECT * FROM articles WHERE status = 'draft'").all();
  db.close();
  return { rows, subs, drafts };
}

test('submit page renders with OpSec warning and honeypot', async () => {
  const html = await (await fetch(`${base}/zh/submit`)).text();
  assert.match(html, /請勿使用境內商業郵箱/);
  assert.match(html, /Proton Mail/);
  assert.match(html, /name="website_url" style="display:none"/);
  // Same shell as the original site: trip background, header/footer
  // placeholders, black translucent panel, shared fonts/stylesheets.
  assert.match(html, /data-locale="zh"/);
  assert.match(html, /class="trip-canvas" data-trip-canvas/);
  assert.match(html, /class="trip-scrim"/);
  assert.match(html, /<header id="site-header">/);
  assert.match(html, /<footer id="site-footer">/);
  assert.match(html, /class="submit-panel"/);
  assert.match(html, /\/assets\/css\/pages\.css/);
  assert.match(html, /\/assets\/js\/submit-page\.js/);
});

test('homepage hero links to the submit page beside browse', () => {
  const home = fs.readFileSync(path.join(root, 'public/assets/js/pages/home.js'), 'utf8');
  const i18n = fs.readFileSync(path.join(root, 'public/assets/js/i18n.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'public/assets/js/app.js'), 'utf8');
  assert.match(i18n, /submitToUs: '給我們投稿'/);
  assert.match(i18n, /submitToUs: 'Submit'/);
  assert.match(home, /btn btn-ghost[^>]*\['submit'\][^>]*data-full-reload/);
  // The SPA router must let the server-rendered submit page load for real.
  assert.match(app, /hasAttribute\('data-full-reload'\)/);
});

test('honeypot submission is silently accepted and not stored', async () => {
  const res = await postForm('/api/submit', {
    title: 'Spam', author_name: 'Bot', author_email: 'bot@example.com',
    content_markdown: 'buy stuff', website_url: 'http://spam.example',
  });
  assert.equal(res.status, 200);
  const { subs } = await outbox();
  assert.equal(subs.length, 0);
});

test('invalid email is rejected', async () => {
  const res = await postForm('/api/submit', {
    title: 'T', author_name: 'A', author_email: 'not-an-email', content_markdown: 'body',
  });
  assert.equal(res.status, 400);
});

test('full flow: submit, review GET does not mutate, approve creates draft, token single-use', async () => {
  const res = await postForm('/api/submit', {
    title: '測試稿件 Test', author_name: '筆名甲', author_email: 'author@example.com',
    content_markdown: '# 標題\n\n正文 **粗體** <script>alert(1)</script>',
  });
  assert.equal(res.status, 200);

  let state = await outbox();
  assert.equal(state.subs.length, 1);
  assert.equal(state.subs[0].status, 'pending');
  assert.match(state.subs[0].review_token_hash, /^[0-9a-f]{64}$/);
  const adminMail = state.rows.find((r) => r.to_addr === 'admin@example.com');
  assert.ok(adminMail, 'admin mail queued');
  const token = /token=([0-9a-f]{64})/.exec(adminMail.body)[1];
  assert.notEqual(token, state.subs[0].review_token_hash, 'only hash stored');

  // GET review renders preview, sanitizes, and mutates nothing.
  const review = await fetch(`${base}/zh/review?token=${token}`);
  assert.equal(review.status, 200);
  const reviewHtml = await review.text();
  assert.match(reviewHtml, /筆名甲/);
  assert.doesNotMatch(reviewHtml, /<script>alert/);
  state = await outbox();
  assert.equal(state.subs[0].status, 'pending', 'GET must not mutate');

  // Approve via POST.
  const decision = await postForm('/api/review/decision', { token, action: 'approve' });
  assert.equal(decision.status, 200);
  state = await outbox();
  assert.equal(state.subs[0].status, 'published');
  assert.equal(state.subs[0].review_token_hash, null);
  assert.ok(state.subs[0].article_id);
  const draft = state.drafts.find((d) => d.id === state.subs[0].article_id);
  assert.ok(draft, 'draft article created');
  assert.equal(draft.title_zh, '測試稿件 Test');
  assert.ok(state.rows.some((r) => r.to_addr === 'author@example.com'), 'author notified');

  // Token is single-use.
  const reuse = await fetch(`${base}/zh/review?token=${token}`);
  assert.equal(reuse.status, 404);
  const reusePost = await postForm('/api/review/decision', { token, action: 'approve' });
  assert.equal(reusePost.status, 404);
});

test('reject records reason and mails author', async () => {
  await postForm('/api/submit', {
    title: '第二篇', author_name: '乙', author_email: 'b@example.com', content_markdown: '內容',
  });
  let state = await outbox();
  const adminMails = state.rows.filter((r) => r.to_addr === 'admin@example.com');
  const token = /token=([0-9a-f]{64})/.exec(adminMails.at(-1).body)[1];
  const res = await postForm('/api/review/decision', { token, action: 'reject', reason: '請補參考文獻' });
  assert.equal(res.status, 200);
  state = await outbox();
  const rejected = state.subs.find((s) => s.title === '第二篇');
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.reject_reason, '請補參考文獻');
  assert.ok(state.rows.some((r) => r.to_addr === 'b@example.com' && r.body.includes('請補參考文獻')));
});
