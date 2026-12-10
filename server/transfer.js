/**
 * Portable archive transport.
 *
 * The bundle intentionally contains content and media only — never password
 * hashes, sessions, roles or audit records. The same format is consumed by the
 * PSYCHOCULTURA pocket mini app.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, nowIso } from './db.js';
import { recordAudit } from './audit.js';
import { BACKUPS_DIR, PUBLIC_DIR, UPLOADS_DIR } from './paths.js';
import { HttpError, badRequest } from './errors.js';
const FORMAT = 'psychocultura-archive';
const VERSION = 1;
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const MAX_SINGLE_MEDIA_BYTES = 5 * 1024 * 1024;

const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};
// Imports never write SVG: a same-origin SVG document can execute scripts.
const IMPORT_MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const EXT_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};

const safeJson = (value, fallback = []) => {
  try {
    const parsed = JSON.parse(value || '');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};
const safeSettings = () => Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((row) => [row.key, row.value]));
const asString = (value, max = 100000) => String(value ?? '').slice(0, max);
const slugOk = (value) => /^[a-z0-9][a-z0-9-]{0,119}$/.test(String(value || ''));
const dateOk = (value, fallback) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
};

function localPathFor(url) {
  const clean = String(url || '').split('?')[0].split('#')[0];
  if (clean.startsWith('/assets/')) {
    const resolved = path.resolve(PUBLIC_DIR, `.${clean}`);
    if (!resolved.startsWith(`${PUBLIC_DIR}${path.sep}`)) return null;
    return resolved;
  }
  if (clean.startsWith('/uploads/')) {
    const name = path.basename(clean);
    if (name !== path.basename(decodeURIComponent(clean))) return null;
    return path.join(UPLOADS_DIR, name);
  }
  return null;
}

function collectMediaUrls(articles) {
  const urls = new Set();
  const add = (value) => {
    if (!value) return;
    const clean = String(value);
    if (clean.startsWith('/assets/') || clean.startsWith('/uploads/')) urls.add(clean);
  };
  for (const article of articles) {
    add(article.coverImage);
    for (const image of article.images || []) add(image?.url);
    for (const text of [article.contentZh, article.contentEn]) {
      const matches = String(text || '').match(/\/(?:assets|uploads)\/[^\s)"'<>]+/g) || [];
      for (const match of matches) add(match);
    }
  }
  return [...urls];
}

export async function exportArchive({ actor = null } = {}) {
  const categories = db.prepare('SELECT * FROM categories ORDER BY position, id').all().map((row) => ({
    slug: row.slug,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    descriptionZh: row.description_zh,
    descriptionEn: row.description_en,
    accent: row.accent,
    position: row.position,
  }));
  const articles = db.prepare(`
    SELECT a.*, c.slug AS category_slug FROM articles a JOIN categories c ON c.id = a.category_id
    ORDER BY a.id
  `).all().map((row) => ({
    slug: row.slug,
    categorySlug: row.category_slug,
    titleZh: row.title_zh,
    titleEn: row.title_en,
    subtitleZh: row.subtitle_zh,
    subtitleEn: row.subtitle_en,
    contentZh: row.content_zh,
    contentEn: row.content_en,
    tagsZh: safeJson(row.tags_zh),
    tagsEn: safeJson(row.tags_en),
    coverImage: row.cover_image,
    references: safeJson(row.references),
    images: safeJson(row.images),
    status: row.status,
    featured: Boolean(row.featured),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
  const events = db.prepare(`
    SELECT e.*, a.slug AS article_slug FROM events e LEFT JOIN articles a ON a.id = e.article_id
    ORDER BY e.year, e.id
  `).all().map((row) => ({
    year: row.year,
    labelZh: row.label_zh,
    labelEn: row.label_en,
    titleZh: row.title_zh,
    titleEn: row.title_en,
    descriptionZh: row.description_zh,
    descriptionEn: row.description_en,
    articleSlug: row.article_slug || null,
    featured: Boolean(row.featured),
  }));

  const media = {};
  let mediaBytes = 0;
  for (const url of collectMediaUrls(articles)) {
    if (mediaBytes >= MAX_MEDIA_BYTES) break;
    const filePath = localPathFor(url);
    if (!filePath) continue;
    const mime = EXT_MIME[path.extname(filePath).toLowerCase()];
    if (!mime) continue;
    try {
      const stat = await fsp.stat(filePath);
      if (!stat.isFile() || stat.size > MAX_SINGLE_MEDIA_BYTES || mediaBytes + stat.size > MAX_MEDIA_BYTES) continue;
      const buffer = await fsp.readFile(filePath);
      media[url] = `data:${mime};base64,${buffer.toString('base64')}`;
      mediaBytes += buffer.length;
    } catch { /* a missing optional image must not block the whole export */ }
  }

  const bundle = {
    format: FORMAT,
    version: VERSION,
    exportedAt: nowIso(),
    counts: { articles: articles.length, categories: categories.length, events: events.length },
    settings: safeSettings(),
    categories,
    articles,
    events,
    media,
  };
  recordAudit({ actor, action: 'archive.export', targetType: 'archive', details: { counts: bundle.counts, mediaBytes } });
  return bundle;
}

