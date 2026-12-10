import { api, ApiError } from '../api.js';
import { t, articlePath, editorPath, deskPath, categoryPath } from '../i18n.js';
import { escapeHtml, pageHead, breadcrumbs, emptyState, statusBadge, statusLabel } from '../ui.js';
import { confirmDialog, openDialog, closeAllDialogs } from '../dialog.js';
import { showToast } from '../toast.js';

const TAB_KEYS = ['entries', 'categories', 'timeline', 'copy', 'data'];

function tabNav(locale, activeTab, stats = {}) {
  const copy = t(locale);
  const counts = {
    entries: (stats.published || 0) + (stats.drafts || 0) + (stats.archived || 0),
    categories: stats.categories || 0,
    timeline: stats.events || 0,
    copy: null,
    data: null,
  };
  return `<nav class="desk-tabs" aria-label="${escapeHtml(copy.editorialDesk)}">
    ${TAB_KEYS.map((key) => `<a href="${deskPath(locale, key)}" ${key === activeTab ? 'aria-current="page"' : ''}>
      <span>${escapeHtml(copy.deskNav[key])}</span>${counts[key] !== null ? `<em>${counts[key]}</em>` : ''}
    </a>`).join('')}
  </nav>`;
}

function entriesMarkup(articles, locale, query) {
  const copy = t(locale);
  const q = query.get('q') || '';
  const status = query.get('status') || 'all';
  const rows = articles.map((article) => {
    const title = article.title || copy.untitled;
    const updated = new Date(article.updatedAt);
    const dateText = Number.isNaN(updated.getTime()) ? '—' : new Intl.DateTimeFormat(locale === 'zh' ? 'zh-Hant-TW' : 'en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(updated);
    return `<tr>
      <td class="desk-title-cell">
        <span class="desk-row-index">${String(article.id).padStart(3, '0')}</span>
        <div><a href="${articlePath(locale, article.slug)}">${escapeHtml(title)}</a><span class="desk-row-slug">/${escapeHtml(article.slug)}</span></div>
      </td>
      <td><span class="desk-category-dot" style="--accent:${escapeHtml(article.category?.accent || '#ff2e88')}"></span>${escapeHtml(article.category?.name || '')}</td>
      <td>${statusBadge(locale, article.status)}</td>
      <td class="desk-date">${escapeHtml(dateText)}</td>
      <td class="desk-actions-cell">
        <a href="${editorPath(locale, article.id)}">${escapeHtml(copy.edit)}</a>
        <a href="${articlePath(locale, article.slug)}">${escapeHtml(copy.view)}</a>
        ${article.status === 'archived'
          ? `<button type="button" data-set-status="${article.id}" data-next-status="published" data-entry-title="${escapeHtml(title)}">${escapeHtml(copy.restoreAction)}</button>`
          : `<button type="button" data-set-status="${article.id}" data-next-status="archived" data-entry-title="${escapeHtml(title)}">${escapeHtml(copy.archiveAction)}</button>`}
        <button class="danger-link" type="button" data-delete-entry="${article.id}" data-entry-title="${escapeHtml(title)}">${escapeHtml(copy.deleteAction)}</button>
      </td>
    </tr>`;
  }).join('');
  return `<section class="desk-panel">
    <div class="desk-panel-head">
      <div><p class="eyebrow">${escapeHtml(copy.entriesTabHint)}</p><h2>${escapeHtml(copy.deskNav.entries)}</h2></div>
      <a class="btn btn-primary btn-small" href="${editorPath(locale)}">+ ${escapeHtml(copy.newEntry)}</a>
    </div>
    <form class="desk-filter" data-desk-filter>
      <div class="desk-filter-search">
        <span class="search-field-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m13.3 13.3 4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></span>
        <input name="q" type="search" value="${escapeHtml(q)}" placeholder="${escapeHtml(copy.searchDesk)}">
      </div>
      <label class="field field--inline"><span class="field-label">${escapeHtml(copy.filterStatus)}</span>
        <select name="status">
          <option value="all" ${status === 'all' ? 'selected' : ''}>${escapeHtml(copy.allStatuses)}</option>
          ${['published', 'draft', 'archived'].map((value) => `<option value="${value}" ${status === value ? 'selected' : ''}>${escapeHtml(statusLabel(locale, value))}</option>`).join('')}
        </select>
      </label>
      <button class="btn btn-quiet btn-small" type="submit">${escapeHtml(copy.filters)}</button>
    </form>
    ${articles.length ? `<div class="desk-table-wrap"><table class="desk-table">
      <thead><tr><th>${escapeHtml(copy.articleTitle)}</th><th>${escapeHtml(copy.category)}</th><th>${escapeHtml(copy.status)}</th><th>${escapeHtml(copy.updated)}</th><th>${escapeHtml(copy.articleTools)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : emptyState({ title: copy.noArticles, action: `<a class="btn btn-primary" href="${editorPath(locale)}">${escapeHtml(copy.newEntry)}</a>` })}
  </section>`;
}

function categoriesMarkup(categories, locale) {
  const copy = t(locale);
  return `<section class="desk-panel">
    <div class="desk-panel-head">
      <div><p class="eyebrow">${escapeHtml(copy.categoriesTabHint)}</p><h2>${escapeHtml(copy.categories)}</h2></div>
      <button class="btn btn-primary btn-small" type="button" data-add-category>+ ${escapeHtml(copy.addCategory)}</button>
    </div>
    <div class="desk-category-list">
      ${categories.map((category, index) => `<article class="desk-category-row" style="--accent:${escapeHtml(category.accent)}">
        <span class="desk-category-index">${String(index + 1).padStart(2, '0')}</span>
        <div class="desk-category-name"><h3>${escapeHtml(category.name)}</h3><p>${escapeHtml(locale === 'zh' ? category.nameEn : category.nameZh)}</p></div>
        <p class="desk-category-desc">${escapeHtml(category.description || '')}</p>
        <span class="desk-category-count">${escapeHtml(copy.categoryCount(category.publishedCount || 0))}</span>
        <div class="desk-category-actions">
          <button type="button" data-edit-category="${category.id}">${escapeHtml(copy.edit)}</button>
          <button type="button" class="danger-link" data-delete-category="${category.id}" data-category-name="${escapeHtml(category.name)}">${escapeHtml(copy.deleteAction)}</button>
        </div>
      </article>`).join('')}
    </div>
  </section>`;
}

function eventsMarkup(events, articles, locale) {
  const copy = t(locale);
  const rows = events.map((event) => `<tr>
    <td class="desk-year-cell">${escapeHtml(event.label || event.year || '—')}</td>
    <td class="desk-title-cell"><div><strong>${escapeHtml(locale === 'zh' ? event.titleZh : event.titleEn)}</strong><span class="desk-row-slug">${escapeHtml(locale === 'zh' ? event.titleEn : event.titleZh)}</span></div></td>
    <td>${event.articleId ? `<span class="desk-linked">${escapeHtml(articles.find((article) => article.id === event.articleId)?.title || `#${event.articleId}`)}</span>` : `<span class="desk-muted">${escapeHtml(copy.noLinkedArticle)}</span>`}</td>
    <td>${event.featured ? `<span class="status-pill status-pill--featured">${escapeHtml(copy.featuredLabel)}</span>` : `<span class="desk-muted">—</span>`}</td>
    <td class="desk-actions-cell">
      <button type="button" data-edit-event="${event.id}">${escapeHtml(copy.edit)}</button>
      <button type="button" class="danger-link" data-delete-event="${event.id}" data-event-title="${escapeHtml(locale === 'zh' ? event.titleZh : event.titleEn)}">${escapeHtml(copy.deleteAction)}</button>
    </td>
  </tr>`).join('');
  return `<section class="desk-panel">
    <div class="desk-panel-head">
      <div><p class="eyebrow">${escapeHtml(copy.timelineTabHint)}</p><h2>${escapeHtml(copy.deskNav.timeline)}</h2></div>
      <button class="btn btn-primary btn-small" type="button" data-add-event>+ ${escapeHtml(copy.addEvent)}</button>
    </div>
    ${events.length ? `<div class="desk-table-wrap"><table class="desk-table">
      <thead><tr><th>${escapeHtml(copy.eventYear)}</th><th>${escapeHtml(copy.articleTitle)}</th><th>${escapeHtml(copy.eventArticle)}</th><th>${escapeHtml(copy.featuredLabel)}</th><th>${escapeHtml(copy.articleTools)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : emptyState({ title: copy.timelineEmpty, action: `<button class="btn btn-primary" type="button" data-add-event>${escapeHtml(copy.addEvent)}</button>` })}
  </section>`;
}

function settingsFields(settings, locale) {
  const copy = t(locale);
  const groups = [
    {
      title: copy.settingsGroupHero,
      keys: ['hero_eyebrow', 'hero_title', 'hero_lede'],
    },
    {
      title: copy.settingsGroupFooter,
      keys: ['footer_note', 'mission'],
    },
  ];
  return `<form class="copy-form" data-copy-form>
    ${groups.map((group) => `<section class="copy-group">
      <div class="copy-group-head"><p class="eyebrow">${escapeHtml(group.title)}</p></div>
      ${group.keys.map((key) => {
        const long = key.includes('title') || key.includes('lede') || key.includes('note') || key.includes('mission');
        const labelMap = {
          hero_eyebrow: copy.heroEyebrow,
          hero_title: copy.heroTitle,
          hero_lede: copy.heroLede,
          footer_note: copy.footerNoteLabel,
          mission: copy.missionLabel,
        };
        return `<div class="copy-row">
          <p class="copy-key">${escapeHtml(labelMap[key] || key)}</p>
          <div class="copy-langs">
            ${['zh', 'en'].map((lang) => `<label class="field">
              <span class="field-label">${lang === 'zh' ? '中文' : 'English'}</span>
              ${long
                ? `<textarea name="${key}_${lang}" rows="${key === 'hero_title' ? 3 : 4}">${escapeHtml(settings[`${key}_${lang}`] || '')}</textarea>`
                : `<input name="${key}_${lang}" type="text" value="${escapeHtml(settings[`${key}_${lang}`] || '')}">`}
            </label>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </section>`).join('')}
    <div class="copy-actions"><button class="btn btn-primary" type="submit">${escapeHtml(copy.saveCopy)}</button><span class="field-hint">${escapeHtml(copy.siteCopyHint)}</span></div>
  </form>`;
}

function categoryDialog(category, locale, ctx) {
  const copy = t(locale);
  const isEdit = Boolean(category?.id);
  const value = category || {};
  const content = `<div class="modal-form" data-category-form>
    <p class="dialog-copy">${escapeHtml(copy.categoriesTabHint)}</p>
    <div class="modal-grid">
      <label class="field"><span class="field-label">${escapeHtml(copy.categoryNameZh)} <span class="field-required">*</span></span><input data-cat="nameZh" type="text" value="${escapeHtml(value.nameZh || '')}"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.categoryNameEn)} <span class="field-required">*</span></span><input data-cat="nameEn" type="text" value="${escapeHtml(value.nameEn || '')}"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.categorySlug)}</span><input data-cat="slug" type="text" value="${escapeHtml(value.slug || '')}" placeholder="category-slug"></label>
      <label class="field field--narrow"><span class="field-label">${escapeHtml(copy.position)}</span><input data-cat="position" type="number" value="${escapeHtml(value.position ?? '')}" min="0"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.categoryDescriptionZh)}</span><textarea data-cat="descriptionZh" rows="3">${escapeHtml(value.descriptionZh || '')}</textarea></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.categoryDescriptionEn)}</span><textarea data-cat="descriptionEn" rows="3">${escapeHtml(value.descriptionEn || '')}</textarea></label>
      <label class="field field--color"><span class="field-label">${escapeHtml(copy.accentColor)}</span><input data-cat="accent" type="color" value="${escapeHtml(value.accent || '#ff2e88')}"></label>
    </div>
    <div class="dialog-form-status" data-dialog-status role="alert"></div>
  </div>`;
  openDialog({
    title: isEdit ? copy.editCategory : copy.addCategory,
    content,
    actions: [
      { label: copy.cancel, className: 'btn-quiet' },
      {
        label: copy.saveCategory,
        className: 'btn-primary',
        async onClick({ dialog }) {
          const field = (name) => dialog.querySelector(`[data-cat="${name}"]`)?.value.trim() || '';
          const status = dialog.querySelector('[data-dialog-status]');
          const payload = {
            nameZh: field('nameZh'), nameEn: field('nameEn'), slug: field('slug'),
            descriptionZh: field('descriptionZh'), descriptionEn: field('descriptionEn'),
            accent: field('accent') || '#ff2e88',
            position: Number(field('position')) || 0,
          };
          if (!payload.nameZh || !payload.nameEn) {
            status.textContent = copy.formError;
            return true;
          }
          try {
            if (isEdit) await api.updateCategory(category.id, payload);
            else await api.createCategory(payload);
            showToast(isEdit ? copy.categoryUpdated : copy.categoryCreated, 'success');
            ctx.refresh();
            return false;
          } catch (error) {
            status.textContent = error.message || copy.saveFailed;
            return true;
          }
        },
      },
    ],
    onMount({ dialog }) {
      dialog.querySelector('[data-cat="nameZh"]')?.focus();
    },
  });
}

function eventDialog(event, articles, locale, ctx) {
  const copy = t(locale);
  const isEdit = Boolean(event?.id);
  const value = event || {};
  const articleOptions = `<option value="">${escapeHtml(copy.noLinkedArticle)}</option>${articles.map((article) => `<option value="${article.id}" ${Number(value.articleId) === article.id ? 'selected' : ''}>${escapeHtml(article.title)}</option>`).join('')}`;
  const content = `<div class="modal-form" data-event-form>
    <p class="dialog-copy">${escapeHtml(copy.timelineTabHint)}</p>
    <div class="modal-grid">
      <label class="field field--narrow"><span class="field-label">${escapeHtml(copy.eventYear)}</span><input data-event="year" type="number" value="${escapeHtml(value.year ?? '')}" placeholder="1966"></label>
      <label class="field field--narrow"><span class="field-label">Label / 年份顯示</span><input data-event="labelZh" type="text" value="${escapeHtml(value.labelZh || '')}" placeholder="1966"></label>
      <label class="field field--narrow"><span class="field-label">Label / EN</span><input data-event="labelEn" type="text" value="${escapeHtml(value.labelEn || '')}" placeholder="1966"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.eventTitleZh)} <span class="field-required">*</span></span><input data-event="titleZh" type="text" value="${escapeHtml(value.titleZh || '')}"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.eventTitleEn)} <span class="field-required">*</span></span><input data-event="titleEn" type="text" value="${escapeHtml(value.titleEn || '')}"></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.eventDescriptionZh)}</span><textarea data-event="descriptionZh" rows="3">${escapeHtml(value.descriptionZh || '')}</textarea></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.eventDescriptionEn)}</span><textarea data-event="descriptionEn" rows="3">${escapeHtml(value.descriptionEn || '')}</textarea></label>
      <label class="field"><span class="field-label">${escapeHtml(copy.eventArticle)}</span><select data-event="articleId">${articleOptions}</select></label>
      <label class="check-field"><input data-event="featured" type="checkbox" ${value.featured ? 'checked' : ''}><span>${escapeHtml(copy.eventFeatured)}</span></label>
    </div>
    <div class="dialog-form-status" data-dialog-status role="alert"></div>
  </div>`;
  openDialog({
    title: isEdit ? copy.editEvent : copy.addEvent,
    content,
    actions: [
      { label: copy.cancel, className: 'btn-quiet' },
      {
        label: copy.saveEvent,
        className: 'btn-primary',
        async onClick({ dialog }) {
          const field = (name) => dialog.querySelector(`[data-event="${name}"]`)?.value ?? '';
          const status = dialog.querySelector('[data-dialog-status]');
          const payload = {
            year: field('year') === '' ? null : Number(field('year')),
            labelZh: field('labelZh'), labelEn: field('labelEn'),
            titleZh: field('titleZh').trim(), titleEn: field('titleEn').trim(),
            descriptionZh: field('descriptionZh'), descriptionEn: field('descriptionEn'),
            articleId: field('articleId') ? Number(field('articleId')) : null,
            featured: Boolean(dialog.querySelector('[data-event="featured"]')?.checked),
          };
          if (!payload.titleZh || !payload.titleEn) { status.textContent = copy.formError; return true; }
          try {
            if (isEdit) await api.updateEvent(event.id, payload);
            else await api.createEvent(payload);
            showToast(isEdit ? copy.eventUpdated : copy.eventCreated, 'success');
            ctx.refresh();
            return false;
          } catch (error) {
            status.textContent = error.message || copy.saveFailed;
            return true;
          }
        },
      },
    ],
    onMount({ dialog }) { dialog.querySelector('[data-event="titleZh"]')?.focus(); },
  });
}


function transferMarkup(locale) {
  const copy = t(locale);
  return `<section class="desk-panel transfer-panel">
    <div class="desk-panel-head">
      <div><p class="eyebrow">${escapeHtml(copy.transferKicker)}</p><h2>${escapeHtml(copy.transferTitle)}</h2><p class="desk-subcopy">${escapeHtml(copy.dataTabHint)}</p></div>
      <span class="transfer-mark" aria-hidden="true">⇄</span>
    </div>
    <div class="transfer-grid">
      <article class="transfer-card">
        <p class="eyebrow">EXPORT / 01</p>
        <h3>${escapeHtml(copy.exportTitle)}</h3>
        <p>${escapeHtml(copy.exportText)}</p>
        <a class="btn btn-primary transfer-action" href="/api/transfer/export" download>${escapeHtml(copy.exportAction)} <span aria-hidden="true">↓</span></a>
        <p class="transfer-note">${escapeHtml(copy.transferNote)}</p>
      </article>
      <article class="transfer-card">
        <p class="eyebrow">IMPORT / 02</p>
        <h3>${escapeHtml(copy.importTitle)}</h3>
        <p>${escapeHtml(copy.importText)}</p>
        <form class="transfer-form" data-transfer-form>
          <div class="transfer-file-row">
            <input id="transfer-file" data-transfer-file type="file" accept=".json,application/json" hidden>
            <label class="btn btn-quiet btn-small" for="transfer-file">${escapeHtml(copy.chooseFile)} <span aria-hidden="true">↥</span></label>
            <span class="transfer-file-name" data-transfer-file-name>${escapeHtml(copy.noFileYet || 'JSON / .json')}</span>
          </div>
          <label class="field"><span class="sr-only">${escapeHtml(copy.importText)}</span><textarea data-transfer-payload rows="6" placeholder="${escapeHtml(copy.pasteJson)}" spellcheck="false"></textarea></label>
          <div class="transfer-modes">
            <label class="check-field"><input type="radio" name="transferMode" value="merge" checked><span>${escapeHtml(copy.importModeMerge)}</span></label>
            <label class="check-field"><input type="radio" name="transferMode" value="replace"><span>${escapeHtml(copy.importModeReplace)}</span></label>
          </div>
          <p class="form-status" data-transfer-status role="alert"></p>
          <button class="btn btn-primary" type="submit" data-transfer-submit>${escapeHtml(copy.importAction)} <span aria-hidden="true">↥</span></button>
        </form>
      </article>
    </div>
    <p class="transfer-pocket-note"><span class="live-dot"></span>${escapeHtml(copy.transferPocketNote)}</p>
  </section>`;
}

export async function renderDesk(ctx) {
  const { locale, query } = ctx;
  const copy = t(locale);
  const activeTab = TAB_KEYS.includes(query.get('tab')) ? query.get('tab') : 'entries';
  const stats = await api.stats(locale);
  let panel = '';
  let setup = () => {};

  if (activeTab === 'entries') {
    const q = query.get('q') || '';
    const status = ['all', 'published', 'draft', 'archived'].includes(query.get('status')) ? query.get('status') : 'all';
    const data = await api.adminArticles({ locale, q, status });
    panel = entriesMarkup(data.items || [], locale, query);
    setup = (root) => {
      root.querySelector('[data-desk-filter]')?.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const params = new URLSearchParams({ tab: 'entries' });
        for (const key of ['q', 'status']) {
          const value = String(formData.get(key) || '').trim();
          if (value && value !== 'all') params.set(key, value);
        }
        ctx.navigate(`${deskPath(locale)}?${params.toString()}`);
      });
      root.addEventListener('click', async (event) => {
        const statusButton = event.target.closest('[data-set-status]');
        if (statusButton) {
          const id = Number(statusButton.dataset.setStatus);
          const nextStatus = statusButton.dataset.nextStatus;
          if (nextStatus === 'archived') {
            const confirmed = await confirmDialog({ title: copy.confirmArchiveTitle, text: copy.confirmArchiveText, confirmLabel: copy.archiveAction, cancelLabel: copy.cancel });
            if (!confirmed) return;
          }
          try {
            await api.setArticleStatus(id, nextStatus);
            showToast(nextStatus === 'archived' ? copy.entryArchived : copy.entryRestored, 'success');
            ctx.refresh();
          } catch (error) { showToast(error.message || copy.saveFailed, 'warning'); }
          return;
        }
        const deleteButton = event.target.closest('[data-delete-entry]');
        if (deleteButton) {
          const id = Number(deleteButton.dataset.deleteEntry);
          const title = deleteButton.dataset.entryTitle || copy.thisEntry;
          const confirmed = await confirmDialog({
            title: copy.confirmDeleteTitle,
            text: `${title}\n\n${copy.confirmDeleteText}`,
            confirmLabel: copy.deleteAction,
            cancelLabel: copy.cancel,
            danger: true,
          });
          if (!confirmed) return;
          try {
            await api.deleteArticle(id);
            showToast(copy.entryDeleted, 'success');
            closeAllDialogs();
            ctx.refresh();
          } catch (error) { showToast(error.message || copy.saveFailed, 'warning'); }
        }
      });
    };
  } else if (activeTab === 'categories') {
    const data = await api.categories(locale);
    const categories = data.items || [];
    panel = categoriesMarkup(categories, locale);
    setup = (root) => {
      root.querySelector('[data-add-category]')?.addEventListener('click', () => categoryDialog(null, locale, ctx));
      root.addEventListener('click', async (event) => {
        const edit = event.target.closest('[data-edit-category]');
        if (edit) {
          const category = categories.find((item) => item.id === Number(edit.dataset.editCategory));
          if (category) categoryDialog(category, locale, ctx);
          return;
        }
        const remove = event.target.closest('[data-delete-category]');
        if (remove) {
          const confirmed = await confirmDialog({
            title: copy.confirmDeleteTitle,
            text: copy.confirmDeleteCategory,
            confirmLabel: copy.deleteAction,
            cancelLabel: copy.cancel,
            danger: true,
          });
          if (!confirmed) return;
          try {
            await api.deleteCategory(Number(remove.dataset.deleteCategory));
            showToast(copy.categoryDeleted, 'success');
            closeAllDialogs();
            ctx.refresh();
          } catch (error) { showToast(error.message || copy.saveFailed, 'warning'); }
        }
      });
    };
  } else if (activeTab === 'timeline') {
    const [eventsData, articlesData] = await Promise.all([api.adminEvents(), api.adminArticles({ locale })]);
    const events = eventsData.items || [];
    const articles = articlesData.items || [];
    panel = eventsMarkup(events, articles, locale);
    setup = (root) => {
      root.querySelector('[data-add-event]')?.addEventListener('click', () => eventDialog(null, articles, locale, ctx));
      root.addEventListener('click', async (event) => {
        const edit = event.target.closest('[data-edit-event]');
        if (edit) {
          const item = events.find((eventItem) => eventItem.id === Number(edit.dataset.editEvent));
          if (item) eventDialog(item, articles, locale, ctx);
          return;
        }
        const remove = event.target.closest('[data-delete-event]');
        if (remove) {
          const confirmed = await confirmDialog({ title: copy.confirmDeleteTitle, text: copy.confirmDeleteText, confirmLabel: copy.deleteAction, cancelLabel: copy.cancel, danger: true });
          if (!confirmed) return;
          try {
            await api.deleteEvent(Number(remove.dataset.deleteEvent));
            showToast(copy.eventDeleted, 'success');
            closeAllDialogs();
            ctx.refresh();
          } catch (error) { showToast(error.message || copy.saveFailed, 'warning'); }
        }
      });
    };
  } else if (activeTab === 'copy') {
    const data = await api.settings();
    panel = settingsFields(data.settings || {}, locale);
    setup = (root) => {
      root.querySelector('[data-copy-form]')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const settings = Object.fromEntries(formData.entries());
        try {
          const result = await api.saveSettings(settings);
          showToast(copy.copySaved, 'success');
          window.dispatchEvent(new CustomEvent('psychocultura:settings', { detail: result.settings }));
        } catch (error) {
          showToast(error.message || copy.saveFailed, 'warning');
        }
      });
    };
  } else if (activeTab === 'data') {
    panel = transferMarkup(locale);
    setup = (root) => {
      const form = root.querySelector('[data-transfer-form]');
      const fileInput = root.querySelector('[data-transfer-file]');
      const textarea = root.querySelector('[data-transfer-payload]');
      const fileLabel = root.querySelector('[data-transfer-file-name]');
      const status = root.querySelector('[data-transfer-status]');
      const submit = root.querySelector('[data-transfer-submit]');
      fileInput?.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (textarea) textarea.value = text;
          if (fileLabel) fileLabel.textContent = file.name;
          if (status) { status.textContent = ''; status.classList.remove('is-error'); }
        } catch {
          if (status) { status.textContent = copy.importFileError; status.classList.add('is-error'); }
        }
      });
      form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        let archive;
        try {
          archive = JSON.parse(textarea?.value || '');
        } catch {
          if (status) { status.textContent = copy.importFileError; status.classList.add('is-error'); }
          return;
        }
        const mode = new FormData(form).get('transferMode') === 'replace' ? 'replace' : 'merge';
        if (mode === 'replace') {
          const confirmed = await confirmDialog({
            title: copy.importConfirmTitle,
            text: copy.importConfirmText,
            confirmLabel: copy.importModeReplace,
            cancelLabel: copy.cancel,
            danger: true,
          });
          if (!confirmed) return;
        }
        if (submit) submit.disabled = true;
        if (status) { status.textContent = copy.importing; status.classList.remove('is-error'); }
        try {
          const summary = await api.importArchive(archive, mode);
          const settingsData = await api.settings();
          window.dispatchEvent(new CustomEvent('psychocultura:settings', { detail: settingsData.settings || {} }));
          showToast(copy.importSuccess, 'success');
          if (status) status.textContent = `${copy.importSuccess} · ${summary.articles} → ${summary.categories} → ${summary.events}${summary.backupFile ? ` · ${copy.backupCreated}: ${summary.backupFile}` : ''}`;
          closeAllDialogs();
          ctx.refresh();
        } catch (error) {
          if (status) { status.textContent = error.message || copy.saveFailed; status.classList.add('is-error'); }
          if (submit) submit.disabled = false;
        }
      });
    };
  }

  const html = `${breadcrumbs([{ label: copy.nav.home, href: ctx.paths.home }, { label: copy.editorialDesk }])}
    ${pageHead({
      kicker: 'DESK / 管理',
      title: copy.editorialDesk,
      lede: copy.deskKicker,
      extra: `<div class="page-head-meta"><span>${escapeHtml(copy.entriesCount((stats.published || 0) + (stats.drafts || 0) + (stats.archived || 0)))}</span><a href="${ctx.paths.archive}">${escapeHtml(copy.viewPublic)} <span aria-hidden="true">→</span></a></div>`,
    })}
    ${tabNav(locale, activeTab, stats)}
    <div class="desk-body" data-reveal>${panel}</div>
    <div class="index-footnote"><p>${escapeHtml(copy.deskIntro)}</p><span>PSYCHOCULTURA / DESK</span></div>`;

  return {
    html,
    title: `${copy.editorialDesk} — PSYCHOCULTURA`,
    setup(root) {
      setup(root);
    },
  };
}
