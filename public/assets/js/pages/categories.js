import { api } from '../api.js';
import { t, categoryPath } from '../i18n.js';
import { pageHead, escapeHtml, emptyState } from '../ui.js';
import { can } from '../auth.js';

export async function renderCategories(ctx) {
  const { locale } = ctx;
  const copy = t(locale);
  const data = await api.categories(locale);
  const categories = data.items || [];
  const tiles = categories.map((category, index) => `
    <a class="category-index-card" href="${categoryPath(locale, category.slug)}" style="--accent:${escapeHtml(category.accent)}">
      <span class="category-index-number">${String(index + 1).padStart(2, '0')}</span>
      <span class="category-index-line" aria-hidden="true"></span>
      <h2>${escapeHtml(category.name)}</h2>
      <span class="category-index-english">${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)}</span>
      <p>${escapeHtml(category.description || '')}</p>
      <span class="category-index-footer"><span>${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span><span aria-hidden="true">↗</span></span>
    </a>
  `).join('');
  return {
    html: `${pageHead({
      kicker: 'FIELD TAXONOMY / 分類',
      title: copy.categoriesTitle,
      lede: copy.categoriesKicker,
      extra: `<div class="page-head-meta"><span>${escapeHtml(copy.allCategories)} · ${categories.length}</span>${can('taxonomy.manage') ? `<a href="${ctx.paths.desk}?tab=categories">${escapeHtml(copy.manageArchive)} <span aria-hidden="true">→</span></a>` : ''}</div>`,
    })}
    <section class="category-index" data-reveal>
      ${tiles || emptyState({ title: copy.noResults, text: copy.emptyArchive })}
    </section>
    <div class="index-footnote">
      <p>${escapeHtml(copy.openSourceNote)}</p>
      <span>PSYCHOCULTURA / TAXONOMY</span>
    </div>`,
    title: `${copy.categoriesTitle} — PSYCHOCULTURA`,
  };
}
