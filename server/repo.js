import { db, articleSelect, nowIso } from './db.js';
import { renderMarkdown, plainTextFromHtml } from './markdown.js';
import { badRequest, conflict, notFound } from './errors.js';

const VALID_STATUSES = new Set(['draft', 'published', 'archived']);
const VALID_SORTS = new Set(['recent', 'newest', 'title', 'featured', 'oldest']);
const VALID_LOCALES = new Set(['zh', 'en']);

const safeJson = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const rowTags = (row, locale) => {
  const own = safeJson(row[`tags_${locale}`]);
  if (own.length) return own;
  const other = locale === 'zh' ? 'en' : 'zh';
  return safeJson(row[`tags_${other}`]);
};

const simpleExcerpt = (markdown, limit = 190) => String(markdown || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/\[\[cite:\d+\]\]/g, '')
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label || target)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/[#>*_`~]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, limit);

const readingFromMarkdown = (markdown) => {
  const text = simpleExcerpt(markdown, 1_000_000);
  const cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9'’-]+/g) || []).length;
  return Math.max(1, Math.ceil(cjk / 300 + latin / 220));
};

const normalizeLocale = (locale) => (VALID_LOCALES.has(locale) ? locale : 'zh');

function localizeImages(images, locale) {
  const loc = normalizeLocale(locale);
  const other = loc === 'zh' ? 'en' : 'zh';
  return safeJson(images).map((image) => {
    const suffix = loc === 'zh' ? 'Zh' : 'En';
    const fallbackSuffix = other === 'zh' ? 'Zh' : 'En';
    return {
      url: image.url,
      caption: image[`caption${suffix}`] || image[`caption${fallbackSuffix}`] || '',
      annotation: image[`annotation${suffix}`] || image[`annotation${fallbackSuffix}`] || '',
      credit: image.credit || '',
    };
  }).filter((image) => image.url);
}

function localizeRow(row, locale) {
  const loc = normalizeLocale(locale);
  const other = loc === 'zh' ? 'en' : 'zh';
  const category = {
    id: row.category_id,
    slug: row.category_slug,
    name: row[`category_name_${loc}`],
    nameEn: row.category_name_en,
    nameZh: row.category_name_zh,
    accent: row.category_accent,
  };
  return {
    id: row.id,
    slug: row.slug,
    status: row.status,
    featured: Boolean(row.featured),
    coverImage: row.cover_image,
    title: row[`title_${loc}`] || row[`title_${other}`] || row.slug,
    subtitle: row[`subtitle_${loc}`] || row[`subtitle_${other}`] || '',
    tags: rowTags(row, loc),
    category,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    contentLocale: row[`content_${loc}`]?.trim() ? loc : other,
    availableLocales: ['zh', 'en'].filter((code) => Boolean(row[`title_${code}`]?.trim() || row[`content_${code}`]?.trim())),
    titles: { zh: row.title_zh, en: row.title_en },
    readingMinutes: readingFromMarkdown(row[`content_${loc}`] || row[`content_${other}`]),
    excerpt: simpleExcerpt(row[`content_${loc}`] || row[`content_${other}`]),
  };
}

export function resolveInternalLink(target, locale = 'zh', { includeUnpublished = false } = {}) {
  const clean = String(target || '').trim();
  if (!clean) return null;
  const loc = normalizeLocale(locale);
  const row = db.prepare(`
    SELECT slug, title_en, title_zh, status
    FROM articles
    WHERE slug = ? COLLATE NOCASE
       OR title_en = ? COLLATE NOCASE
       OR title_zh = ? COLLATE NOCASE
    LIMIT 1
  `).get(clean, clean, clean);
  if (!row || (!includeUnpublished && row.status !== 'published')) return null;
  return { slug: row.slug, title: row[`title_${loc}`] || row.title_zh || row.title_en || row.slug };
}

export function getArticleRowBySlug(slug) {
  return db.prepare(`${articleSelect} WHERE a.slug = ?`).get(slug);
}

export function getArticleRowById(id) {
  return db.prepare(`${articleSelect} WHERE a.id = ?`).get(Number(id));
}

export function getPublicArticle(slug, locale = 'zh', { includeUnpublished = false } = {}) {
  const loc = normalizeLocale(locale);
  const row = getArticleRowBySlug(slug);
  if (!row) return null;
  if (!includeUnpublished && row.status !== 'published') return null;
  const other = loc === 'zh' ? 'en' : 'zh';
  const contentLocale = row[`content_${loc}`]?.trim() ? loc : other;
  const references = safeJson(row.references);
  const rendered = renderMarkdown(row[`content_${contentLocale}`] || '', {
    locale: loc,
    references,
    resolveLink: (target, targetLocale) => resolveInternalLink(target, targetLocale, { includeUnpublished }),
  });
  const base = localizeRow(row, loc);
  return {
    ...base,
    contentLocale,
    content: row[`content_${contentLocale}`] || '',
    rawContent: {
      zh: row.content_zh,
      en: row.content_en,
    },
    references,
    images: localizeImages(row.images, loc),
    html: rendered.html,
    toc: rendered.toc,
    reading: rendered.reading,
    excerpt: rendered.excerpt.slice(0, 190),
    related: relatedArticles(row, loc),
  };
}

export function relatedArticles(row, locale = 'zh', limit = 3) {
  const loc = normalizeLocale(locale);
  const ownTags = new Set((rowTags(row, loc) || []).map((tag) => tag.toLowerCase()));
  const candidates = db.prepare(`
    ${articleSelect}
    WHERE a.status = 'published' AND a.id <> ?
    ORDER BY a.updated_at DESC
  `).all(row.id);
  const scored = candidates.map((candidate) => {
    const tags = rowTags(candidate, loc);
    const overlap = tags.filter((tag) => ownTags.has(tag.toLowerCase())).length;
    const sameCategory = candidate.category_id === row.category_id ? 2 : 0;
    return { row: candidate, score: overlap * 2 + sameCategory };
  }).sort((a, b) => b.score - a.score || String(b.row.updated_at).localeCompare(String(a.row.updated_at)));
  const selected = scored.filter((item) => item.score > 0);
  for (const item of scored) {
    if (selected.length >= limit) break;
    if (!selected.includes(item)) selected.push(item);
  }
  return selected.slice(0, limit).map(({ row: candidate }) => localizeRow(candidate, loc));
}

const escapeLike = (value) => String(value).replace(/[\\%_]/g, (char) => `\\${char}`);

function buildArticleWhere({ locale, status, category, tag, q, featured }) {
  const loc = normalizeLocale(locale);
  const other = loc === 'zh' ? 'en' : 'zh';
  const clauses = [];
  const params = [];

  if (status && status !== 'all') {
    if (!VALID_STATUSES.has(status)) throw badRequest('不明確的文章狀態');
    clauses.push('a.status = ?');
    params.push(status);
  } else if (!status) {
    clauses.push("a.status = 'published'");
  }

  if (category) {
    clauses.push('c.slug = ?');
    params.push(String(category));
  }

  if (tag) {
    clauses.push(`(
      EXISTS (SELECT 1 FROM json_each(a.tags_${loc}) WHERE json_each.value = ?)
      OR EXISTS (SELECT 1 FROM json_each(a.tags_${other}) WHERE json_each.value = ?)
    )`);
    params.push(String(tag), String(tag));
  }

  if (featured) clauses.push('a.featured = 1');

  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    clauses.push(`(
      a.title_${loc} LIKE ? ESCAPE '\\' OR a.title_${other} LIKE ? ESCAPE '\\'
      OR a.subtitle_${loc} LIKE ? ESCAPE '\\' OR a.subtitle_${other} LIKE ? ESCAPE '\\'
      OR a.content_${loc} LIKE ? ESCAPE '\\' OR a.content_${other} LIKE ? ESCAPE '\\'
      OR a.tags_${loc} LIKE ? ESCAPE '\\' OR a.tags_${other} LIKE ? ESCAPE '\\'
    )`);
    params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params, locale: loc };
}

