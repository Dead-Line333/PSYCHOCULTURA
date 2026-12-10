import { api } from '../api.js';
import { t, articlePath, archivePath, searchPath, routePath } from '../i18n.js';
import { articleCard, pageHead, emptyState, escapeHtml, categoryTag, tagLinks } from '../ui.js';

function filterOption(value, label, selected) {
  return `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
}

function activeFilterHref(locale, mode, { q, category, tag, sort }, omit) {
  const params = {};
  if (q && omit !== 'q') params.q = q;
  if (category && omit !== 'category') params.category = category;
  if (tag && omit !== 'tag') params.tag = tag;
  if (sort && omit !== 'sort') params.sort = sort;
  const base = mode === 'search' ? searchPath : archivePath;
  return base(locale, params);
}

async function renderListingPage(ctx, mode) {
  const { locale, query } = ctx;
  const copy = t(locale);
  const q = (query.get('q') || '').trim();
  const categorySlug = (query.get('category') || '').trim();
  const tag = (query.get('tag') || '').trim();
  const sort = ['recent', 'newest', 'title'].includes(query.get('sort')) ? query.get('sort') : 'recent';
  const isSearch = mode === 'search';
  const [data, categoryData] = await Promise.all([
    api.articles({ locale, status: 'published', q, category: categorySlug, tag, sort, limit: 24 }),
    api.categories(locale),
  ]);
  const categories = categoryData.items || [];
  const selectedCategory = categories.find((category) => category.slug === categorySlug) || null;
  const activeFilters = [];
  if (q) activeFilters.push({ key: 'q', label: `“${q}”`, removeHref: activeFilterHref(locale, mode, { q, category: categorySlug, tag, sort }, 'q') });
  if (selectedCategory) activeFilters.push({ key: 'category', label: selectedCategory.name, removeHref: activeFilterHref(locale, mode, { q, category: categorySlug, tag, sort }, 'category') });
  if (tag) activeFilters.push({ key: 'tag', label: `#${tag}`, removeHref: activeFilterHref(locale, mode, { q, category: categorySlug, tag, sort }, 'tag') });

  const baseAction = isSearch ? searchPath(locale) : archivePath(locale);
  const categoryOptions = [
    filterOption('', copy.allCategories, !categorySlug),
    ...categories.map((category) => filterOption(category.slug, `${category.name} (${category.publishedCount})`, category.slug === categorySlug)),
  ].join('');
  const sortOptions = [
    filterOption('recent', copy.sortRecent, sort === 'recent'),
    filterOption('newest', copy.sortNewest, sort === 'newest'),
    filterOption('title', copy.sortTitle, sort === 'title'),
  ].join('');
  const hasFilters = Boolean(q || categorySlug || tag);
  const resultsTitle = q
    ? copy.resultsFor(q)
    : tag
      ? copy.searchByTag(tag)
      : selectedCategory
        ? copy.searchByCategory(selectedCategory.name)
        : copy.allEntries;
  const title = isSearch ? copy.searchTitle : copy.archiveTitle;
  const kicker = isSearch ? copy.searchKicker : copy.archiveKicker;
  const lede = isSearch ? copy.searchHint : copy.archiveKicker;
  const resultCards = data.items.length
    ? data.items.map((article, index) => articleCard(article, { locale, variant: 'default', index })).join('')
    : emptyState({
      title: copy.noResults,
      text: hasFilters ? copy.noResultsHint : copy.emptyArchive,
      action: `<a class="btn btn-primary" href="${isSearch ? searchPath(locale) : archivePath(locale)}">${escapeHtml(copy.clearFilters)}</a>`,
    });

  const prelude = (!isSearch && !hasFilters) ? `
    <section class="archive-intake">
      <p class="eyebrow">OPEN STACK / CONTINUOUS REVISION</p>
      <p>${escapeHtml(copy.openSourceNote)}</p>
      <div class="archive-intake-links">
        <a href="${routePath(locale, ['categories'])}">${escapeHtml(copy.categoriesTitle)} <span aria-hidden="true">→</span></a>
        <a href="${routePath(locale, ['timeline'])}">${escapeHtml(copy.timelineTitle)} <span aria-hidden="true">→</span></a>
        <a href="${routePath(locale, ['tags'])}">${escapeHtml(copy.tagsTitle)} <span aria-hidden="true">→</span></a>
      </div>
    </section>
  ` : '';

  const html = `
    ${pageHead({
      kicker: isSearch ? `SEARCH / ${copy.search}` : 'THE STACK / ARCHIVE',
      title,
      lede,
      extra: `<div class="page-head-meta"><span>${escapeHtml(copy.entriesCount(data.total))}</span><span>${escapeHtml(copy.liveEdition)}</span></div>`,
    })}
    ${prelude}
    <section class="filter-panel" data-reveal>
      <form class="filter-form" data-filter-form action="${baseAction}" data-mode="${mode}">
        <div class="filter-search-row">
          <span class="search-field-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m13.3 13.3 4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
          </span>
          <input name="q" type="search" value="${escapeHtml(q)}" placeholder="${escapeHtml(copy.searchPlaceholder)}" autocomplete="off" aria-label="${escapeHtml(copy.search)}">
          ${tag ? `<input type="hidden" name="tag" value="${escapeHtml(tag)}">` : ''}
          <button class="btn btn-primary btn-small" type="submit">${escapeHtml(copy.search)}</button>
        </div>
        <div class="filter-controls">
          <label class="field field--inline">
            <span class="field-label">${escapeHtml(copy.category)}</span>
            <select name="category">${categoryOptions}</select>
          </label>
          <label class="field field--inline">
            <span class="field-label">${escapeHtml(copy.sortBy)}</span>
            <select name="sort">${sortOptions}</select>
          </label>
          ${activeFilters.length ? `<div class="active-filters">${activeFilters.map((filter) => `<a class="filter-chip" href="${filter.removeHref}">${escapeHtml(filter.label)} <span aria-hidden="true">×</span></a>`).join('')}<a class="filter-clear" href="${isSearch ? searchPath(locale) : archivePath(locale)}">${escapeHtml(copy.clearFilters)}</a></div>` : ''}
        </div>
      </form>
    </section>

    <section class="archive-results" data-reveal>
      <header class="results-head">
        <div>
          <p class="eyebrow">${isSearch && !q ? copy.recent : copy.foundEntries(data.total)}</p>
          <h2>${escapeHtml(resultsTitle)}</h2>
        </div>
        ${tag ? `<p class="results-tagline">${escapeHtml(copy.filterByTag)}</p>` : ''}
      </header>
      <div class="card-grid" data-results-grid>${resultCards}</div>
      ${data.total > data.items.length ? `<div class="load-more-wrap"><button class="btn btn-quiet" type="button" data-load-more>${escapeHtml(copy.loadMore)} <span aria-hidden="true">↓</span></button></div>` : ''}
    </section>
  `;

  return {
    html,
    title: isSearch ? `${copy.searchTitle} — PSYCHOCULTURA` : `${copy.archiveTitle} — PSYCHOCULTURA`,
    setup(root) {
      const form = root.querySelector('[data-filter-form]');
      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(form);
        const params = {};
        for (const key of ['q', 'category', 'tag', 'sort']) {
          const value = String(formData.get(key) || '').trim();
          if (value) params[key] = value;
        }
        ctx.navigate((mode === 'search' ? searchPath : archivePath)(locale, params));
      });
      form?.querySelectorAll('select').forEach((select) => {
        select.addEventListener('change', () => form.requestSubmit());
      });

      let items = [...data.items];
      let offset = items.length;
      let loading = false;
      const loadMore = root.querySelector('[data-load-more]');
      const grid = root.querySelector('[data-results-grid]');
      loadMore?.addEventListener('click', async () => {
        if (loading) return;
        loading = true;
        const original = loadMore.innerHTML;
        loadMore.textContent = copy.loading;
        loadMore.disabled = true;
        try {
          const next = await api.articles({
            locale, status: 'published', q, category: categorySlug, tag, sort,
            limit: 24, offset,
          });
          if (next.items.length) {
            grid.insertAdjacentHTML('beforeend', next.items.map((article, index) => articleCard(article, {
              locale, variant: 'default', index: offset + index,
            })).join(''));
            items = items.concat(next.items);
            offset = items.length;
          }
          if (items.length >= next.total) loadMore.remove();
          else {
            loadMore.innerHTML = original;
            loadMore.disabled = false;
          }
        } catch (error) {
          loadMore.textContent = copy.retry;
          loadMore.disabled = false;
        } finally {
          loading = false;
        }
      });
      form?.querySelector('input[name="q"]')?.focus({ preventScroll: true });
    },
  };
}

export function renderArchive(ctx) {
  return renderListingPage(ctx, 'archive');
}

export function renderSearch(ctx) {
  return renderListingPage(ctx, 'search');
}
