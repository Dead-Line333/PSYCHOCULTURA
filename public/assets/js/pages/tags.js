import { api } from '../api.js';
import { t } from '../i18n.js';
import { pageHead, escapeHtml, tagCloud, emptyState } from '../ui.js';
import { can } from '../auth.js';

export async function renderTags(ctx) {
  const { locale } = ctx;
  const copy = t(locale);
  const data = await api.tags(locale);
  const tags = data.items || [];
  return {
    html: `${pageHead({
      kicker: 'VOCABULARY / 標籤',
      title: copy.tagsTitle,
      lede: copy.tagsKicker,
      extra: `<div class="page-head-meta"><span>${escapeHtml(copy.allTags)} · ${tags.length}</span>${can('taxonomy.manage') ? `<a href="${ctx.paths.desk}?tab=entries">${escapeHtml(copy.manageArchive)} <span aria-hidden="true">→</span></a>` : ''}</div>`,
    })}
    <section class="tags-panel" data-reveal>
      <p class="eyebrow">${escapeHtml(copy.allTags)} / ${tags.length}</p>
      ${tags.length ? tagCloud(tags, locale) : emptyState({ title: copy.noResults, text: copy.noResultsHint })}
    </section>
    <div class="index-footnote">
      <p>${escapeHtml(copy.searchHint)}</p>
      <span>PSYCHOCULTURA / TAGS</span>
    </div>`,
    title: `${copy.tagsTitle} — PSYCHOCULTURA`,
  };
}