function decodeMediaData(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([a-zA-Z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length || buffer.length > MAX_SINGLE_MEDIA_BYTES) return null;
  return { mime: match[1], buffer };
}

async function materializeMedia(media) {
  if (!media || typeof media !== 'object' || Array.isArray(media)) return new Map();
  await fsp.mkdir(UPLOADS_DIR, { recursive: true });
  const mapping = new Map();
  let total = 0;
  for (const [originalUrl, dataUrl] of Object.entries(media)) {
    if (total >= MAX_MEDIA_BYTES) break;
    // Keep canonical archive assets when this server already has them; only
    // materialise truly missing media into the uploads directory.
    const existing = localPathFor(originalUrl);
    if (existing) {
      try {
        await fsp.access(existing, fs.constants.F_OK);
        mapping.set(originalUrl, originalUrl);
        continue;
      } catch { /* missing on this server: bring it along below */ }
    }
    const decoded = decodeMediaData(dataUrl);
    if (!decoded) continue;
    total += decoded.buffer.length;
    if (total > MAX_MEDIA_BYTES) break;
    const extension = IMPORT_MIME_EXT[decoded.mime];
    if (!extension) continue;
    const hash = crypto.createHash('sha256').update(decoded.buffer).digest('hex').slice(0, 24);
    const filename = `import-${hash}.${extension}`;
    const filePath = path.join(UPLOADS_DIR, filename);
    try {
      await fsp.access(filePath, fs.constants.F_OK);
    } catch {
      await fsp.writeFile(filePath, decoded.buffer);
    }
    mapping.set(originalUrl, `/uploads/${filename}`);
  }
  return mapping;
}

function rewriteUrl(value, mapping) {
  const text = String(value || '');
  if (!text) return '';
  if (mapping.has(text)) return mapping.get(text);
  let rewritten = text;
  for (const [oldUrl, newUrl] of mapping) {
    if (rewritten.includes(oldUrl)) rewritten = rewritten.split(oldUrl).join(newUrl);
  }
  return rewritten;
}

async function writePreImportBackup(actor) {
  await fsp.mkdir(BACKUPS_DIR, { recursive: true });
  let bundle;
  try {
    bundle = await exportArchive({ actor });
  } catch (error) {
    throw new HttpError(500, '無法建立匯入前備份，已中止匯入', String(error.message));
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `pre-import-${stamp}.json`;
  try {
    await fsp.writeFile(path.join(BACKUPS_DIR, filename), JSON.stringify(bundle));
  } catch (error) {
    throw new HttpError(500, '無法建立匯入前備份，已中止匯入', String(error.message));
  }
  try {
    const files = (await fsp.readdir(BACKUPS_DIR))
      .filter((file) => /^pre-import-.*\.json$/.test(file))
      .sort();
    for (const file of files.slice(0, Math.max(0, files.length - 10))) {
      await fsp.unlink(path.join(BACKUPS_DIR, file));
    }
  } catch (error) {
    console.warn('backup pruning failed:', error.message);
  }
  return filename;
}

function normalizeImage(image, mapping) {
  if (!image || typeof image !== 'object') return null;
  const url = rewriteUrl(image.url, mapping);
  if (!/^(https?:\/\/|\/uploads\/|\/assets\/)/i.test(url)) return null;
  return {
    url: url.slice(0, 1000),
    captionZh: asString(image.captionZh, 500),
    captionEn: asString(image.captionEn, 500),
    annotationZh: asString(image.annotationZh, 2000),
    annotationEn: asString(image.annotationEn, 2000),
    credit: asString(image.credit, 300),
  };
}

function normalizeBundle(payload) {
  if (!payload || payload.format !== FORMAT) throw badRequest('這不是 PSYCHOCULTURA 檔案');
  if (Number(payload.version) !== VERSION) throw badRequest('不支援這個檔案版本');
  if (!Array.isArray(payload.categories) || !Array.isArray(payload.articles) || !Array.isArray(payload.events)) {
    throw badRequest('檔案缺少 categories、articles 或 events');
  }
  const categories = payload.categories.map((category) => {
    if (!slugOk(category?.slug)) throw badRequest(`分類 slug 不正確：${category?.slug || ''}`);
    const nameZh = asString(category.nameZh, 120).trim();
    const nameEn = asString(category.nameEn, 120).trim();
    if (!nameZh || !nameEn) throw badRequest(`分類缺少名稱：${category.slug}`);
    return {
      slug: String(category.slug),
      nameZh,
      nameEn,
      descriptionZh: asString(category.descriptionZh, 1000),
      descriptionEn: asString(category.descriptionEn, 1000),
      accent: /^#[0-9a-f]{6}$/i.test(String(category.accent || '')) ? category.accent : '#ff2e88',
      position: Number.isInteger(Number(category.position)) ? Number(category.position) : 0,
    };
  });
  const categorySlugs = new Set(categories.map((category) => category.slug));
  const articles = payload.articles.map((article) => {
    if (!slugOk(article?.slug)) throw badRequest(`文章 slug 不正確：${article?.slug || ''}`);
    if (!categorySlugs.has(String(article.categorySlug))) throw badRequest(`文章 ${article.slug} 指向不存在的分類`);
    const titleZh = asString(article.titleZh, 300).trim();
    const titleEn = asString(article.titleEn, 300).trim();
    if (!titleZh && !titleEn) throw badRequest(`文章缺少標題：${article.slug}`);
    return {
      slug: String(article.slug),
      categorySlug: String(article.categorySlug),
      titleZh,
      titleEn,
      subtitleZh: asString(article.subtitleZh, 1000),
      subtitleEn: asString(article.subtitleEn, 1000),
      contentZh: asString(article.contentZh, 500000),
      contentEn: asString(article.contentEn, 500000),
      tagsZh: Array.isArray(article.tagsZh) ? article.tagsZh.map((tag) => asString(tag, 80)).filter(Boolean).slice(0, 80) : [],
      tagsEn: Array.isArray(article.tagsEn) ? article.tagsEn.map((tag) => asString(tag, 80)).filter(Boolean).slice(0, 80) : [],
      coverImage: asString(article.coverImage, 1000),
      references: Array.isArray(article.references) ? article.references.slice(0, 100) : [],
      images: Array.isArray(article.images) ? article.images.slice(0, 20) : [],
      status: ['draft', 'published', 'archived'].includes(article.status) ? article.status : 'draft',
      featured: Boolean(article.featured),
      createdAt: article.createdAt,
      updatedAt: article.updatedAt,
    };
  });
  if (new Set(articles.map((article) => article.slug)).size !== articles.length) throw badRequest('檔案中有重複的文章 slug');
  if (new Set(categories.map((category) => category.slug)).size !== categories.length) throw badRequest('檔案中有重複的分類 slug');
  const articleSlugs = new Set(articles.map((article) => article.slug));
  const events = payload.events.map((event) => ({
    year: event?.year === null || event?.year === undefined || event?.year === '' ? null : Number(event.year),
    labelZh: asString(event?.labelZh, 120),
    labelEn: asString(event?.labelEn, 120),
    titleZh: asString(event?.titleZh, 300).trim(),
    titleEn: asString(event?.titleEn, 300).trim(),
    descriptionZh: asString(event?.descriptionZh, 3000),
    descriptionEn: asString(event?.descriptionEn, 3000),
    articleSlug: event?.articleSlug && articleSlugs.has(String(event.articleSlug)) ? String(event.articleSlug) : null,
    featured: Boolean(event?.featured),
  })).filter((event) => event.titleZh || event.titleEn);
  const settings = payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)
    ? Object.fromEntries(Object.entries(payload.settings).filter(([key, value]) => /^[a-z0-9_]+$/.test(key) && typeof value === 'string').slice(0, 200))
    : {};
  return { categories, articles, events, settings };
}

export async function importArchive(payload, { mode = 'merge', actor = null } = {}) {
  const normalizedMode = mode === 'replace' ? 'replace' : 'merge';
  const { categories, articles, events, settings } = normalizeBundle(payload);
  const backupFile = normalizedMode === 'replace' ? await writePreImportBackup(actor) : null;
  const mediaMapping = await materializeMedia(payload?.media);
  const stamp = nowIso();

  const upsertCategory = db.prepare(`
    INSERT INTO categories (slug, name_en, name_zh, description_en, description_zh, accent, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      name_en = excluded.name_en, name_zh = excluded.name_zh,
      description_en = excluded.description_en, description_zh = excluded.description_zh,
      accent = excluded.accent, position = excluded.position, updated_at = excluded.updated_at
  `);
  const findCategory = db.prepare('SELECT id FROM categories WHERE slug = ?');
  const upsertArticle = db.prepare(`
    INSERT INTO articles (
      slug, category_id, title_en, title_zh, subtitle_en, subtitle_zh,
      content_en, content_zh, tags_en, tags_zh, cover_image, "references", images,
      status, featured, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      category_id = excluded.category_id, title_en = excluded.title_en, title_zh = excluded.title_zh,
      subtitle_en = excluded.subtitle_en, subtitle_zh = excluded.subtitle_zh,
      content_en = excluded.content_en, content_zh = excluded.content_zh,
      tags_en = excluded.tags_en, tags_zh = excluded.tags_zh, cover_image = excluded.cover_image,
      "references" = excluded."references", images = excluded.images,
      status = excluded.status, featured = excluded.featured, updated_at = excluded.updated_at
  `);
  const findArticle = db.prepare('SELECT id FROM articles WHERE slug = ?');
  const insertEvent = db.prepare(`
    INSERT INTO events (year, label_en, label_zh, title_en, title_zh, description_en, description_zh, article_id, featured, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const upsertSetting = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  db.exec('BEGIN IMMEDIATE');
  try {
    if (normalizedMode === 'replace') {
      db.exec('DELETE FROM events; DELETE FROM articles; DELETE FROM categories; DELETE FROM settings;');
    }

    for (const category of categories) {
      upsertCategory.run(
        category.slug, category.nameEn, category.nameZh, category.descriptionEn, category.descriptionZh,
        category.accent, category.position, stamp, stamp,
      );
    }
    const categoryIds = new Map(categories.map((category) => [category.slug, Number(findCategory.get(category.slug)?.id || 0)]));
    if ([...categoryIds.values()].some((id) => !id)) throw new Error('A category could not be resolved after import');

    for (const article of articles) {
      const categoryId = categoryIds.get(article.categorySlug);
      const coverImage = rewriteUrl(article.coverImage, mediaMapping);
      const images = article.images.map((image) => normalizeImage(image, mediaMapping)).filter(Boolean);
      const contentZh = rewriteUrl(article.contentZh, mediaMapping);
      const contentEn = rewriteUrl(article.contentEn, mediaMapping);
      upsertArticle.run(
        article.slug, categoryId, article.titleEn, article.titleZh, article.subtitleEn, article.subtitleZh,
        contentEn, contentZh, JSON.stringify(article.tagsEn), JSON.stringify(article.tagsZh),
        coverImage, JSON.stringify(article.references), JSON.stringify(images), article.status,
        article.featured ? 1 : 0, dateOk(article.createdAt, stamp), dateOk(article.updatedAt, stamp),
      );
    }

    // Timeline is a complete set in the bundle; replacing it avoids duplicate years.
    db.exec('DELETE FROM events');
    for (const event of events) {
      const source = findArticle.get(event.articleSlug || '');
      insertEvent.run(
        Number.isFinite(event.year) ? event.year : null,
        event.labelEn || '', event.labelZh || '',
        event.titleEn || event.titleZh || '', event.titleZh || event.titleEn || '',
        event.descriptionEn, event.descriptionZh,
        source?.id ?? null, event.featured ? 1 : 0, stamp, stamp,
      );
    }

    for (const [key, value] of Object.entries(settings)) upsertSetting.run(key, String(value));

    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
    throw error;
  }

  const summary = {
    mode: normalizedMode,
    articles: articles.length,
    categories: categories.length,
    events: events.length,
    mediaFiles: mediaMapping.size,
    backupFile,
  };
  recordAudit({ actor, action: 'archive.import', targetType: 'archive', details: summary });
  return summary;
}
