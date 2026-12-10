import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

marked.setOptions({ gfm: true, breaks: false });

export const normalizeLocale = (value) => (value === 'en' ? 'en' : 'zh');

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const stripTags = (value = '') => value
  .replace(/<style[\s\S]*?<\/style>/gi, '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim();

const preserveCode = (markdown) => {
  const slots = [];
  let output = markdown.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g, (match) => {
    const token = `@@PSC_CODE_${slots.length}@@`;
    slots.push(match);
    return token;
  });
  return {
    markdown: output,
    restore(value) {
      return value.replace(/@@PSC_CODE_(\d+)@@/g, (_, index) => slots[Number(index)] ?? '');
    },
  };
};

function wikiLinkHtml({ target, label, locale, resolveLink }) {
  const cleanTarget = target.trim();
  const cleanLabel = (label || target).trim();
  const resolved = resolveLink?.(cleanTarget, locale) ?? null;
  if (!resolved) {
    const createUrl = `/${locale}/editor/new?title=${encodeURIComponent(cleanLabel)}`;
    const title = locale === 'zh' ? '尚未建立的條目 · Create this entry' : 'This entry does not exist yet · Create it';
    return `<a class="wikilink wikilink--missing" href="${createUrl}" title="${title}">${escapeHtml(cleanLabel)}</a>`;
  }
  const href = `/${locale}/article/${encodeURIComponent(resolved.slug)}`;
  const text = label ? cleanLabel : (resolved.title || cleanLabel);
  return `<a class="wikilink" href="${href}" data-article-slug="${escapeHtml(resolved.slug)}">${escapeHtml(text)}</a>`;
}

function citationsHtml(markdown, references) {
  return markdown.replace(/\[\[cite:(\d+)\]\]/g, (_, raw) => {
    const index = Number(raw);
    if (!Number.isInteger(index) || index < 1) return '';
    if (index > references.length) {
      return `<sup class="citation citation--missing" title="Citation outside the bibliography">[?]</sup>`;
    }
    return `<sup class="citation"><a href="#ref-${index}" aria-label="Reference ${index}">[${index}]</a></sup>`;
  });
}

function headingIdFromText(text, used) {
  const base = stripTags(text)
    .normalize('NFKC')
    .toLocaleLowerCase('zh-Hant')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'section';
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function addHeadingIdsAndToc(html) {
  const used = new Set();
  const toc = [];
  const withIds = html.replace(/<h([2-4])>([\s\S]*?)<\/h\1>/g, (full, level, inner) => {
    const id = headingIdFromText(inner, used);
    const label = stripTags(inner);
    toc.push({ id, level: Number(level), text: label });
    return `<h${level} id="${escapeHtml(id)}">${inner}</h${level}>`;
  });
  return { html: withIds, toc };
}

const sanitizeOptions = {
  allowedTags: [
    'p', 'br', 'em', 'strong', 'a', 'ul', 'ol', 'li', 'blockquote',
    'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'hr', 'img', 'table',
    'thead', 'tbody', 'tr', 'th', 'td', 'del', 'ins', 'sup', 'sub', 'span',
  ],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel', 'class', 'title', 'aria-label'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    code: ['class'],
    sup: ['class', 'title'],
    span: ['class'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href || '';
      if (/^https?:\/\//i.test(href)) {
        attribs.target = '_blank';
        attribs.rel = 'noopener noreferrer';
      }
      if (!attribs.class && /^https?:\/\//i.test(href)) attribs.class = 'external-link';
      return { tagName, attribs };
    },
    img: (tagName, attribs) => {
      attribs.loading = attribs.loading || 'lazy';
      return { tagName, attribs };
    },
  },
};

export function plainTextFromHtml(html) {
  return stripTags(html);
}

export function countReading(html) {
  const text = plainTextFromHtml(html);
  const cjkCharacters = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
  const latinText = text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, ' ');
  const latinWords = (latinText.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9'’-]+/g) || []).length;
  const raw = cjkCharacters + latinWords;
  const minutes = Math.max(1, Math.ceil(cjkCharacters / 300 + latinWords / 220));
  return { characters: cjkCharacters, words: latinWords, units: raw, minutes };
}

export function renderMarkdown(markdown = '', {
  locale = 'zh',
  references = [],
  resolveLink = () => null,
} = {}) {
  const protectedSource = preserveCode(String(markdown || ''));
  let source = protectedSource.markdown;

  source = source.replace(/\[\[(?!cite:)([^\]|]+?)(?:\|([^\]]+?))?\]\]/g, (_, target, label) => (
    wikiLinkHtml({ target, label, locale, resolveLink })
  ));
  source = citationsHtml(source, references);
  source = protectedSource.restore(source);

  const rawHtml = marked.parse(source);
  const sanitized = sanitizeHtml(rawHtml, sanitizeOptions);
  const { html, toc } = addHeadingIdsAndToc(sanitized);
  const reading = countReading(html);
  const excerpt = plainTextFromHtml(html).slice(0, 180);

  return {
    html,
    toc,
    excerpt,
    reading,
  };
}

