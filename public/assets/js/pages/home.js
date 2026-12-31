import { api } from '../api.js';
import { t, formatDate, formatNumber, articlePath, routePath } from '../i18n.js';
import {
  articleCard, featuredDossier, heroTitle, sectionHead, searchForm,
  timelinePreview, categoryTag, escapeHtml,
} from '../ui.js';

export async function renderHome(ctx) {
  const { locale } = ctx;
  const copy = t(locale);
  const data = await api.home(locale);
  const settings = data.settings || {};
  const stats = data.stats || {};
  const categories = data.categories || [];
  const recent = data.recent || [];
  const featured = data.featured || [];
  const heroArticle = featured[0] || recent[0] || null;
  const otherFeatured = featured.filter((item) => item.slug !== heroArticle?.slug).slice(0, 3);
  const heroTitleText = settings[`hero_title_${locale}`] || (locale === 'zh' ? '意識的\n另一部歷史' : 'An archive of\naltered states.');
  const eyebrow = settings[`hero_eyebrow_${locale}`] || copy.featuredKicker;
  const lede = settings[`hero_lede_${locale}`] || copy.footerNote;
  const mission = settings[`mission_${locale}`] || copy.openSourceNote;

  const categoryTiles = categories.map((category, index) => `
    <a class="category-tile" href="${routePath(locale, ['category', category.slug])}" style="--accent:${escapeHtml(category.accent)}">
      <span class="category-tile-top"><span class="category-tile-index">${String(index + 1).padStart(2, '0')}</span><span class="category-tile-count">${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span></span>
      <span class="category-tile-content">
        <span class="category-tile-name">${escapeHtml(category.name)}</span>
        <span class="category-tile-secondary">${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)}</span>
        <span class="category-tile-description">${escapeHtml(category.description || '')}</span>
      </span>
      <span class="category-tile-line" aria-hidden="true"></span>
      <span class="category-tile-arrow" aria-hidden="true">↗</span>
    </a>
  `).join('');

  const recentRows = recent.slice(0, 6).map((article, index) => `
    <li class="recent-row">
      <span class="recent-index">${String(index + 1).padStart(2, '0')}</span>
      <div class="recent-body">
        <div class="recent-meta">${categoryTag(article.category, locale, { link: false })}<span>${escapeHtml(formatDate(article.updatedAt, locale, 'short'))}</span></div>
        <h3><a href="${articlePath(locale, article.slug)}">${escapeHtml(article.title)}</a></h3>
      </div>
      <a class="recent-arrow" href="${articlePath(locale, article.slug)}" aria-label="${escapeHtml(copy.readEntry)}: ${escapeHtml(article.title)}" tabindex="-1">→</a>
    </li>
  `).join('');

  const featuredSection = otherFeatured.length ? `
    <section class="page-section featured-section" data-reveal>
      ${sectionHead({
        index: `01 / ${copy.featuredKicker}`,
        title: copy.featured,
        side: copy.featuredKicker,
        action: `<a class="section-link" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.browseArchive)} <span aria-hidden="true">→</span></a>`,
      })}
      <div class="featured-grid">
        ${otherFeatured.map((article, index) => articleCard(article, { locale, variant: 'feature', index })).join('')}
      </div>
    </section>
  ` : '';

  const html = `
    <section class="home-hero">
      <div class="home-hero-copy">
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <div class="hero-title-shell">
          ${locale === 'zh' ? '<span class="hero-ornament" aria-hidden="true">藏</span>' : ''}
          ${heroTitle(heroTitleText, locale)}
          <span class="hero-stamp" aria-hidden="true">${escapeHtml(copy.issueLabel)}<br>${locale === 'zh' ? '開放<br>典藏' : 'OPEN<br>STACK'}</span>
        </div>
        <p class="hero-lede">${escapeHtml(lede)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.browseArchive)} <span aria-hidden="true">→</span></a>
          <a class="btn btn-ghost" href="${routePath(locale, ['submit'])}" data-full-reload>${escapeHtml(copy.submitToUs)} <span aria-hidden="true">→</span></a>
          <button class="btn btn-quiet" type="button" data-random>
            <span class="random-dot" aria-hidden="true"></span>${escapeHtml(copy.randomEntry)}
          </button>
        </div>
        <dl class="hero-folio">
          <div><dt>${escapeHtml(copy.totalEntries)}</dt><dd>${escapeHtml(String(stats.published ?? '—'))}</dd></div>
          <div><dt>${escapeHtml(copy.categories)}</dt><dd>${escapeHtml(String(stats.activeCategories ?? '—'))}</dd></div>
          <div><dt>${escapeHtml(copy.lastRevised)}</dt><dd>${escapeHtml(stats.lastUpdated ? formatDate(stats.lastUpdated, locale, 'short') : '—')}</dd></div>
        </dl>
      </div>
      ${featuredDossier(heroArticle, locale)}
    </section>

    <section class="stack-bar" data-reveal>
      <div class="stack-search">
        <p class="eyebrow">${escapeHtml(copy.searchTheStack)}</p>
        <div class="stack-search-line">
          ${searchForm(locale)}
          <span class="stack-hint">${escapeHtml(copy.searchHint)}</span>
        </div>
      </div>
      <div class="stack-actions">
        <button class="btn btn-square" type="button" data-random aria-label="${escapeHtml(copy.randomEntry)}">
          <span aria-hidden="true">↯</span>
        </button>
        <a class="stack-link" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.viewAll)} <span aria-hidden="true">→</span></a>
      </div>
      <dl class="stack-stats">
        <div><dt>${escapeHtml(copy.distinctTags)}</dt><dd>${escapeHtml(String(stats.tags ?? 0))}</dd></div>
        <div><dt>${escapeHtml(copy.eventsRecorded)}</dt><dd>${escapeHtml(String(stats.events ?? 0))}</dd></div>
        <div><dt>${escapeHtml(copy.wordsHeld)}</dt><dd>${formatNumber(stats.wordsArchived || 0, locale)}</dd></div>
      </dl>
    </section>

    ${featuredSection}

    <section class="page-section recent-section" data-reveal>
      ${sectionHead({
        index: `02 / ${copy.recentKicker}`,
        title: copy.recent,
        side: copy.openSourceNote,
        action: `<a class="section-link" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.viewAll)} <span aria-hidden="true">→</span></a>`,
      })}
      <div class="home-split">
        <div class="recent-list-panel">
          <ol class="recent-list">${recentRows || `<li class="recent-empty">${escapeHtml(copy.emptyArchive)}</li>`}</ol>
        </div>
        <aside class="timeline-teaser" aria-labelledby="timeline-teaser-title">
          <div class="timeline-teaser-head">
            <p class="eyebrow" id="timeline-teaser-title">02B / ${escapeHtml(copy.chronology)}</p>
            <p class="timeline-teaser-copy">${escapeHtml(copy.chronologyHint)}</p>
          </div>
          ${timelinePreview(data.events || [], locale)}
          <a class="timeline-full-link" href="${routePath(locale, ['timeline'])}">${escapeHtml(copy.openTimeline)} <span aria-hidden="true">→</span></a>
        </aside>
      </div>
    </section>

    <section class="page-section categories-section" data-reveal>
      ${sectionHead({
        index: '03 / FIELD TAXONOMY',
        title: copy.browseByCategory,
        side: copy.categoriesKicker,
        action: `<a class="section-link" href="${routePath(locale, ['categories'])}">${escapeHtml(copy.viewAllCategories)} <span aria-hidden="true">→</span></a>`,
      })}
      <div class="category-grid">${categoryTiles}</div>
      <div class="category-footline">
        <span>${escapeHtml(copy.entriesCount(stats.published || 0))} · ${escapeHtml(copy.activeCategories)} ${escapeHtml(String(stats.activeCategories || 0))}</span>
        <a href="${routePath(locale, ['categories'])}">${escapeHtml(copy.categoriesTitle)} <span aria-hidden="true">→</span></a>
      </div>
    </section>

    <section class="home-statement" data-reveal>
      <p class="eyebrow">04 / ARCHIVE NOTE</p>
      <p class="statement-copy">${escapeHtml(mission)}</p>
      <div class="statement-meta">
        <span>${escapeHtml(copy.openArchive)} · ${escapeHtml(copy.liveEdition)}</span>
        <a class="text-link" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.browseArchive)} <span aria-hidden="true">→</span></a>
      </div>
    </section>
  `;

  return {
    html,
    title: locale === 'zh' ? 'PSYCHOCULTURA — 意識的另一部歷史' : 'PSYCHOCULTURA — An Archive of Altered States',
    description: lede,
  };
}
