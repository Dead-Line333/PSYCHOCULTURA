import { api, ApiError, fileToDataUrl } from '../api.js';
import { t, articlePath, editorPath, deskPath, categoryPath } from '../i18n.js';
import { escapeHtml, safeUrl, breadcrumbs, emptyState } from '../ui.js';
import { confirmDialog, openDialog, closeDialog } from '../dialog.js';
import { showToast } from '../toast.js';

function slugifyClient(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 88);
}

function tagsToInput(tags = []) {
  return Array.isArray(tags) ? tags.join(', ') : '';
}

function parseTags(value) {
  const seen = new Set();
  return String(value || '')
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag && !seen.has(tag.toLowerCase()) && seen.add(tag.toLowerCase()));
}

function referenceRow(reference = {}, index = 0, locale = 'zh') {
  const copy = t(locale);
  return `<div class="reference-row" data-reference-row>
    <span class="reference-row-number">${String(index + 1).padStart(2, '0')}</span>
    <div class="reference-row-fields">
      <label class="field"><span class="field-label">${escapeHtml(copy.refAuthor)}</span><input data-ref="author" type="text" value="${escapeHtml(reference.author || '')}" placeholder="Author / institution"></label>
      <label class="field field--narrow"><span class="field-label">${escapeHtml(copy.refYear)}</span><input data-ref="year" type="text" value="${escapeHtml(reference.year || '')}" placeholder="1943"></label>
      <label class="field field--wide"><span class="field-label">${escapeHtml(copy.refTitle)}</span><input data-ref="title" type="text" value="${escapeHtml(reference.title || '')}" placeholder="Title"></label>
      <label class="field field--wide"><span class="field-label">${escapeHtml(copy.refPublisher)}</span><input data-ref="publisher" type="text" value="${escapeHtml(reference.publisher || '')}" placeholder="Publisher / journal"></label>
      <label class="field field--wide"><span class="field-label">${escapeHtml(copy.refUrl)}</span><input data-ref="url" type="url" value="${escapeHtml(reference.url || '')}" placeholder="https://"></label>
    </div>
    <button class="icon-button reference-remove" type="button" data-remove-reference aria-label="${escapeHtml(copy.removeReference)}">×</button>
  </div>`;
}

function editorImageRow(image = {}, index = 0, locale = 'zh') {
  const copy = t(locale);
  const url = safeUrl(image.url || '');
  return `<div class="image-editor-row" data-image-row data-image-url="${escapeHtml(url)}">
    <div class="image-editor-frame" data-image-frame>
      ${url ? `<img src="${escapeHtml(url)}" alt="">` : `<span class="image-editor-empty">${escapeHtml(copy.figureEmpty)}</span>`}
      <span class="image-editor-number">PLATE ${String(index + 1).padStart(2, '0')}</span>
    </div>
    <div class="image-editor-main">
      <div class="image-editor-head">
        <p class="eyebrow">${escapeHtml(copy.figuresLabel)}</p>
        <div class="image-editor-actions">
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-image-file hidden>
          <button class="btn btn-quiet btn-small" type="button" data-upload-image>${escapeHtml(copy.figureUpload)}</button>
          <button class="btn btn-quiet btn-small" type="button" data-remove-image>${escapeHtml(copy.removeFigure)}</button>
        </div>
      </div>
      <p class="field-hint image-editor-status" data-image-status>${url ? escapeHtml(copy.imageUploaded) : ''}</p>
      <div class="figure-field-grid">
        <label class="field"><span class="field-label">${escapeHtml(copy.figureCaptionZh)}</span><input data-image-field="captionZh" type="text" maxlength="500" value="${escapeHtml(image.captionZh || '')}"></label>
        <label class="field"><span class="field-label">${escapeHtml(copy.figureCaptionEn)}</span><input data-image-field="captionEn" type="text" maxlength="500" value="${escapeHtml(image.captionEn || '')}"></label>
        <label class="field"><span class="field-label">${escapeHtml(copy.figureAnnotationZh)}</span><textarea data-image-field="annotationZh" rows="3" maxlength="2000">${escapeHtml(image.annotationZh || '')}</textarea></label>
        <label class="field"><span class="field-label">${escapeHtml(copy.figureAnnotationEn)}</span><textarea data-image-field="annotationEn" rows="3" maxlength="2000">${escapeHtml(image.annotationEn || '')}</textarea></label>
        <label class="field field--wide"><span class="field-label">${escapeHtml(copy.figureCredit)}</span><input data-image-field="credit" type="text" maxlength="300" value="${escapeHtml(image.credit || '')}"></label>
      </div>
    </div>
  </div>`;
}