function orderByFor(sort, locale) {
  const loc = normalizeLocale(locale);
  switch (sort) {
    case 'newest': return 'a.created_at DESC, a.id DESC';
    case 'oldest': return 'a.created_at ASC, a.id ASC';
    case 'title': return `COALESCE(NULLIF(a.title_${loc}, ''), a.title_en) COLLATE NOCASE ASC, a.id ASC`;
    case 'featured': return 'a.featured DESC, a.updated_at DESC';
    case 'recent':
    default: return 'a.updated_at DESC, a.id DESC';
  }
}

export function listPublicArticles(options = {}) {
  const locale = normalizeLocale(options.locale);
  const sort = VALID_SORTS.has(options.sort) ? options.sort : 'recent';
  const limit = Math.min(Math.max(Number(options.limit) || 24, 1), 100);
  const offset = Math.max(Number(options.offset) || 0, 0);
  const status = options.status === 'all' || options.status === 'draft' || options.status === 'archived'
    ? options.status
    : (options.status || 'published');
  const queryShape = buildArticleWhere({ ...options, locale, status });
  const total = db.prepare(`
    SELECT COUNT(*) AS count FROM articles a JOIN categories c ON c.id = a.category_id
    ${queryShape.where}
  `).get(...queryShape.params).count;
  const rows = db.prepare(`
    ${articleSelect}
    ${queryShape.where}
    ORDER BY ${orderByFor(sort, locale)}
    LIMIT ? OFFSET ?
  `).all(...queryShape.params, limit, offset);
  return {
    items: rows.map((row) => localizeRow(row, locale)),
    total: Number(total),
    limit,
    offset,
  };
}

