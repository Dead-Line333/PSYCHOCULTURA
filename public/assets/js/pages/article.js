import { api, ApiError } from '../api.js';
import { t, formatDate, articlePath, categoryPath, archivePath, routePath, editorPath } from '../i18n.js';
import {
  articleCard, breadcrumbs, categoryTag, escapeHtml, emptyState, errorState,
  statusBadge, tagLinks, safeUrl,
} from '../ui.js';
import { showToast } from '../toast.js';
import { openDialog } from '../dialog.js';
import { can } from '../auth.js';

function tocMarkup(toc, locale) {
  if (!toc?.length) return '';
  return `<ol class="toc-list">${toc.map((item) => `
    <li class="toc-item toc-item--h${item.level}">
      <a href="#${encodeURIComponent(item.id)}" data-toc-link data-heading-id="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>
    </li>
  `).join('')}</ol>`;
}

function referencesMarkup(references, locale) {
  const copy = t(locale);
  if (!references?.length) return `<div class="references"><p class="eyebrow">${escapeHtml(copy.references)}</p><p class="reference-empty">${escapeHtml(copy.noReference)}</p></div>`;
  return `<section class="references" id="references" aria-labelledby="references-title">
    <div class="references-head">
      <p class="eyebrow" id="references-title">${escapeHtml(copy.references)}</p>
      <span class="mono-count">${String(references.length).padStart(2, '0')} SOURCES</span>
    </div>
    <ol class="reference-list">
      ${references.map((reference, index) => `
        <li class="reference-item" id="ref-${index + 1}">
          <span class="reference-index">${String(index + 1).padStart(2, '0')}</span>
          <div class="reference-body">
            <p class="reference-title">${escapeHtml(reference.title || reference.author || '—')}</p>
            <p class="reference-meta">
              ${reference.author ? `<span>${escapeHtml(reference.author)}</span>` : ''}
              ${reference.year ? `<span>${escapeHtml(reference.year)}</span>` : ''}
              ${reference.publisher ? `<span>${escapeHtml(reference.publisher)}</span>` : ''}
            </p>
            ${reference.url ? `<a class="reference-link" href="${escapeHtml(reference.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t(locale).referenceLink)} <span aria-hidden="true">↗</span></a>` : ''}
          </div>
        </li>
      `).join('')}
    </ol>
  </section>`;
}

function figuresMarkup(images, locale) {
  const copy = t(locale);
  if (!images?.length) return '';
  return `<section class="entry-figures" aria-labelledby="figures-title">
    <div class="figures-head">
      <div><p class="eyebrow">${escapeHtml(copy.figuresKicker)}</p><h2 id="figures-title">${escapeHtml(copy.figuresTitle)}</h2></div>
      <span class="figures-count">${String(images.length).padStart(2, '0')} PLATE${images.length === 1 ? '' : 'S'}</span>
    </div>
    <div class="figure-grid">
      ${images.map((image, index) => {
        const caption = image.caption || copy.figureNoCaption;
        return `<figure class="entry-figure" id="figure-${index + 1}">
          <button class="figure-open" type="button" data-figure-index="${index}" aria-label="${escapeHtml(`${copy.figureView}: ${caption}`)}">
            <img src="${escapeHtml(safeUrl(image.url))}" alt="${escapeHtml(image.caption || '')}" loading="lazy" decoding="async">
            <span class="figure-zoom" aria-hidden="true">↗</span>
            <span class="figure-number">Plate ${String(index + 1).padStart(2, '0')}</span>
          </button>
          <figcaption>
            <p class="figure-caption">${escapeHtml(caption)}</p>
            ${image.annotation ? `<p class="figure-annotation">${escapeHtml(image.annotation)}</p>` : ''}
            ${image.credit ? `<p class="figure-credit">${escapeHtml(copy.figureCreditLabel)} · ${escapeHtml(image.credit)}</p>` : ''}
          </figcaption>
        </figure>`;
      }).join('')}
    </div>
  </section>`;
}

