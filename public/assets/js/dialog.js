let activeDialog = null;

export function closeDialog(result = undefined) {
  if (!activeDialog) return;
  const { dialog, resolve } = activeDialog;
  activeDialog = null;
  if (dialog.open) dialog.close();
  dialog.remove();
  resolve?.(result);
}

export function closeAllDialogs() {
  activeDialog = null;
  for (const dialog of document.querySelectorAll('dialog[open]')) {
    try { dialog.close(); } catch { /* already closing */ }
  }
  const root = document.getElementById('dialog-root');
  if (root) root.innerHTML = '';
}

export function openDialog({ title = '', content = '', className = '', actions = [], onMount } = {}) {
  closeDialog(undefined);
  const dialog = document.createElement('dialog');
  dialog.className = `app-dialog ${className}`.trim();
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 class="dialog-title">${title}</h2>
      <button class="dialog-close" type="button" data-dialog-close aria-label="Close">×</button>
    </div>
    <div class="dialog-body"></div>
    <div class="dialog-actions"></div>
  `;
  const body = dialog.querySelector('.dialog-body');
  if (typeof content === 'string') body.innerHTML = content;
  else if (content) body.append(content);

  const actionWrap = dialog.querySelector('.dialog-actions');
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn ${action.className || ''}`.trim();
    button.textContent = action.label;
    button.addEventListener('click', async () => {
      if (action.onClick) {
        const keepOpen = await action.onClick({ dialog, close: closeDialog });
        if (keepOpen) return;
      }
      closeDialog(action.value);
    });
    actionWrap.append(button);
  }
  actionWrap.hidden = !actions.length;

  const root = document.getElementById('dialog-root') || document.body;
  root.append(dialog);
  activeDialog = { dialog, resolve: null };
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog(undefined);
  });
  dialog.querySelector('[data-dialog-close]').addEventListener('click', () => closeDialog(undefined));
  dialog.addEventListener('close', () => {
    if (activeDialog?.dialog === dialog) {
      activeDialog = null;
      dialog.remove();
    }
  });
  dialog.showModal();
  onMount?.({ dialog, close: closeDialog });
  return dialog;
}

export function confirmDialog({ title, text, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-dialog app-dialog--confirm';
    dialog.innerHTML = `
      <div class="dialog-head">
        <h2 class="dialog-title"></h2>
        <button class="dialog-close" type="button" data-dialog-close aria-label="${cancelLabel}">×</button>
      </div>
      <div class="dialog-body"><p class="dialog-copy"></p></div>
      <div class="dialog-actions">
        <button class="btn btn-quiet" type="button" data-cancel></button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm></button>
      </div>
    `;
    dialog.querySelector('.dialog-title').textContent = title;
    dialog.querySelector('.dialog-copy').textContent = text;
    dialog.querySelector('[data-cancel]').textContent = cancelLabel;
    dialog.querySelector('[data-confirm]').textContent = confirmLabel;
    const finish = (value) => {
      if (activeDialog?.dialog === dialog) activeDialog = null;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.querySelector('[data-confirm]').addEventListener('click', () => finish(true));
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(false));
    dialog.querySelector('[data-dialog-close]').addEventListener('click', () => finish(false));
    dialog.addEventListener('click', (event) => { if (event.target === dialog) finish(false); });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
    (document.getElementById('dialog-root') || document.body).append(dialog);
    activeDialog = { dialog, resolve: finish };
    dialog.showModal();
    setTimeout(() => dialog.querySelector('[data-cancel]')?.focus(), 30);
  });
}
