import { db, nowIso } from './db.js';

/**
 * Append-only editorial trail. Reads are intentionally not part of the
 * single-admin UI yet, but the records are ready for a future multi-user desk.
 */
export function recordAudit({ actor, action, targetType = null, targetId = null, details = null } = {}) {
  try {
    db.prepare(`
      INSERT INTO audit_log (user_id, actor_name, action, target_type, target_id, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      actor?.id ?? null,
      actor?.displayName || actor?.username || 'system',
      String(action || 'unknown').slice(0, 120),
      targetType ? String(targetType).slice(0, 60) : null,
      targetId === null || targetId === undefined ? null : String(targetId).slice(0, 120),
      details ? JSON.stringify(details).slice(0, 8000) : null,
      nowIso(),
    );
  } catch (error) {
    // Editing must not fail because the audit trail is temporarily unavailable.
    console.error('audit write failed:', error);
  }
}