function languagePanel({ locale, article = null, active = false }) {
  const copy = t(locale);
  const translation = article?.translations?.[locale] || { title: '', subtitle: '', content: '', tags: [] };
  return `<div class="lang-panel" data-lang-panel="${locale}" ${active ? '' : 'hidden'} lang="${locale === 'zh' ? 'zh-Hant' : 'en'}">
    <div class="field-grid">
      <label class="field">
        <span class="field-label">${escapeHtml(copy.articleTitle)} <span class="field-required">*</span></span>
        <input name="title_${locale}" data-title-input="${locale}" type="text" maxlength="240" value="${escapeHtml(translation.title)}" placeholder="${escapeHtml(copy.titlePlaceholder)}">
      </label>
      <label class="field">
        <span class="field-label">${escapeHtml(copy.subtitle)}</span>
        <input name="subtitle_${locale}" type="text" maxlength="500" value="${escapeHtml(translation.subtitle)}" placeholder="${escapeHtml(copy.subtitlePlaceholder)}">
      </label>
      <label class="field">
        <span class="field-label">${escapeHtml(copy.tagsLabel)}</span>
        <input name="tags_${locale}" type="text" value="${escapeHtml(tagsToInput(translation.tags))}" placeholder="${escapeHtml(copy.tagsPlaceholder)}">
      </label>
    </div>
    <div class="field field--content">
      <div class="content-label-row">
        <span class="field-label">${escapeHtml(copy.content)}</span>
        <span class="field-hint">MARKDOWN · [[slug|label]] · [[cite:1]]</span>
      </div>
      <div class="markdown-toolbar" role="toolbar" aria-label="Markdown">
        <button type="button" data-md="h2" title="${escapeHtml(copy.toolbarHeading)}">H2</button>
        <button type="button" data-md="bold" title="${escapeHtml(copy.toolbarBold)}"><strong>B</strong></button>
        <button type="button" data-md="italic" title="${escapeHtml(copy.toolbarItalic)}"><em>I</em></button>
        <button type="button" data-md="quote" title="${escapeHtml(copy.toolbarQuote)}">“ ”</button>
        <button type="button" data-md="list" title="${escapeHtml(copy.toolbarList)}">≡</button>
        <button type="button" data-md="link" title="${escapeHtml(copy.toolbarLink)}">↗</button>
        <button type="button" data-md="entry" title="${escapeHtml(copy.toolbarEntryLink)}">[[ ]]</button>
        <button type="button" data-md="code" title="${escapeHtml(copy.toolbarCode)}">&lt;/&gt;</button>
        <button type="button" data-md="cite" title="${escapeHtml(copy.toolbarCite)}">[1]</button>
      </div>
      <textarea name="content_${locale}" data-content-input="${locale}" rows="20" spellcheck="true" placeholder="${escapeHtml(copy.contentPlaceholder)}">${escapeHtml(translation.content)}</textarea>
      <p class="field-hint markdown-hint">${escapeHtml(copy.markdownHelpText)}</p>
    </div>
  </div>`;
}

function categoryOptions(categories, selectedId) {
  return categories.map((category) => `<option value="${category.id}" ${Number(selectedId) === Number(category.id) ? 'selected' : ''}>${escapeHtml(category.name)} · ${escapeHtml(category.nameEn)}</option>`).join('');
}

function statusSelect(value, locale) {
  const copy = t(locale);
  return ['draft', 'published', 'archived'].map((status) => `<option value="${status}" ${value === status ? 'selected' : ''}>${escapeHtml(copy[status])}</option>`).join('');
}