export function randomPublicArticle(locale = 'zh') {
  const row = db.prepare(`
    ${articleSelect}
    WHERE a.status = 'published'
    ORDER BY RANDOM()
    LIMIT 1
  `).get();
  return row ? localizeRow(row, locale) : null;
}

export function listAdminArticles({ q = '', status = 'all', category = '', tag = '', locale = 'zh' } = {}) {
  const loc = normalizeLocale(locale);
  const shape = buildArticleWhere({ locale: loc, status, category, tag, q });
  const rows = db.prepare(`
    ${articleSelect}
    ${shape.where}
    ORDER BY a.updated_at DESC, a.id DESC
  `).all(...shape.params);
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    status: row.status,
    featured: Boolean(row.featured),
    title: row[`title_${loc}`] || row.title_en || row.title_zh || row.slug,
    titles: { zh: row.title_zh, en: row.title_en },
    category: { id: row.category_id, slug: row.category_slug, name: row[`category_name_${loc}`], accent: row.category_accent },
    coverImage: row.cover_image,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
    tags: rowTags(row, loc),
  }));
}

export function getAdminArticle(id) {
  const row = getArticleRowById(id);
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    categoryId: row.category_id,
    category: {
      id: row.category_id,
      slug: row.category_slug,
      nameEn: row.category_name_en,
      nameZh: row.category_name_zh,
      accent: row.category_accent,
    },
    status: row.status,
    featured: Boolean(row.featured),
    coverImage: row.cover_image,
    references: safeJson(row.references),
    images: safeJson(row.images),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    translations: {
      en: {
        title: row.title_en || '',
        subtitle: row.subtitle_en || '',
        content: row.content_en || '',
        tags: safeJson(row.tags_en),
      },
      zh: {
        title: row.title_zh || '',
        subtitle: row.subtitle_zh || '',
        content: row.content_zh || '',
        tags: safeJson(row.tags_zh),
      },
    },
  };
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  return tags
    .map((tag) => String(tag || '').trim().replace(/\s+/g, ' '))
    .filter((tag) => tag && !seen.has(tag.toLowerCase()) && seen.add(tag.toLowerCase()))
    .slice(0, 24);
}

