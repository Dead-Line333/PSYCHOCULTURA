// Public manuscript submissions + magic-link review.
// The review token is emailed to the admin; only its sha256 hash is stored,
// and it is cleared on decision so each link works exactly once.
import crypto from 'node:crypto';
import { db, nowIso } from './db.js';
import { badRequest, notFound } from './errors.js';

export const LIMITS = { title: 200, authorName: 80, authorEmail: 254, content: 100_000, reason: 2000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

export function validateSubmission(input = {}) {
  const title = String(input.title || '').trim();
  const authorName = String(input.author_name || input.authorName || '').trim();
  const authorEmail = String(input.author_email || input.authorEmail || '').trim();
  const content = String(input.content_markdown || input.contentMarkdown || '').trim();
  if (!title) throw badRequest('請填寫標題');
  if (title.length > LIMITS.title) throw badRequest(`標題上限 ${LIMITS.title} 字`);
  if (!authorName) throw badRequest('請填寫筆名');
  if (authorName.length > LIMITS.authorName) throw badRequest(`筆名上限 ${LIMITS.authorName} 字`);
  if (!EMAIL_RE.test(authorEmail) || authorEmail.length > LIMITS.authorEmail) {
    throw badRequest('聯絡郵箱格式不正確');
  }
  if (!content) throw badRequest('請填寫正文');
  if (content.length > LIMITS.content) throw badRequest('正文過長');
  return { title, authorName, authorEmail, content };
}

export function createSubmission(input) {
  const { title, authorName, authorEmail, content } = validateSubmission(input);
  const token = crypto.randomBytes(32).toString('hex');
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO submissions (title, author_name, author_email, content_markdown, status, review_token_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
  `).run(title, authorName, authorEmail, content, hashToken(token), stamp, stamp);
  return { id: Number(result.lastInsertRowid), token, title, authorName, authorEmail };
}

export function getSubmissionByToken(token) {
  if (!token || !/^[0-9a-f]{64}$/.test(String(token))) return null;
  return db.prepare('SELECT * FROM submissions WHERE review_token_hash = ?').get(hashToken(token)) || null;
}

function slugify(title) {
  const base = title.normalize('NFKC').toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'submission';
  let slug = base;
  let suffix = 2;
  const taken = db.prepare('SELECT 1 FROM articles WHERE slug = ?');
  while (taken.get(slug)) { slug = `${base}-${suffix}`; suffix += 1; }
  return slug;
}

function requirePending(token) {
  const submission = getSubmissionByToken(token);
  if (!submission || submission.status !== 'pending') throw notFound('審核連結無效或已使用');
  return submission;
}

// Approve: submission becomes a bilingual-article DRAFT (title/content in zh
// fields) for the admin to categorise, translate and publish from the desk.
export function approveSubmission(token) {
  const submission = requirePending(token);
  const category = db.prepare('SELECT id FROM categories ORDER BY position, id LIMIT 1').get();
  if (!category) throw badRequest('尚無分類，無法建立草稿');
  const stamp = nowIso();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db.prepare(`
      INSERT INTO articles (slug, category_id, title_zh, content_zh, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'draft', ?, ?)
    `).run(slugify(submission.title), category.id, submission.title, submission.content_markdown, stamp, stamp);
    const articleId = Number(result.lastInsertRowid);
    db.prepare(`
      UPDATE submissions SET status = 'published', article_id = ?, review_token_hash = NULL,
        reviewed_at = ?, updated_at = ? WHERE id = ?
    `).run(articleId, stamp, stamp, submission.id);
    db.exec('COMMIT');
    return { ...submission, status: 'published', article_id: articleId };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function rejectSubmission(token, reason = '') {
  const submission = requirePending(token);
  const cleanReason = String(reason || '').trim().slice(0, LIMITS.reason);
  const stamp = nowIso();
  db.prepare(`
    UPDATE submissions SET status = 'rejected', reject_reason = ?, review_token_hash = NULL,
      reviewed_at = ?, updated_at = ? WHERE id = ?
  `).run(cleanReason || null, stamp, stamp, submission.id);
  return { ...submission, status: 'rejected', reject_reason: cleanReason || null };
}