export async function renderArticle(ctx) {
  const { locale, route } = ctx;
  const copy = t(locale);
  let article;
  try {
    article = await api.article(route.params.slug, locale);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return {
        html: `${breadcrumbs([{ label: copy.nav.home, href: ctx.paths.home }, { label: copy.nav.archive, href: ctx.paths.archive }, { label: copy.notFoundTitle }])}
          ${emptyState({ title: copy.notFoundTitle, text: copy.notFoundText, action: `<a class="btn btn-primary" href="${ctx.paths.archive}">${escapeHtml(copy.backToArchive)}</a>` })}`,
        title: `${copy.notFoundTitle} — PSYCHOCULTURA`,
        status: 404,
      };
    }
    throw error;
  }

  const cover = safeUrl(article.coverImage);
  const accent = article.category?.accent || '#ff2e88';
  const dateUpdated = formatDate(article.updatedAt, locale);
  const dateCreated = formatDate(article.createdAt, locale);
  const fallback = article.contentLocale && article.contentLocale !== locale;
  const toc = article.toc || [];
  const tags = article.tags || [];
  const related = article.related || [];
  const editable = can('article.update');
  const statusBanner = editable && article.status === 'draft'
    ? `<div class="status-banner status-banner--draft"><span class="status-pill status-pill--draft">${escapeHtml(copy.draftBanner)}</span><a href="${editorPath(locale, article.id)}">${escapeHtml(copy.editEntry)}</a></div>`
    : editable && article.status === 'archived'
      ? `<div class="status-banner status-banner--archived"><span class="status-pill status-pill--archived">${escapeHtml(copy.archivedBanner)}</span><a href="${editorPath(locale, article.id)}">${escapeHtml(copy.editEntry)}</a></div>`
      : '';
  const translationNotice = fallback ? `<div class="translation-notice"><span aria-hidden="true">◌</span><p>${escapeHtml(copy.translationFallback)}</p></div>` : '';
  const editHref = editorPath(locale, article.id);
  const editLink = editable
    ? `<a class="entry-edit" href="${editHref}">${escapeHtml(copy.editEntry)} <span aria-hidden="true">↗</span></a>`
    : '';
  const railEditLink = editable
    ? `<a class="rail-button" href="${editHref}">${escapeHtml(copy.editEntry)} <span aria-hidden="true">✎</span></a>`
    : '';
  const relatedGrid = related.length
    ? `<div class="related-grid">${related.map((item, index) => articleCard(item, { locale, variant: 'related', index })).join('')}</div>`
    : '';

  const tocPanel = toc.length ? `
    <nav class="toc" aria-labelledby="toc-title">
      <div class="rail-head">
        <p class="eyebrow" id="toc-title">${escapeHtml(copy.tableOfContents)}</p>
        <span class="rail-count">${String(toc.length).padStart(2, '0')}</span>
      </div>
      ${tocMarkup(toc, locale)}
    </nav>
  ` : '';
  const mobileToc = toc.length ? `
    <details class="mobile-toc">
      <summary><span>${escapeHtml(copy.tableOfContents)}</span><span>${String(toc.length).padStart(2, '0')} <i aria-hidden="true">＋</i></span></summary>
      ${tocMarkup(toc, locale)}
    </details>
  ` : '';

  const html = `
    <div class="read-progress" aria-hidden="true"><span data-read-progress></span></div>
    ${breadcrumbs([
      { label: copy.nav.home, href: ctx.paths.home },
      { label: copy.nav.archive, href: ctx.paths.archive },
      { label: article.category?.name || copy.inCategory, href: article.category ? categoryPath(locale, article.category.slug) : '' },
      { label: article.title },
    ])}
    <article class="entry" style="--accent:${escapeHtml(accent)}">
      <header class="entry-header">
        <div class="entry-headline">
          <p class="eyebrow">FILE / ${String(article.id).padStart(3, '0')} · ${escapeHtml(article.category?.name || '')}</p>
          <div class="entry-title-row">
            <h1 class="entry-title">${escapeHtml(article.title)}</h1>
            ${article.status !== 'published' ? statusBadge(locale, article.status) : ''}
          </div>
          <p class="entry-subtitle">${escapeHtml(article.subtitle || '')}</p>
          <div class="entry-meta">
            <span>${escapeHtml(copy.firstPublished)} · ${escapeHtml(dateCreated)}</span>
            <span>${escapeHtml(copy.updated)} · ${escapeHtml(dateUpdated)}</span>
            <span>${escapeHtml(copy.readingTime(article.readingMinutes || 1))}</span>
            <span>${escapeHtml(copy.writtenIn)} · ${escapeHtml(article.contentLocale === 'zh' ? '中文' : 'English')}</span>
          </div>
          <div class="entry-tags-row">
            <div class="entry-tags">${tagLinks(tags, locale, 8)}</div>
            ${editLink}
          </div>
        </div>
        <figure class="entry-cover ${cover ? '' : 'is-fallback'}" style="--accent:${escapeHtml(accent)}">
          ${cover ? `<img src="${escapeHtml(cover)}" alt="" decoding="async">` : `<span class="entry-cover-fallback"><span>${escapeHtml(article.category?.name || 'PSYCHOCULTURA')}</span><em>${escapeHtml(copy.noCover)}</em></span>`}
          <figcaption><span>PSYCHOCULTURA / FIELD PLATE</span><span>${escapeHtml(article.category?.name || '')}</span></figcaption>
        </figure>
      </header>

      <div class="entry-layout">
        <aside class="entry-rail">
          <div class="entry-rail-sticky">
            ${tocPanel}
            <div class="rail-meta">
              <div class="rail-meta-row"><span>${escapeHtml(copy.firstPublished)}</span><span>${escapeHtml(dateCreated)}</span></div>
              <div class="rail-meta-row"><span>${escapeHtml(copy.lastEdited)}</span><span>${escapeHtml(dateUpdated)}</span></div>
              <div class="rail-meta-row"><span>${escapeHtml(copy.status)}</span><span>${statusBadge(locale, article.status)}</span></div>
            </div>
            <div class="rail-tools">
              <button class="rail-button" type="button" data-copy-link>${escapeHtml(copy.copyLink)} <span aria-hidden="true">⧉</span></button>
              <button class="rail-button" type="button" data-print-entry>${escapeHtml(copy.printEntry)} <span aria-hidden="true">↗</span></button>
              ${railEditLink}
            </div>
          </div>
        </aside>
        <div class="entry-main">
          ${mobileToc}
          ${statusBanner}
          ${translationNotice}
          <div class="prose" data-prose>${article.html || `<p>${escapeHtml(copy.previewEmpty)}</p>`}</div>
          ${figuresMarkup(article.images || [], locale)}
          ${referencesMarkup(article.references, locale)}
          ${relatedGrid ? `<section class="entry-related" aria-labelledby="related-title">
            <div class="references-head"><p class="eyebrow" id="related-title">${escapeHtml(copy.relatedEntries)}</p><span class="mono-count">CONTINUE READING</span></div>
            ${relatedGrid}
          </section>` : ''}
        </div>
      </div>
    </article>
  `;

  let cleanup = null;

  return {
    html,
    title: `${article.title} — PSYCHOCULTURA`,
    description: article.subtitle,
    setup(root) {
      const entry = root.querySelector('.entry');
      const progress = root.querySelector('[data-read-progress]');
      const tocLinks = [...root.querySelectorAll('[data-toc-link]')];
      const headings = tocLinks
        .map((link) => document.getElementById(link.dataset.headingId))
        .filter(Boolean);

      const updateProgress = () => {
        if (!entry || !progress) return;
        const rect = entry.getBoundingClientRect();
        const start = window.scrollY + rect.top;
        const total = Math.max(entry.offsetHeight - window.innerHeight * 0.35, 1);
        const value = Math.min(1, Math.max(0, (window.scrollY - start) / total));
        progress.style.transform = `scaleX(${value})`;
      };
      updateProgress();
      window.addEventListener('scroll', updateProgress, { passive: true });
      let observer = null;
      if ('IntersectionObserver' in window && headings.length) {
        observer = new IntersectionObserver((entries) => {
          for (const item of entries) {
            if (!item.isIntersecting) continue;
            for (const link of tocLinks) link.classList.toggle('is-active', link.dataset.headingId === item.target.id);
          }
        }, { rootMargin: '-12% 0px -72% 0px', threshold: 0 });
        headings.forEach((heading) => observer.observe(heading));
      }

      for (const button of root.querySelectorAll('[data-figure-index]')) {
        button.addEventListener('click', () => {
          const image = (article.images || [])[Number(button.dataset.figureIndex)];
          if (!image) return;
          const caption = image.caption || copy.figureNoCaption;
          openDialog({
            title: escapeHtml(caption),
            className: 'figure-dialog',
            content: `<figure class="figure-lightbox">
              <img src="${escapeHtml(safeUrl(image.url))}" alt="${escapeHtml(image.caption || '')}">
              <figcaption>
                <p class="figure-lightbox-caption">${escapeHtml(caption)}</p>
                ${image.annotation ? `<p class="figure-lightbox-annotation">${escapeHtml(image.annotation)}</p>` : ''}
                ${image.credit ? `<p class="figure-lightbox-credit">${escapeHtml(copy.figureCreditLabel)} · ${escapeHtml(image.credit)}</p>` : ''}
              </figcaption>
            </figure>`,
            actions: [{ label: copy.close, className: 'btn-quiet' }],
          });
        });
      }

      root.querySelector('[data-copy-link]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          showToast(copy.copied);
        } catch {
          showToast(copy.copyFailed, 'warning');
        }
      });
      root.querySelector('[data-print-entry]')?.addEventListener('click', () => window.print());

      cleanup = () => {
        window.removeEventListener('scroll', updateProgress);
        observer?.disconnect();
      };
    },
    cleanup() { cleanup?.(); },
  };
}
