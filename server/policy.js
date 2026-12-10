import { HttpError } from './errors.js';
import { hasAnyPermission, hasPermission } from './permissions.js';

/** Assert an authenticated, active user. */
export function requireUser(user) {
  if (!user) throw new HttpError(401, '請先登入管理員帳號');
  return user;
}

/** Assert one granular permission. Never branch on role names in routes. */
export function requirePermission(user, permission) {
  requireUser(user);
  if (!hasPermission(user, permission)) throw new HttpError(403, '目前的帳號沒有這項權限');
  return user;
}

export function requireAnyPermission(user, permissions) {
  requireUser(user);
  if (!hasAnyPermission(user, permissions)) throw new HttpError(403, '目前的帳號沒有這項權限');
  return user;
}

/**
 * Same-origin guard for state-changing requests. SameSite=Strict cookies
 * already block most CSRF; this closes the remaining cross-site fetch cases.
 */
export function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, '來源不正確'); }
  if (host !== req.headers.host) throw new HttpError(403, '不接受跨站請求');
}
