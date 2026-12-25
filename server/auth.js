import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db, nowIso } from './db.js';
import { ADMIN_ROLE_KEY } from './permissions.js';
import { conflict, HttpError } from './errors.js';
import { recordAudit } from './audit.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SESSION_DAYS = 7;
export const SESSION_COOKIE = 'pc_session';
export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normalizeUsername(value) {
  return String(value || '').trim();
}

export function countUsers() {
  return Number(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count || 0);
}

export function isSetupRequired() {
  return countUsers() === 0;
}

// When PSYCHOCULTURA_SETUP_TOKEN is set, creating the first administrator also needs this
// token. It stops a stranger from claiming a freshly deployed, still-empty site.
export function isSetupTokenRequired() {
  return Boolean(process.env.PSYCHOCULTURA_SETUP_TOKEN);
}

function assertSetupToken(provided) {
  const expected = process.env.PSYCHOCULTURA_SETUP_TOKEN;
  if (!expected) return;
  const digest = (value) => crypto.createHash('sha256').update(String(value || '')).digest();
  if (!crypto.timingSafeEqual(digest(provided), digest(expected))) {
    throw new HttpError(403, '安裝暗號不正確');
  }
}

export async function hashPassword(password) {
  const value = String(password || '');
  if (value.length < 10) throw new HttpError(400, '密碼至少需要 10 個字元');
  if (value.length > 200) throw new HttpError(400, '密碼過長');
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(value, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, saltB64, hashB64] = String(stored || '').split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = await scrypt(String(password || ''), salt, expected.length, {
      N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function publicUserRow(row) {
  if (!row || row.status !== 'active') return null;
  const roles = db.prepare(`
    SELECT r.key, r.name
    FROM roles r JOIN user_roles ur ON ur.role_id = r.id
    WHERE ur.user_id = ? ORDER BY r.id
  `).all(row.id);
  const permissions = db.prepare(`
    SELECT DISTINCT rp.permission_code AS code
    FROM role_permissions rp
    JOIN user_roles ur ON ur.role_id = rp.role_id
    WHERE ur.user_id = ? ORDER BY rp.permission_code
  `).all(row.id).map((entry) => entry.code);
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name || row.username,
    status: row.status,
    roles: roles.map((role) => role.key),
    roleNames: roles.map((role) => role.name),
    permissions,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

export function getAuthUserById(id) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  return publicUserRow(row);
}

function createSession(userId, { ip = '', userAgent = '' } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const created = new Date();
  const expires = addDays(created, SESSION_DAYS);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(tokenHash, Number(userId), created.toISOString(), expires.toISOString(), created.toISOString(), String(ip).slice(0, 120), String(userAgent).slice(0, 500));
  return { token, expiresAt: expires.toISOString(), maxAge: SESSION_MAX_AGE_SECONDS };
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = value;
  }
  return cookies;
}

export function getSessionToken(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return '';
  try { return decodeURIComponent(token); } catch { return ''; }
}

export function getSessionUser(req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const user = getAuthUserById(session.user_id);
  if (!user) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const lastSeen = new Date(session.last_seen_at).getTime();
  if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 5 * 60 * 1000) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(nowIso(), tokenHash);
  }
  return user;
}

export function sessionCookie(token, maxAge = SESSION_MAX_AGE_SECONDS) {
  const secure = process.env.PSYCHOCULTURA_SECURE_COOKIE === '1' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.PSYCHOCULTURA_SECURE_COOKIE === '1' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export function revokeSession(req) {
  const token = getSessionToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

function assertSetupShape({ username, displayName, password }) {
  const cleanUsername = normalizeUsername(username);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(cleanUsername)) {
    throw new HttpError(400, '使用者名稱需為 3–32 個英文字母、數字、句點、底線或連字號');
  }
  const name = String(displayName || cleanUsername).trim();
  if (name.length > 120) throw new HttpError(400, '顯示名稱過長');
  if (String(password || '').length < 10) throw new HttpError(400, '密碼至少需要 10 個字元');
  return { username: cleanUsername, displayName: name || cleanUsername, password: String(password) };
}

export async function setupAdmin(payload, context = {}) {
  if (!isSetupRequired()) throw conflict('管理員帳號已經建立，請直接登入');
  assertSetupToken(payload?.setupToken);
  const data = assertSetupShape(payload);
  const passwordHash = await hashPassword(data.password);
  const stamp = nowIso();
  db.exec('BEGIN IMMEDIATE');
  try {
    if (countUsers() !== 0) throw conflict('管理員帳號已經建立，請直接登入');
    const result = db.prepare(`
      INSERT INTO users (username, display_name, password_hash, status, created_at, updated_at)
      VALUES (?, ?, ?, 'active', ?, ?)
    `).run(data.username, data.displayName, passwordHash, stamp, stamp);
    const userId = Number(result.lastInsertRowid);
    const role = db.prepare('SELECT id FROM roles WHERE key = ?').get(ADMIN_ROLE_KEY);
    if (!role) throw new Error('Admin role is missing from the authorization schema');
    db.prepare('INSERT INTO user_roles (user_id, role_id, created_at) VALUES (?, ?, ?)').run(userId, role.id, stamp);
    db.exec('COMMIT');
    const session = createSession(userId, context);
    const user = getAuthUserById(userId);
    recordAudit({ actor: user, action: 'auth.setup', targetType: 'user', targetId: userId });
    return { user, session };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
    throw error;
  }
}

// Emergency password reset for the site owner who lost the admin password.
// Disabled unless PSYCHOCULTURA_RESET_TOKEN is set in the environment; the
// caller must present that token. Remove the variable after use to close it.
export function isResetTokenConfigured() {
  return Boolean(process.env.PSYCHOCULTURA_RESET_TOKEN);
}

export async function resetAdminPassword({ username, resetToken, password } = {}) {
  const expected = process.env.PSYCHOCULTURA_RESET_TOKEN;
  if (!expected) throw new HttpError(404, 'Not found');
  const digest = (value) => crypto.createHash('sha256').update(String(value || '')).digest();
  if (!crypto.timingSafeEqual(digest(resetToken), digest(expected))) {
    throw new HttpError(403, '重設暗號不正確');
  }
  const cleanUsername = normalizeUsername(username);
  const row = db.prepare('SELECT * FROM users WHERE username = ? AND status = ?').get(cleanUsername, 'active');
  if (!row) throw new HttpError(404, '找不到這個使用者');
  const passwordHash = await hashPassword(String(password || ''));
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, nowIso(), row.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
  const user = getAuthUserById(row.id);
  recordAudit({ actor: user, action: 'auth.password_reset', targetType: 'user', targetId: row.id });
  return { user };
}

export async function loginAdmin({ username, password } = {}, context = {}) {
  if (isSetupRequired()) throw new HttpError(409, '尚未建立管理員帳號');
  const cleanUsername = normalizeUsername(username);
  const row = db.prepare('SELECT * FROM users WHERE username = ? AND status = ?').get(cleanUsername, 'active');
  // Perform a verified dummy-ish path only when a user exists; error text stays generic.
  const valid = row ? await verifyPassword(String(password || ''), row.password_hash) : false;
  if (!row || !valid) throw new HttpError(401, '使用者名稱或密碼不正確');
  db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(nowIso(), nowIso(), row.id);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
  const session = createSession(row.id, context);
  const user = getAuthUserById(row.id);
  recordAudit({ actor: user, action: 'auth.login', targetType: 'user', targetId: row.id });
  return { user, session };
}
