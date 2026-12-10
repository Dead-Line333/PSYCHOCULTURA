let hideTimer = null;

export function showToast(message, tone = 'default') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  root.innerHTML = `<div class="toast toast--${tone}" role="status">${escape(message)}</div>`;
  clearTimeout(hideTimer);
  requestAnimationFrame(() => root.querySelector('.toast')?.classList.add('is-visible'));
  hideTimer = setTimeout(() => {
    root.querySelector('.toast')?.classList.remove('is-visible');
    setTimeout(() => { if (root) root.innerHTML = ''; }, 220);
  }, 3600);
}

function escape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