export async function renderEditor(ctx) {
  const { locale, route } = ctx;
  const copy = t(locale);
  const editId = route.params.id !== 'new' ? Number(route.params.id) : null;
  const categoryData = await api.categories(locale);
  const categories = categoryData.items || [];
  let article = null;
  if (editId) {
    try {
      article = await api.adminArticle(editId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return {
          html: emptyState({ title: copy.notFoundTitle, text: copy.notFoundText, action: `<a class="btn btn-primary" href="${ctx.paths.desk}">${escapeHtml(copy.openDesk)}</a>` }),
          title: `${copy.notFoundTitle} — PSYCHOCULTURA`,
        };
      }
      throw error;
    }
  }
  const isNew = !article;
  const title = isNew ? copy.editorTitleNew : copy.editorTitleEdit;
  const articleTitle = article?.translations?.[locale]?.title || article?.translations?.zh?.title || article?.translations?.en?.title || copy.untitled;
  const initialCover = safeUrl(article?.coverImage);
  const activeLanguage = locale;
  const refs = article?.references || [];
  const status = article?.status || 'draft';
  const categoryId = article?.categoryId || categories[0]?.id;
  const slug = article?.slug || '';
  const featured = Boolean(article?.featured);

  const html = `
    ${breadcrumbs([
      { label: copy.nav.home, href: ctx.paths.home },
      { label: copy.nav.desk, href: deskPath(locale) },
      { label: title },
    ])}
    <form class="editor" data-editor-form novalidate data-edit-id="${editId || ''}">
      <header class="editor-topbar">
        <div class="editor-title-block">
          <p class="eyebrow">${escapeHtml(copy.editorKicker)} / ${isNew ? 'NEW FILE' : `FILE ${String(editId).padStart(3, '0')}`}</p>
          <h1>${escapeHtml(title)}</h1>
          <p class="editor-current-title">${escapeHtml(articleTitle)}</p>
        </div>
        <div class="editor-top-actions">
          ${!isNew ? `<a class="btn btn-quiet btn-small" href="${articlePath(locale, article.slug)}">${escapeHtml(copy.view)} <span aria-hidden="true">↗</span></a>` : ''}
          <button class="btn btn-primary btn-small" type="submit" data-save-button>${escapeHtml(copy.saveEntry)}</button>
        </div>
      </header>

      <div class="form-status" data-form-status role="alert" hidden></div>

      <div class="editor-layout">
        <div class="editor-primary">
          <section class="editor-panel">
            <div class="editor-panel-head">
              <div class="language-tabs" role="tablist" aria-label="${escapeHtml(copy.language)}">
                <button type="button" class="language-tab ${activeLanguage === 'zh' ? 'is-active' : ''}" data-language-tab="zh" role="tab" aria-selected="${activeLanguage === 'zh'}">中文 <span>ZH</span></button>
                <button type="button" class="language-tab ${activeLanguage === 'en' ? 'is-active' : ''}" data-language-tab="en" role="tab" aria-selected="${activeLanguage === 'en'}">English <span>EN</span></button>
              </div>
              <div class="view-switch" role="group" aria-label="${escapeHtml(copy.preview)}">
                <button type="button" class="view-tab is-active" data-view="write">${escapeHtml(copy.editorWrite)}</button>
                <button type="button" class="view-tab" data-view="preview">${escapeHtml(copy.preview)}</button>
              </div>
            </div>

            <div class="editor-write" data-editor-write>
              <div class="translation-note" data-translation-note hidden>${escapeHtml(copy.noTranslationWarning)}</div>
              ${languagePanel({ locale: 'zh', article, active: activeLanguage === 'zh' })}
              ${languagePanel({ locale: 'en', article, active: activeLanguage === 'en' })}
            </div>

            <div class="editor-preview" data-editor-preview hidden>
              <div class="preview-loading" data-preview-loading>${escapeHtml(copy.loadingPreview)}</div>
              <header class="preview-head">
                <p class="eyebrow" data-preview-category>${escapeHtml(article?.category?.name || categories.find((cat) => cat.id === categoryId)?.name || '')}</p>
                <h2 data-preview-title>${escapeHtml(articleTitle)}</h2>
                <p data-preview-subtitle>${escapeHtml(article?.translations?.[activeLanguage]?.subtitle || '')}</p>
              </header>
              <div class="preview-meta"><span data-preview-reading>—</span><span>PREVIEW / UNSAVED</span></div>
              <div class="prose preview-prose" data-preview-body><p>${escapeHtml(copy.previewEmpty)}</p></div>
              <div class="preview-toc-wrap"><p class="eyebrow">${escapeHtml(copy.tableOfContents)}</p><div data-preview-toc class="preview-toc"><p>${escapeHtml(copy.tocEmpty)}</p></div></div>
            </div>
          </section>

          <section class="editor-references">
            <div class="editor-section-head">
              <div>
                <p class="eyebrow">${escapeHtml(copy.referencesLabel)}</p>
                <p class="editor-section-hint">${escapeHtml(copy.referencesHint)}</p>
              </div>
              <button class="btn btn-quiet btn-small" type="button" data-add-reference>+ ${escapeHtml(copy.addReference)}</button>
            </div>
            <div class="references-editor" data-references-editor>
              ${(refs.length ? refs : [{}]).map((reference, index) => referenceRow(reference, index, locale)).join('')}
            </div>
          </section>

          <section class="editor-images">
            <div class="editor-section-head">
              <div>
                <p class="eyebrow">${escapeHtml(copy.figuresLabel)}</p>
                <p class="editor-section-hint">${escapeHtml(copy.figuresHint)}</p>
              </div>
              <button class="btn btn-quiet btn-small" type="button" data-add-image>+ ${escapeHtml(copy.addFigure)}</button>
            </div>
            <div class="editor-image-list" data-image-list>
              ${((article?.images?.length ? article.images : [{}])).map((image, index) => editorImageRow(image, index, locale)).join('')}
            </div>
          </section>

          <section class="editor-footer-actions">
            <button class="btn btn-primary" type="submit" data-save-button>${escapeHtml(copy.saveEntry)}</button>
            <a class="btn btn-quiet" href="${deskPath(locale)}">${escapeHtml(copy.cancel)}</a>
            ${!isNew ? `<button class="btn btn-danger btn-quiet" type="button" data-delete-article>${escapeHtml(copy.deleteEntry)}</button>` : ''}
            <span class="editor-save-hint">${escapeHtml(copy.draftNote)}</span>
          </section>
        </div>

        <aside class="editor-sidebar">
          <section class="editor-side-panel">
            <div class="side-panel-head"><p class="eyebrow">${escapeHtml(copy.articleStatus)}</p><span class="side-folio">${isNew ? 'NEW' : String(editId).padStart(3, '0')}</span></div>
            <label class="field">
              <span class="field-label">${escapeHtml(copy.status)}</span>
              <select name="status" data-status-select>${statusSelect(status, locale)}</select>
            </label>
            <p class="field-hint" data-status-note>${escapeHtml(status === 'published' ? copy.publishedNote : status === 'archived' ? copy.archivedNote : copy.draftNote)}</p>
            <label class="check-field"><input type="checkbox" name="featured" ${featured ? 'checked' : ''}> <span>${escapeHtml(copy.featuredEntry)}</span></label>
            <label class="field">
              <span class="field-label">${escapeHtml(copy.category)}</span>
              <select name="categoryId" required>
                <option value="">${escapeHtml(copy.chooseCategory)}</option>
                ${categoryOptions(categories, categoryId)}
              </select>
            </label>
            <a class="inline-link" href="${deskPath(locale)}?tab=categories">${escapeHtml(copy.manageArchive)} <span aria-hidden="true">→</span></a>
            <label class="field">
              <span class="field-label">${escapeHtml(copy.slugLabel)}</span>
              <input name="slug" type="text" value="${escapeHtml(slug)}" placeholder="${escapeHtml(copy.slugPlaceholder)}" pattern="[a-z0-9-]*">
              <span class="field-hint">${escapeHtml(copy.slugHint)}</span>
            </label>
          </section>

          <section class="editor-side-panel">
            <div class="side-panel-head"><p class="eyebrow">${escapeHtml(copy.coverImage)}</p><span class="side-folio">04:3</span></div>
            <div class="cover-editor">
              <div class="cover-preview" data-cover-preview ${initialCover ? '' : 'data-empty="true"'}>
                ${initialCover ? `<img src="${escapeHtml(initialCover)}" alt="${escapeHtml(copy.coverPreviewAlt)}">` : `<span class="cover-preview-empty">${escapeHtml(copy.noCover)}</span>`}
              </div>
              <label class="field">
                <span class="sr-only">${escapeHtml(copy.coverImage)}</span>
                <input name="coverImage" type="text" value="${escapeHtml(article?.coverImage || '')}" placeholder="${escapeHtml(copy.coverPlaceholder)}" data-cover-input>
              </label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-cover-file hidden>
              <div class="cover-actions">
                <button class="btn btn-quiet btn-small" type="button" data-upload-cover>${escapeHtml(copy.uploadImage)}</button>
                <button class="btn btn-quiet btn-small" type="button" data-remove-cover>${escapeHtml(copy.removeImage)}</button>
              </div>
              <p class="field-hint" data-upload-note>${escapeHtml(copy.coverCaption)}</p>
            </div>
          </section>

          <section class="editor-side-panel editor-help-panel">
            <p class="eyebrow">${escapeHtml(copy.markdownHelp)}</p>
            <p class="markdown-help">${escapeHtml(copy.markdownHelpText)}</p>
          </section>
        </aside>
      </div>
    </form>
  `;

  return {
    html,
    title: `${title} — PSYCHOCULTURA`,
    setup(root) {
      const form = root.querySelector('[data-editor-form]');
      const formStatus = root.querySelector('[data-form-status]');
      const tabs = [...root.querySelectorAll('[data-language-tab]')];
      const panels = [...root.querySelectorAll('[data-lang-panel]')];
      const viewButtons = [...root.querySelectorAll('[data-view]')];
      const writeArea = root.querySelector('[data-editor-write]');
      const previewArea = root.querySelector('[data-editor-preview]');
      const statusSelect = root.querySelector('[data-status-select]');
      const statusNote = root.querySelector('[data-status-note]');
      const coverInput = root.querySelector('[data-cover-input]');
      const coverPreview = root.querySelector('[data-cover-preview]');
      const coverFile = root.querySelector('[data-cover-file]');
      const uploadButton = root.querySelector('[data-upload-cover]');
      const removeCover = root.querySelector('[data-remove-cover]');
      const uploadNote = root.querySelector('[data-upload-note]');
      const formData = { id: editId, slugTouched: Boolean(article) };
      let activeLanguage = locale;
      let previewMode = false;
      let previewToken = 0;
      let previewTimer = 0;
      let saving = false;

      const setFormStatus = (message, tone = 'error') => {
        if (!formStatus) return;
        formStatus.hidden = !message;
        formStatus.dataset.tone = tone;
        formStatus.textContent = message || '';
        if (message) formStatus.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };

      const markDirty = () => ctx.setUnsaved(true);
      const activePanel = () => root.querySelector(`[data-lang-panel="${activeLanguage}"]`);
      const activeTextarea = () => activePanel()?.querySelector('[data-content-input]');

      const updateTranslationUI = () => {
        for (const panel of panels) {
          const lang = panel.dataset.langPanel;
          const titleValue = panel.querySelector(`[data-title-input="${lang}"]`)?.value.trim();
          const contentValue = panel.querySelector(`[data-content-input="${lang}"]`)?.value.trim();
          const tab = tabs.find((button) => button.dataset.languageTab === lang);
          tab?.classList.toggle('has-content', Boolean(titleValue || contentValue));
        }
      };

      const setLanguage = (lang) => {
        activeLanguage = lang === 'en' ? 'en' : 'zh';
        tabs.forEach((button) => {
          const isActive = button.dataset.languageTab === activeLanguage;
          button.classList.toggle('is-active', isActive);
          button.setAttribute('aria-selected', String(isActive));
        });
        panels.forEach((panel) => { panel.hidden = panel.dataset.langPanel !== activeLanguage; });
        // Translation note: if no title/body in active language, surface a quiet hint.
        const panel = activePanel();
        const note = panel?.querySelector('.field-hint');
        void note;
        if (previewMode) updatePreview();
        updateTranslationUI();
      };

      const setViewMode = (mode) => {
        previewMode = mode === 'preview';
        viewButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.view === mode));
        writeArea.hidden = previewMode;
        previewArea.hidden = !previewMode;
        if (previewMode) updatePreview();
      };

      const collectReferences = () => [...root.querySelectorAll('[data-reference-row]')].map((row) => ({
        author: row.querySelector('[data-ref="author"]')?.value.trim() || '',
        year: row.querySelector('[data-ref="year"]')?.value.trim() || '',
        title: row.querySelector('[data-ref="title"]')?.value.trim() || '',
        publisher: row.querySelector('[data-ref="publisher"]')?.value.trim() || '',
        url: row.querySelector('[data-ref="url"]')?.value.trim() || '',
      })).filter((reference) => reference.title || reference.author || reference.url);

      const renumberReferences = () => {
        root.querySelectorAll('[data-reference-row]').forEach((row, index) => {
          const number = row.querySelector('.reference-row-number');
          if (number) number.textContent = String(index + 1).padStart(2, '0');
        });
      };

      const updatePreview = async () => {
        if (!previewMode) return;
        const token = ++previewToken;
        const previewBody = root.querySelector('[data-preview-body]');
        const previewToc = root.querySelector('[data-preview-toc]');
        const loading = root.querySelector('[data-preview-loading]');
        const title = activePanel()?.querySelector(`[data-title-input="${activeLanguage}"]`)?.value || '';
        const subtitle = activePanel()?.querySelector(`input[name="subtitle_${activeLanguage}"]`)?.value || '';
        const markdown = activeTextarea()?.value || '';
        const titleEl = root.querySelector('[data-preview-title]');
        const subEl = root.querySelector('[data-preview-subtitle]');
        const readEl = root.querySelector('[data-preview-reading]');
        const categoryEl = root.querySelector('[data-preview-category]');
        const selectedCategory = categories.find((category) => Number(category.id) === Number(form.elements.categoryId?.value));
        if (titleEl) titleEl.textContent = title || copy.untitled;
        if (subEl) subEl.textContent = subtitle;
        if (categoryEl) categoryEl.textContent = selectedCategory?.name || '';
        if (loading) loading.hidden = false;
        if (!markdown.trim()) {
          if (previewBody) previewBody.innerHTML = `<p class="preview-empty">${escapeHtml(copy.previewEmpty)}</p>`;
          if (previewToc) previewToc.innerHTML = `<p>${escapeHtml(copy.tocEmpty)}</p>`;
          if (readEl) readEl.textContent = '—';
          if (loading) loading.hidden = true;
          return;
        }
        try {
          const data = await api.preview({ markdown, locale: activeLanguage, references: collectReferences() });
          if (token !== previewToken) return;
          if (previewBody) previewBody.innerHTML = data.html || `<p class="preview-empty">${escapeHtml(copy.previewEmpty)}</p>`;
          if (previewToc) {
            previewToc.innerHTML = data.toc?.length
              ? `<ol class="toc-list">${data.toc.map((item) => `<li class="toc-item toc-item--h${item.level}"><a href="#${encodeURIComponent(item.id)}">${escapeHtml(item.text)}</a></li>`).join('')}</ol>`
              : `<p>${escapeHtml(copy.tocEmpty)}</p>`;
          }
          if (readEl) readEl.textContent = copy.readingTime(data.reading?.minutes || 1);
        } catch (error) {
          if (token !== previewToken) return;
          if (previewBody) previewBody.innerHTML = `<p class="preview-empty">${escapeHtml(copy.loadFailed)}</p>`;
        } finally {
          if (loading) loading.hidden = true;
        }
      };

      const schedulePreview = () => {
        updateTranslationUI();
        if (!previewMode) return;
        clearTimeout(previewTimer);
        previewTimer = setTimeout(updatePreview, 380);
      };

      const insertAtCursor = (textarea, text, selectStart, selectEnd) => {
        if (!textarea) return;
        const start = textarea.selectionStart ?? textarea.value.length;
        const end = textarea.selectionEnd ?? textarea.value.length;
        textarea.setRangeText(text, start, end, 'end');
        if (typeof selectStart === 'number') textarea.setSelectionRange(start + selectStart, start + (selectEnd ?? selectStart));
        textarea.focus();
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      };

      const wrapSelection = (before, after, placeholder) => {
        const textarea = activeTextarea();
        if (!textarea) return;
        const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) || placeholder;
        const text = `${before}${selected}${after}`;
        insertAtCursor(textarea, text, before.length, before.length + selected.length);
      };

      const prefixLines = (prefix) => {
        const textarea = activeTextarea();
        if (!textarea) return;
        const selectedStart = textarea.value.lastIndexOf('\n', textarea.selectionStart - 1) + 1;
        const text = `${prefix}${textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) || ''}`;
        insertAtCursor(textarea, text, 0, 0);
        void selectedStart;
      };

      const insertEntryLink = async () => {
        let entries;
        try { entries = (await api.adminArticles({ locale, status: 'all' })).items || []; } catch { entries = []; }
        const currentId = Number(editId) || null;
        const choices = entries.filter((entry) => entry.id !== currentId);
        const content = `<div class="entry-picker-search"><input type="search" data-picker-search placeholder="${escapeHtml(copy.insertLinkSearch)}" autocomplete="off"></div>
          <div class="entry-picker-list" data-picker-list>${choices.length ? choices.map((entry) => `<button type="button" class="entry-picker-item" data-pick-slug="${escapeHtml(entry.slug)}" data-pick-label="${escapeHtml(entry.titles?.[activeLanguage] || entry.title)}"><span>${escapeHtml(entry.title)}</span><em>${escapeHtml(entry.category?.name || '')}</em></button>`).join('') : `<p class="dialog-copy">${escapeHtml(copy.insertLinkEmpty)}</p>`}</div>`;
        openDialog({
          title: copy.insertLinkTitle,
          content,
          actions: [{ label: copy.cancel, className: 'btn-quiet' }],
          onMount({ dialog }) {
            const search = dialog.querySelector('[data-picker-search]');
            search?.addEventListener('input', () => {
              const queryValue = search.value.trim().toLowerCase();
              for (const item of dialog.querySelectorAll('[data-pick-slug]')) {
                item.hidden = queryValue && !item.textContent.toLowerCase().includes(queryValue);
              }
            });
            dialog.querySelector('[data-picker-list]')?.addEventListener('click', (event) => {
              const button = event.target.closest('[data-pick-slug]');
              if (!button) return;
              const textarea = activeTextarea();
              const label = button.dataset.pickLabel || button.dataset.pickSlug;
              insertAtCursor(textarea, `[[${button.dataset.pickSlug}|${label}]]`);
              closeDialog();
            });
            search?.focus();
          },
        });
      };

      root.querySelector('.markdown-toolbar')?.setAttribute('data-first-toolbar', '');
      root.querySelectorAll('.markdown-toolbar').forEach((toolbar) => {
        toolbar.addEventListener('click', (event) => {
          const button = event.target.closest('[data-md]');
          if (!button) return;
          const action = button.dataset.md;
          if (action === 'h2') prefixLines('## ');
          else if (action === 'bold') wrapSelection('**', '**', copy.toolbarBold);
          else if (action === 'italic') wrapSelection('*', '*', copy.toolbarItalic);
          else if (action === 'quote') prefixLines('> ');
          else if (action === 'list') prefixLines('- ');
          else if (action === 'code') wrapSelection('`', '`', 'code');
          else if (action === 'link') wrapSelection('[', '](https://)', 'link');
          else if (action === 'entry') insertEntryLink();
          else if (action === 'cite') {
            const count = collectReferences().length || 1;
            insertAtCursor(activeTextarea(), `[[cite:${count}]]`);
          }
        });
      });

      tabs.forEach((tab) => tab.addEventListener('click', () => setLanguage(tab.dataset.languageTab)));
      viewButtons.forEach((button) => button.addEventListener('click', () => setViewMode(button.dataset.view)));
      statusSelect?.addEventListener('change', () => {
        const value = statusSelect.value;
        const message = value === 'published' ? copy.publishedNote : value === 'archived' ? copy.archivedNote : copy.draftNote;
        if (statusNote) statusNote.textContent = message;
      });

      const updateCoverPreview = () => {
        const value = coverInput?.value.trim() || '';
        if (!coverPreview) return;
        if (value && /^(https?:\/\/|\/uploads\/|\/assets\/)/i.test(value)) {
          coverPreview.dataset.empty = 'false';
          coverPreview.innerHTML = `<img src="${escapeHtml(value)}" alt="${escapeHtml(copy.coverPreviewAlt)}">`;
        } else {
          coverPreview.dataset.empty = 'true';
          coverPreview.innerHTML = `<span class="cover-preview-empty">${escapeHtml(copy.noCover)}</span>`;
        }
      };

      coverInput?.addEventListener('input', () => { markDirty(); updateCoverPreview(); });
      uploadButton?.addEventListener('click', () => coverFile?.click());
      coverFile?.addEventListener('change', async () => {
        const file = coverFile.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { showToast(copy.imageTooLarge, 'warning'); coverFile.value = ''; return; }
        uploadButton.disabled = true;
        uploadButton.textContent = copy.uploading;
        if (uploadNote) uploadNote.textContent = copy.uploading;
        try {
          const dataUrl = await fileToDataUrl(file);
          const result = await api.uploadImage(dataUrl);
          coverInput.value = result.url;
          updateCoverPreview();
          markDirty();
          showToast(copy.saved, 'success');
          if (uploadNote) uploadNote.textContent = copy.coverCaption;
        } catch (error) {
          showToast(error.message || copy.imageUploadError, 'warning');
          if (uploadNote) uploadNote.textContent = copy.coverCaption;
        } finally {
          uploadButton.disabled = false;
          uploadButton.textContent = copy.uploadImage;
          coverFile.value = '';
        }
      });
      removeCover?.addEventListener('click', () => {
        if (coverInput) coverInput.value = '';
        updateCoverPreview();
        markDirty();
      });

      const refsEditor = root.querySelector('[data-references-editor]');
      const addReference = () => {
        const count = refsEditor.querySelectorAll('[data-reference-row]').length;
        refsEditor.insertAdjacentHTML('beforeend', referenceRow({}, count, locale));
        markDirty();
        schedulePreview();
      };
      root.querySelector('[data-add-reference]')?.addEventListener('click', addReference);
      refsEditor?.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-remove-reference]');
        if (!remove) return;
        const rows = refsEditor.querySelectorAll('[data-reference-row]');
        if (rows.length === 1) {
          for (const input of rows[0].querySelectorAll('input')) input.value = '';
        } else {
          remove.closest('[data-reference-row]').remove();
        }
        renumberReferences();
        markDirty();
        schedulePreview();
      });

      const slugInput = form.querySelector('input[name="slug"]');
      const enTitle = form.querySelector('[data-title-input="en"]');
      enTitle?.addEventListener('input', () => {
        if (article || formData.slugTouched) return;
        slugInput.value = slugifyClient(enTitle.value);
      });
      slugInput?.addEventListener('input', () => { formData.slugTouched = true; });

      const imageList = root.querySelector('[data-image-list]');
      const renumberImages = () => {
        imageList?.querySelectorAll('[data-image-row]').forEach((row, index) => {
          const number = row.querySelector('.image-editor-number');
          if (number) number.textContent = `PLATE ${String(index + 1).padStart(2, '0')}`;
        });
      };
      const addImageRow = () => {
        if (!imageList) return;
        const count = imageList.querySelectorAll('[data-image-row]').length;
        imageList.insertAdjacentHTML('beforeend', editorImageRow({}, count, locale));
        renumberImages();
        markDirty();
      };
      const collectImages = () => [...(imageList?.querySelectorAll('[data-image-row]') || [])].map((row) => ({
        url: row.dataset.imageUrl || '',
        captionZh: row.querySelector('[data-image-field="captionZh"]')?.value.trim() || '',
        captionEn: row.querySelector('[data-image-field="captionEn"]')?.value.trim() || '',
        annotationZh: row.querySelector('[data-image-field="annotationZh"]')?.value.trim() || '',
        annotationEn: row.querySelector('[data-image-field="annotationEn"]')?.value.trim() || '',
        credit: row.querySelector('[data-image-field="credit"]')?.value.trim() || '',
      })).filter((image) => image.url);

      root.querySelector('[data-add-image]')?.addEventListener('click', addImageRow);
      imageList?.addEventListener('click', async (event) => {
        const upload = event.target.closest('[data-upload-image]');
        if (upload) {
          const row = upload.closest('[data-image-row]');
          row?.querySelector('[data-image-file]')?.click();
          return;
        }
        const remove = event.target.closest('[data-remove-image]');
        if (remove) {
          const row = remove.closest('[data-image-row]');
          const rows = imageList.querySelectorAll('[data-image-row]');
          if (rows.length > 1) row?.remove();
          else if (row) {
            row.dataset.imageUrl = '';
            row.querySelector('[data-image-frame]').innerHTML = `<span class="image-editor-empty">${escapeHtml(copy.figureEmpty)}</span><span class="image-editor-number">PLATE 01</span>`;
            for (const input of row.querySelectorAll('[data-image-field]')) input.value = '';
            const status = row.querySelector('[data-image-status]');
            if (status) status.textContent = '';
          }
          renumberImages();
          markDirty();
        }
      });
      imageList?.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-image-file]');
        if (!input) return;
        const row = input.closest('[data-image-row]');
        const file = input.files?.[0];
        if (!row || !file) return;
        if (file.size > 5 * 1024 * 1024) {
          showToast(copy.imageTooLarge, 'warning');
          input.value = '';
          return;
        }
        const upload = row.querySelector('[data-upload-image]');
        const status = row.querySelector('[data-image-status]');
        if (upload) { upload.disabled = true; upload.textContent = copy.uploadingImage || copy.uploadImage; }
        if (status) status.textContent = copy.uploading;
        try {
          const dataUrl = await fileToDataUrl(file);
          const result = await api.uploadImage(dataUrl);
          row.dataset.imageUrl = result.url;
          const frame = row.querySelector('[data-image-frame]');
          if (frame) frame.innerHTML = `<img src="${escapeHtml(result.url)}" alt=""><span class="image-editor-number">PLATE ${String([...imageList.querySelectorAll('[data-image-row]')].indexOf(row) + 1).padStart(2, '0')}</span>`;
          if (status) status.textContent = copy.imageUploaded;
          markDirty();
          showToast(copy.imageUploaded, 'success');
        } catch (error) {
          if (status) status.textContent = error.message || copy.imageUploadError;
          showToast(error.message || copy.imageUploadError, 'warning');
        } finally {
          if (upload) { upload.disabled = false; upload.textContent = copy.uploadImage; }
          input.value = '';
        }
      });

      const collectTranslations = () => {
        const result = {};
        for (const lang of ['zh', 'en']) {
          const panel = root.querySelector(`[data-lang-panel="${lang}"]`);
          result[lang] = {
            title: panel.querySelector(`[data-title-input="${lang}"]`).value.trim(),
            subtitle: panel.querySelector(`[name="subtitle_${lang}"]`).value.trim(),
            content: panel.querySelector(`[data-content-input="${lang}"]`).value,
            tags: parseTags(panel.querySelector(`[name="tags_${lang}"]`).value),
          };
        }
        return result;
      };

      const markInputDirty = (event) => {
        if (event.target.closest('[data-language-tab]')) return;
        markDirty();
        schedulePreview();
      };
      form.addEventListener('input', markInputDirty);
      form.addEventListener('change', markInputDirty);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saving) return;
        setFormStatus('');
        const translations = collectTranslations();
        const hasTitle = Boolean(translations.zh.title || translations.en.title);
        const hasContent = Boolean(translations.zh.content.trim() || translations.en.content.trim());
        const selectedStatus = statusSelect?.value || 'draft';
        const selectedCategory = Number(form.elements.categoryId?.value);
        if (!hasTitle) { setFormStatus(copy.requiredTitleError); return; }
        if (!selectedCategory) { setFormStatus(copy.requiredCategoryError); return; }
        if (selectedStatus === 'published' && !hasContent) { setFormStatus(copy.publishNeedsContent); return; }
        const payload = {
          slug: slugInput?.value.trim() || '',
          categoryId: selectedCategory,
          status: selectedStatus,
          featured: Boolean(form.elements.featured?.checked),
          coverImage: coverInput?.value.trim() || '',
          references: collectReferences(),
          images: collectImages(),
          translations,
        };
        saving = true;
        const saveButtons = [...root.querySelectorAll('[data-save-button]')];
        saveButtons.forEach((button) => { button.disabled = true; button.dataset.originalText = button.innerHTML; button.textContent = copy.saving; });
        try {
          const saved = editId ? await api.updateArticle(editId, payload) : await api.createArticle(payload);
          ctx.setUnsaved(false);
          showToast(copy.saved, 'success');
          ctx.navigate(articlePath(locale, saved.slug));
        } catch (error) {
          setFormStatus(error.message || copy.saveFailed);
        } finally {
          saving = false;
          saveButtons.forEach((button) => {
            button.disabled = false;
            if (button.dataset.originalText) button.innerHTML = button.dataset.originalText;
          });
        }
      });

      root.querySelector('[data-delete-article]')?.addEventListener('click', async () => {
        if (!editId) return;
        const confirmed = await confirmDialog({
          title: copy.confirmDeleteTitle,
          text: copy.deleteWarning,
          confirmLabel: copy.deleteAction,
          cancelLabel: copy.cancel,
          danger: true,
        });
        if (!confirmed) return;
        try {
          await api.deleteArticle(editId);
          ctx.setUnsaved(false);
          showToast(copy.entryDeleted, 'success');
          ctx.navigate(deskPath(locale));
        } catch (error) {
          setFormStatus(error.message || copy.saveFailed);
        }
      });

      const prefillTitle = !isNew ? '' : (route.query.get('title') || '').trim();
      if (prefillTitle) {
        const input = root.querySelector(`[data-lang-panel="${activeLanguage}"] [data-title-input="${activeLanguage}"]`);
        if (input) {
          input.value = prefillTitle;
          if (slugInput && !slugInput.value && activeLanguage === 'en') slugInput.value = slugifyClient(prefillTitle);
        }
      }
      updateTranslationUI();
      updateCoverPreview();
      setLanguage(activeLanguage);
      setViewMode('write');
      // Handle browser back/forward and in-app navigation before leaving a dirty editor.
      ctx.setUnsaved(false);
    },
  };
}
