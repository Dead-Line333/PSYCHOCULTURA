// Outbound mail via Resend HTTP API (native fetch, no nodemailer).
// Without RESEND_API_KEY mail is queued in mail_outbox instead of sent,
// so the submission flow works before the mail provider is configured.
// sendMail never throws: mail failure must not break submissions/reviews.
import { db, nowIso } from './db.js';

export const SITE_URL = (process.env.SITE_URL || 'https://psychocultura.com').replace(/\/+$/, '');
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const MAIL_FROM = process.env.MAIL_FROM || 'PSYCHOCULTURA <noreply@psychocultura.com>';

export async function sendMail({ to, subject, text }) {
  const stamp = nowIso();
  const insert = db.prepare(
    'INSERT INTO mail_outbox (to_addr, subject, body, status, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  if (!to) {
    console.warn(`[mail] no recipient for "${subject}", queued only`);
    insert.run('', subject, text, 'queued', stamp);
    return { status: 'queued', reason: 'no-recipient' };
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[mail] RESEND_API_KEY unset, queued mail to ${to}: ${subject}`);
    insert.run(to, subject, text, 'queued', stamp);
    return { status: 'queued', reason: 'no-api-key' };
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`[mail] Resend ${response.status}: ${detail.slice(0, 300)}`);
      insert.run(to, subject, text, 'failed', stamp);
      return { status: 'failed', reason: `resend-${response.status}` };
    }
    insert.run(to, subject, text, 'sent', stamp);
    return { status: 'sent' };
  } catch (error) {
    console.error('[mail] send failed:', error.message);
    insert.run(to, subject, text, 'failed', stamp);
    return { status: 'failed', reason: 'network' };
  }
}