function normalizeImages(images) {
  if (!Array.isArray(images)) return [];
  return images.map((image) => ({
    url: /^(https?:\/\/|\/uploads\/|\/assets\/)/i.test(String(image?.url || '').trim()) ? String(image.url).trim().slice(0, 1000) : '',
    captionZh: String(image?.captionZh || '').trim().slice(0, 500),
    captionEn: String(image?.captionEn || '').trim().slice(0, 500),
    annotationZh: String(image?.annotationZh || '').trim().slice(0, 2000),
    annotationEn: String(image?.annotationEn || '').trim().slice(0, 2000),
    credit: String(image?.credit || '').trim().slice(0, 300),
  })).filter((image) => image.url).slice(0, 16);
}

function normalizeReferences(references) {
  if (!Array.isArray(references)) return [];
  return references
    .map((reference) => ({
      author: String(reference?.author || '').trim().slice(0, 240),
      year: String(reference?.year || '').trim().slice(0, 40),
      title: String(reference?.title || '').trim().slice(0, 400),
      publisher: String(reference?.publisher || '').trim().slice(0, 300),
      url: /^https?:\/\//i.test(String(reference?.url || '').trim()) ? String(reference.url).trim().slice(0, 1000) : '',
    }))
    .filter((reference) => reference.title || reference.author || reference.url)
    .slice(0, 60);
}

export function slugify(value = '') {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 88);
}

function uniqueSlug(base, excludeId = null) {
  let candidate = base || `entry-${Date.now().toString(36)}`;
  let index = 2;
  while (true) {
    const existing = db.prepare('SELECT id FROM articles WHERE slug = ?').get(candidate);
    if (!existing || Number(existing.id) === Number(excludeId)) return candidate;
    candidate = `${base}-${index}`;
    index += 1;
  }
}

function validateArticlePayload(payload) {
  if (!payload || typeof payload !== 'object') throw badRequest('缺少文章資料');
  const translations = payload.translations && typeof payload.translations === 'object' ? payload.translations : {};
  const status = payload.status || 'draft';
  if (!VALID_STATUSES.has(status)) throw badRequest('文章狀態不正確');

  const categoryId = Number(payload.categoryId);
  if (!categoryId) throw badRequest('請選擇文章分類');
  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!category) throw badRequest('分類不存在');

  const normalized = {};
  for (const locale of ['zh', 'en']) {
    const source = translations[locale] || {};
    const title = String(source.title || '').trim().slice(0, 240);
    const subtitle = String(source.subtitle || '').trim().slice(0, 500);
    const content = String(source.content || '').slice(0, 300_000);
    const tags = normalizeTags(source.tags);
    normalized[locale] = { title, subtitle, content, tags };
  }

  const hasAnyTitle = Boolean(normalized.zh.title || normalized.en.title);
  if (!hasAnyTitle) throw badRequest('至少需要一個語言的標題');
  if (status === 'published' && !normalized.zh.content.trim() && !normalized.en.content.trim()) {
    throw badRequest('發布前需要至少一個語言的內文');
  }

  for (const locale of ['zh', 'en']) {
    if ((normalized[locale].subtitle || normalized[locale].content) && !normalized[locale].title) {
      throw badRequest(locale === 'zh' ? '中文內文需要一個標題' : 'English content needs a title');
    }
  }

  const requestedSlug = slugify(payload.slug || normalized.en.title || normalized.zh.title);
  if (!requestedSlug) throw badRequest('請提供有效的網址代稱');
  const slug = uniqueSlug(requestedSlug, payload.id || null);

  const coverImage = String(payload.coverImage || '').trim();
  if (coverImage && !/^(https?:\/\/|\/uploads\/|\/assets\/)/i.test(coverImage)) {
    throw badRequest('封面圖片路徑不正確');
  }

  return {
    slug,
    categoryId,
    status,
    featured: Boolean(payload.featured),
    coverImage,
    references: normalizeReferences(payload.references),
    images: normalizeImages(payload.images),
    translations: normalized,
  };
}

