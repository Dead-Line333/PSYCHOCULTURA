import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

// Starts a throw-away server with its own database and extra environment variables.
async function startServer(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psychocultura-deploy-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let logs = '';
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      PSYCHOCULTURA_DATA_DIR: path.join(dir, 'data'),
      PSYCHOCULTURA_SETUP_TOKEN: '',
      PSYCHOCULTURA_TRUST_PROXY: '',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr.on('data', (chunk) => { logs += chunk.toString(); });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* still booting */ }
    await sleep(50);
  }
  assert.equal((await fetch(`${base}/api/health`)).status, 200, `server did not start:\n${logs}`);

  async function post(pathname, body, headers = {}) {
    const response = await fetch(`${base}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: response.status, json, text };
  }
  async function session() {
    const response = await fetch(`${base}/api/auth/session`);
    return response.json();
  }
  async function stop() {
    child.kill('SIGTERM');
    await new Promise((resolve) => { child.once('exit', resolve); setTimeout(resolve, 3000); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { base, post, session, stop };
}

test('setup token: a stranger cannot claim an empty site without it', async () => {
  const app = await startServer({ PSYCHOCULTURA_SETUP_TOKEN: 'correct-horse-battery-staple' });
  try {
    const before = await app.session();
    assert.equal(before.setupRequired, true);
    assert.equal(before.setupTokenRequired, true, 'the login page must know to ask for the token');

    const account = { username: 'owner', displayName: 'Owner', password: 'a-long-password-123' };
    const missing = await app.post('/api/auth/setup', account);
    assert.equal(missing.status, 403, missing.text);
    const wrong = await app.post('/api/auth/setup', { ...account, setupToken: 'nope' });
    assert.equal(wrong.status, 403, wrong.text);
    assert.equal((await app.session()).setupRequired, true, 'no administrator may exist yet');

    const ok = await app.post('/api/auth/setup', { ...account, setupToken: 'correct-horse-battery-staple' });
    assert.equal(ok.status, 201, ok.text);
    const after = await app.session();
    assert.equal(after.setupRequired, false);
    assert.equal(after.setupTokenRequired, false, 'the token requirement disappears once setup is done');
  } finally {
    await app.stop();
  }
});

test('setup token: the token cannot be brute-forced', async () => {
  const app = await startServer({ PSYCHOCULTURA_SETUP_TOKEN: 'a-secret-token-value' });
  try {
    const account = { username: 'owner', password: 'a-long-password-123' };
    let last;
    for (let i = 0; i < 9; i += 1) last = await app.post('/api/auth/setup', { ...account, setupToken: `guess-${i}` });
    assert.equal(last.status, 429, 'after repeated wrong tokens the endpoint must throttle');
    const stillLocked = await app.post('/api/auth/setup', { ...account, setupToken: 'a-secret-token-value' });
    assert.equal(stillLocked.status, 429);
  } finally {
    await app.stop();
  }
});

test('no token configured: local first-run setup keeps working as before', async () => {
  const app = await startServer();
  try {
    assert.equal((await app.session()).setupTokenRequired, false);
    const ok = await app.post('/api/auth/setup', { username: 'owner', password: 'a-long-password-123' });
    assert.equal(ok.status, 201, ok.text);
  } finally {
    await app.stop();
  }
});

test('behind a proxy: one visitor cannot lock the real administrator out', async () => {
  const app = await startServer({ PSYCHOCULTURA_TRUST_PROXY: '1' });
  try {
    const setup = await app.post('/api/auth/setup', { username: 'owner', password: 'a-long-password-123' });
    assert.equal(setup.status, 201, setup.text);

    const attacker = { 'X-Forwarded-For': '203.0.113.9' };
    let last;
    for (let i = 0; i < 9; i += 1) last = await app.post('/api/auth/login', { username: 'owner', password: `wrong-${i}` }, attacker);
    assert.equal(last.status, 429, 'the attacker address is throttled');

    const owner = await app.post('/api/auth/login', { username: 'owner', password: 'a-long-password-123' }, { 'X-Forwarded-For': '198.51.100.7' });
    assert.equal(owner.status, 200, 'a different visitor is unaffected');
  } finally {
    await app.stop();
  }
});

test('behind a proxy: a forged X-Forwarded-For prefix does not dodge the throttle', async () => {
  const app = await startServer({ PSYCHOCULTURA_TRUST_PROXY: '1' });
  try {
    await app.post('/api/auth/setup', { username: 'owner', password: 'a-long-password-123' });
    // The real proxy appends the true address last; the attacker only controls what comes before it.
    let last;
    for (let i = 0; i < 9; i += 1) {
      last = await app.post('/api/auth/login', { username: 'owner', password: `wrong-${i}` }, { 'X-Forwarded-For': `10.0.0.${i}, 203.0.113.50` });
    }
    assert.equal(last.status, 429);
  } finally {
    await app.stop();
  }
});

test('without TRUST_PROXY the header is ignored, so spoofing cannot dodge the throttle', async () => {
  const app = await startServer();
  try {
    await app.post('/api/auth/setup', { username: 'owner', password: 'a-long-password-123' });
    let last;
    for (let i = 0; i < 9; i += 1) {
      last = await app.post('/api/auth/login', { username: 'owner', password: `wrong-${i}` }, { 'X-Forwarded-For': `192.0.2.${i}` });
    }
    assert.equal(last.status, 429);
  } finally {
    await app.stop();
  }
});
