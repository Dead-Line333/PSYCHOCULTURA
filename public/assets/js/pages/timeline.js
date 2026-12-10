import { api } from '../api.js';
import { t, articlePath } from '../i18n.js';
import { pageHead, escapeHtml, emptyState, breadcrumbs } from '../ui.js';
import { can } from '../auth.js';

export async function renderTimeline(ctx) {
  const { locale } = ctx;
  const copy = t(locale);
  const data = await api.events(locale, { limit: 100 });
  const events = data.items || [];
  const list = events.map((event, index) => `
    <li class="timeline-record" data-reveal>
      <div class="timeline-record-year">
        <span>${escapeHtml(event.label || event.year || '—')}</span>
        <em>${String(index + 1).padStart(2, '0')}</em>
      </div>
      <span class="timeline-record-marker" aria-hidden="true"></span>
      <div class="timeline-record-body">
        <p class="eyebrow">${escapeHtml(copy.eventCount)} / ${String(index + 1).padStart(2, '0')}${event.featured ? ` · ${escapeHtml(copy.featuredLabel)}` : ''}</p>
        <h2>${escapeHtml(event.title)}</h2>
        <p>${escapeHtml(event.description)}</p>
        ${event.article ? `<a class="text-link" href="${articlePath(locale, event.article.slug)}">${escapeHtml(copy.openFile)}: ${escapeHtml(event.article.title)} <span aria-hidden="true">→</span></a>` : ''}
      </div>
    </li>
  `).join('');
  return {
    html: `${breadcrumbs([{ label: copy.nav.home, href: ctx.paths.home }, { label: copy.timelineTitle }])}
    ${pageHead({
      kicker: 'CHRONOLOGY / 年表',
      title: copy.timelineTitle,
      lede: copy.timelineKicker,
      extra: `<div class="page-head-meta"><span>${escapeHtml(copy.eventsRecorded)} · ${events.length}</span>${can('timeline.manage') ? `<a href="${ctx.paths.desk}?tab=timeline">${escapeHtml(copy.manageArchive)} <span aria-hidden="true">→</span></a>` : ''}</div>`,
    })}
    <section class="timeline-page" data-reveal>
      <div class="timeline-axis" aria-hidden="true"></div>
      ${list ? `<ol class="timeline-records">${list}</ol>` : emptyState({ title: copy.timelineEmpty, action: can('timeline.manage') ? `<a class="btn btn-primary" href="${ctx.paths.desk}?tab=timeline">${escapeHtml(copy.addEvent)}</a>` : '' })}
    </section>
    <div class="index-footnote">
      <p>${escapeHtml(copy.timelineKicker)}</p>
      <span>PSYCHOCULTURA / CHRONOLOGY</span>
    </div>`,
    title: `${copy.timelineTitle} — PSYCHOCULTURA`,
  };
}