export function createArticle(payload) {
  const data = validateArticlePayload(payload);
  const stamp = nowIso();
  try {
    const result = db.prepare(`
      INSERT INTO articles (
        slug, category_id, title_en, title_zh, subtitle_en, subtitle_zh,
        content_en, content_zh, tags_en, tags_zh, cover_image, "references", images,
        status, featured, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.slug, data.categoryId,
      data.translations.en.title, data.translations.zh.title,
      data.translations.en.subtitle, data.translations.zh.subtitle,
      data.translations.en.content, data.translations.zh.content,
      JSON.stringify(data.translations.en.tags), JSON.stringify(data.translations.zh.tags),
      data.coverImage, JSON.stringify(data.references), JSON.stringify(data.images), data.status,
      data.featured ? 1 : 0, stamp, stamp,
    );
    return getAdminArticle(Number(result.lastInsertRowid));
  } catch (error) {
    if (String(error.message).includes('UNIQUE constraint failed')) {
      throw conflict('這個網址代稱已被使用');
    }
    throw error;
  }
}

export function updateArticle(id, payload) {
  const current = getArticleRowById(id);
  if (!current) throw notFound('找不到文章');
  const data = validateArticlePayload({ ...payload, id });
  const stamp = nowIso();
  try {
    db.prepare(`
      UPDATE articles SET
        slug = ?, category_id = ?, title_en = ?, title_zh = ?, subtitle_en = ?, subtitle_zh = ?,
        content_en = ?, content_zh = ?, tags_en = ?, tags_zh = ?, cover_image = ?, "references" = ?, images = ?,
        status = ?, featured = ?, updated_at = ?
      WHERE id = ?
    `).run(
      data.slug, data.categoryId,
      data.translations.en.title, data.translations.zh.title,
      data.translations.en.subtitle, data.translations.zh.subtitle,
      data.translations.en.content, data.translations.zh.content,
      JSON.stringify(data.translations.en.tags), JSON.stringify(data.translations.zh.tags),
      data.coverImage, JSON.stringify(data.references), JSON.stringify(data.images), data.status,
      data.featured ? 1 : 0, stamp, Number(id),
    );
  } catch (error) {
    if (String(error.message).includes('UNIQUE constraint failed')) {
      throw conflict('這個網址代稱已被使用');
    }
    throw error;
  }
  return getAdminArticle(Number(id));
}

export function deleteArticle(id) {
  const result = db.prepare('DELETE FROM articles WHERE id = ?').run(Number(id));
  return result.changes > 0;
}

export function setArticleStatus(id, status) {
  if (!VALID_STATUSES.has(status)) throw badRequest('文章狀態不正確');
  const row = getArticleRowById(id);
  if (!row) throw notFound('找不到文章');
  db.prepare('UPDATE articles SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), Number(id));
  return getAdminArticle(Number(id));
}

/* ---------------- categories ---------------- */

export function listCategories({ includeCounts = true, locale = 'zh' } = {}) {
  const loc = normalizeLocale(locale);
  const rows = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM articles a WHERE a.category_id = c.id AND a.status = 'published') AS published_count,
      (SELECT COUNT(*) FROM articles a WHERE a.category_id = c.id) AS total_count
    FROM categories c
    ORDER BY c.position ASC, c.id ASC
  `).all();
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row[`name_${loc}`],
    nameEn: row.name_en,
    nameZh: row.name_zh,
    description: row[`description_${loc}`],
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
    accent: row.accent,
    position: row.position,
    publishedCount: includeCounts ? Number(row.published_count) : undefined,
    totalCount: includeCounts ? Number(row.total_count) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function getCategoryById(id) {
  return db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(id));
}

function validateCategory(payload, currentId = null) {
  const slug = slugify(payload?.slug || payload?.nameEn || '');
  const nameEn = String(payload?.nameEn || '').trim().slice(0, 120);
  const nameZh = String(payload?.nameZh || '').trim().slice(0, 120);
  if (!slug) throw badRequest('分類需要有效的 slug');
  if (!nameEn || !nameZh) throw badRequest('分類需要英文與中文名稱');
  const accent = /^#[0-9a-f]{6}$/i.test(String(payload?.accent || '')) ? String(payload.accent) : '#ff2e88';
  const duplicate = db.prepare('SELECT id FROM categories WHERE slug = ? AND id <> ?').get(slug, Number(currentId) || 0);
  if (duplicate) throw conflict('分類 slug 已存在');
  const position = Number.isFinite(Number(payload?.position)) ? Number(payload.position) : 0;
  return {
    slug,
    nameEn,
    nameZh,
    descriptionEn: String(payload?.descriptionEn || '').trim().slice(0, 500),
    descriptionZh: String(payload?.descriptionZh || '').trim().slice(0, 500),
    accent,
    position,
  };
}

export function createCategory(payload) {
  const data = validateCategory(payload);
  if (!data.position) {
    const max = db.prepare('SELECT COALESCE(MAX(position), 0) AS value FROM categories').get().value;
    data.position = Number(max) + 1;
  }
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO categories (slug, name_en, name_zh, description_en, description_zh, accent, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(data.slug, data.nameEn, data.nameZh, data.descriptionEn, data.descriptionZh, data.accent, data.position, stamp, stamp);
  return listCategories().find((category) => category.id === Number(result.lastInsertRowid));
}

export function updateCategory(id, payload) {
  const current = getCategoryById(id);
  if (!current) throw notFound('找不到分類');
  const data = validateCategory(payload, id);
  const stamp = nowIso();
  db.prepare(`
    UPDATE categories SET slug=?, name_en=?, name_zh=?, description_en=?, description_zh=?, accent=?, position=?, updated_at=?
    WHERE id=?
  `).run(data.slug, data.nameEn, data.nameZh, data.descriptionEn, data.descriptionZh, data.accent, data.position || current.position, stamp, Number(id));
  return listCategories().find((category) => category.id === Number(id));
}

export function deleteCategory(id) {
  const category = getCategoryById(id);
  if (!category) throw notFound('找不到分類');
  const count = db.prepare('SELECT COUNT(*) AS count FROM articles WHERE category_id = ?').get(Number(id)).count;
  if (Number(count) > 0) {
    throw conflict(`此分類仍有 ${count} 篇文章，請先移動文章再刪除`);
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(Number(id));
  return true;
}

/* ---------------- events ---------------- */

export function listEvents({ locale = 'zh', featuredOnly = false, limit = 50 } = {}) {
  const loc = normalizeLocale(locale);
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const rows = db.prepare(`
    SELECT e.*, a.slug AS article_slug, a.title_en AS article_title_en, a.title_zh AS article_title_zh
    FROM events e
    LEFT JOIN articles a ON a.id = e.article_id AND a.status = 'published'
    ${featuredOnly ? 'WHERE e.featured = 1' : ''}
    ORDER BY COALESCE(e.year, 9999) ASC, e.id ASC
    LIMIT ?
  `).all(safeLimit);
  return rows.map((row) => ({
    id: row.id,
    year: row.year,
    label: row[`label_${loc}`] || String(row.year ?? ''),
    title: row[`title_${loc}`],
    description: row[`description_${loc}`],
    featured: Boolean(row.featured),
    article: row.article_slug ? {
      slug: row.article_slug,
      title: row[`article_title_${loc}`] || row.article_title_en || row.article_slug,
    } : null,
  }));
}

export function getAdminEvent(id) {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(id));
  if (!row) return null;
  return {
    id: row.id,
    year: row.year,
    labelEn: row.label_en,
    labelZh: row.label_zh,
    titleEn: row.title_en,
    titleZh: row.title_zh,
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
    articleId: row.article_id,
    featured: Boolean(row.featured),
    updatedAt: row.updated_at,
  };
}

export function listAdminEvents() {
  return db.prepare('SELECT id FROM events ORDER BY COALESCE(year, 9999) ASC, id ASC').all()
    .map((row) => getAdminEvent(row.id));
}

function validateEvent(payload) {
  if (!payload) throw badRequest('缺少事件資料');
  const yearRaw = payload.year;
  const year = yearRaw === '' || yearRaw === null || yearRaw === undefined ? null : Number(yearRaw);
  if (year !== null && !Number.isInteger(year)) throw badRequest('年份需要是整數');
  const titleEn = String(payload.titleEn || '').trim().slice(0, 240);
  const titleZh = String(payload.titleZh || '').trim().slice(0, 240);
  if (!titleEn || !titleZh) throw badRequest('事件需要中英文標題');
  let articleId = payload.articleId ? Number(payload.articleId) : null;
  if (articleId && !getArticleRowById(articleId)) articleId = null;
  return {
    year,
    labelEn: String(payload.labelEn || (year ?? '')).trim().slice(0, 40),
    labelZh: String(payload.labelZh || (year ?? '')).trim().slice(0, 40),
    titleEn,
    titleZh,
    descriptionEn: String(payload.descriptionEn || '').trim().slice(0, 1200),
    descriptionZh: String(payload.descriptionZh || '').trim().slice(0, 1200),
    articleId,
    featured: Boolean(payload.featured),
  };
}

export function createEvent(payload) {
  const data = validateEvent(payload);
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO events (year, label_en, label_zh, title_en, title_zh, description_en, description_zh, article_id, featured, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(data.year, data.labelEn, data.labelZh, data.titleEn, data.titleZh, data.descriptionEn, data.descriptionZh, data.articleId, data.featured ? 1 : 0, stamp, stamp);
  return getAdminEvent(Number(result.lastInsertRowid));
}

export function updateEvent(id, payload) {
  if (!getAdminEvent(id)) throw notFound('找不到事件');
  const data = validateEvent(payload);
  const stamp = nowIso();
  db.prepare(`
    UPDATE events SET year=?, label_en=?, label_zh=?, title_en=?, title_zh=?, description_en=?, description_zh=?, article_id=?, featured=?, updated_at=?
    WHERE id=?
  `).run(data.year, data.labelEn, data.labelZh, data.titleEn, data.titleZh, data.descriptionEn, data.descriptionZh, data.articleId, data.featured ? 1 : 0, stamp, Number(id));
  return getAdminEvent(Number(id));
}

export function deleteEvent(id) {
  return db.prepare('DELETE FROM events WHERE id = ?').run(Number(id)).changes > 0;
}

/* ---------------- tags, stats, settings ---------------- */

export function listTags(locale = 'zh') {
  const loc = normalizeLocale(locale);
  const rows = db.prepare("SELECT tags_en, tags_zh FROM articles WHERE status = 'published'").all();
  const counts = new Map();
  for (const row of rows) {
    for (const tag of rowTags(row, loc)) {
      const clean = String(tag).trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { tag: clean, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, loc));
}

export function getStats(locale = 'zh') {
  const loc = normalizeLocale(locale);
  const counts = db.prepare(`
    SELECT status, COUNT(*) AS count FROM articles GROUP BY status
  `).all();
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, Number(row.count)]));
  const publishedContents = db.prepare("SELECT content_en, content_zh FROM articles WHERE status = 'published'").all();
  let units = 0;
  for (const item of publishedContents) {
    const text = String(item[`content_${loc}`] || '');
    units += (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
    units += (text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9'’-]+/g) || []).length;
  }
  const publishedCategories = db.prepare(`
    SELECT COUNT(DISTINCT a.category_id) AS count
    FROM articles a WHERE a.status = 'published'
  `).get().count;
  const categories = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  const events = db.prepare('SELECT COUNT(*) AS count FROM events').get().count;
  const last = db.prepare("SELECT MAX(updated_at) AS value FROM articles WHERE status = 'published'").get().value;
  return {
    published: byStatus.published || 0,
    drafts: byStatus.draft || 0,
    archived: byStatus.archived || 0,
    categories: Number(categories),
    activeCategories: Number(publishedCategories),
    tags: listTags(loc).length,
    events: Number(events),
    wordsArchived: units,
    lastUpdated: last || null,
  };
}

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function updateSettings(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw badRequest('設定格式不正確');
  const allowed = /^(hero|footer|mission)_[a-z_]+$/;
  const update = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  let changed = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const [key, value] of Object.entries(values)) {
      if (!allowed.test(key)) continue;
      update.run(key, String(value ?? '').slice(0, 5000));
      changed += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { changed, settings: getSettings() };
}

export { simpleExcerpt, normalizeLocale };
