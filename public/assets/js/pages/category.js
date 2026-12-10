import { api } from '../api.js';
import { t, articlePath, categoryPath, archivePath } from '../i18n.js';
import { articleCard, pageHead, emptyState, escapeHtml, breadcrumbs, tagLinks } from '../ui.js';
import { can } from '../auth.js';

export async function renderCategory(ctx) {
  const { locale, route } = ctx;
  const copy = t(locale);
  const slug = route.params.slug;
  const [categoryData, articleData] = await Promise.all([
    api.categories(locale),
    api.articles({ locale, status: 'published', category: slug, limit: 100 }),
  ]);
  const category = (categoryData.items || []).find((item) => item.slug === slug);
  if (!category) {
    return {
      html: `${breadcrumbs([{ label: copy.nav.home, href: ctx.paths.home }, { label: copy.categoriesTitle, href: ctx.paths.categories }, { label: slug }])}
        ${emptyState({ title: copy.notFoundTitle, text: copy.notFoundText, action: `<a class="btn btn-primary" href="${ctx.paths.categories}">${escapeHtml(copy.categoriesTitle)}</a>` })}`,
      title: `${copy.notFoundTitle} — PSYCHOCULTURA`,
      status: 404,
    };
  }
  const allTags = [...new Set(articleData.items.flatMap((article) => article.tags || []))].slice(0, 16);
  const cards = articleData.items.map((article, index) => articleCard(article, { locale, variant: 'default', index })).join('');
  return {
    html: `${breadcrumbs([{ label: copy.nav.home, href: ctx.paths.home }, { label: copy.categoriesTitle, href: ctx.paths.categories }, { label: category.name }])}
      <header class="category-hero" style="--accent:${escapeHtml(category.accent)}" data-reveal>
        <div class="category-hero-index">FIELD CATEGORY / ${String(category.position || '').padStart(2, '0')}</div>
        <div class="category-hero-main">
          <h1 class="page-title">${escapeHtml(category.name)}</h1>
          <p class="category-hero-english">${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)}</p>
        </div>
        <div class="category-hero-side">
          <p>${escapeHtml(category.description || '')}</p>
          <div class="category-hero-meta"><span>${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span>${can('taxonomy.manage') ? `<a href="${ctx.paths.desk}?tab=categories">${escapeHtml(copy.manageArchive)}</a>` : ''}</div>
        </div>
      </header>
      ${allTags.length ? `<div class="category-tagline"><span class="eyebrow">${escapeHtml(copy.tags)}</span><div>${tagLinks(allTags, locale, 12)}</div></div>` : ''}
      <section class="archive-results" data-reveal>
        <header class="results-head">
          <div><p class="eyebrow">${escapeHtml(copy.entriesCount(articleData.total))}</p><h2>${escapeHtml(category.name)}</h2></div>
          <a class="section-link" href="${archivePath(locale, { category: category.slug })}">${escapeHtml(copy.browseArchive)} <span aria-hidden="true">→</span></a>
        </header>
        ${cards ? `<div class="card-grid">${cards}</div>` : emptyState({ title: copy.emptyCategory, text: copy.noResultsHint, action: `<a class="btn btn-primary" href="${ctx.paths.archive}">${escapeHtml(copy.browseArchive)}</a>` })}
      </section>`,
    title: `${category.name} — PSYCHOCULTURA`,
  };
}
