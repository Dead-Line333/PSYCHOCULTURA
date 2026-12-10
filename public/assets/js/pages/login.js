import { t, deskPath, routePath } from '../i18n.js';
import { getAuth, isAuthenticated, isSetupRequired, isSetupTokenRequired, loginAdminAccount, setupAdminAccount } from '../auth.js';
import { brandMark, escapeHtml, uiIcon } from '../ui.js';
import { showToast } from '../toast.js';

function nextTarget(raw, locale) {
  const fallback = deskPath(locale);
  if (!raw) return fallback;
  let url;
  try { url = new URL(raw, location.origin); } catch { return fallback; }
  if (url.origin !== location.origin) return fallback;
  if (url.pathname === `/${locale}` || url.pathname.startsWith(`/${locale}/`)) {
    if (/^\/[^/]+\/login\/?$/.test(url.pathname)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  }
  return fallback;
}

export async function renderLogin(ctx) {
  const { locale } = ctx;
  const copy = t(locale);
  const auth = getAuth();
  const setup = isSetupRequired();
  const needsToken = setup && isSetupTokenRequired();

  if (isAuthenticated()) {
    return {
      title: `${copy.adminOnly} — PSYCHOCULTURA`,
      html: `<section class="login-shell">
        <div class="login-copy">
          ${brandMark('login-mark')}
          <p class="eyebrow">${escapeHtml(copy.adminLoginKicker)}</p>
          <h1 class="login-title">${escapeHtml(copy.adminLoggedInAs)}<br><em>${escapeHtml(auth.user?.displayName || auth.user?.username || '')}</em></h1>
          <p class="login-lead">${escapeHtml(copy.adminLoginLead)}</p>
          <a class="btn btn-primary" href="${deskPath(locale)}">${escapeHtml(copy.manageArchive)} <span aria-hidden="true">→</span></a>
        </div>
      </section>`,
    };
  }

  const title = setup ? copy.adminSetupTitle : copy.adminLogin;
  const lead = setup ? copy.adminSetupLead : copy.adminLoginLead;
  const submitLabel = setup ? copy.adminCreate : copy.adminSignIn;

  return {
    title: `${title} — PSYCHOCULTURA`,
    description: lead,
    html: `<section class="login-shell">
      <div class="login-copy">
        ${brandMark('login-mark')}
        <p class="eyebrow">${escapeHtml(copy.adminLoginKicker)}</p>
        <h1 class="login-title">${setup ? '建立<br><em>管理員</em>' : '管理員<br><em>登入</em>'}</h1>
        <p class="login-lead">${escapeHtml(lead)}</p>
        <div class="login-rule" aria-hidden="true"></div>
        <ul class="login-points">
          <li><span>01</span><span>${escapeHtml(copy.adminOnly)}</span></li>
          <li><span>02</span><span>${escapeHtml(copy.adminNoRegistration)}</span></li>
          <li><span>03</span><span>${escapeHtml(copy.adminSecurityNote)}</span></li>
        </ul>
        <a class="login-back" href="${routePath(locale, ['archive'])}">${escapeHtml(copy.adminBack)} <span aria-hidden="true">↗</span></a>
      </div>

      <div class="login-panel">
        <div class="login-panel-head">
          <div>
            <p class="eyebrow">${setup ? 'SETUP / 01' : 'ACCESS / CUSTODIAN'}</p>
            <h2>${escapeHtml(title)}</h2>
          </div>
          <span class="login-lock" aria-hidden="true">${uiIcon('lock')}</span>
        </div>
        <p class="login-continue">${escapeHtml(setup ? copy.adminFirstRun : copy.adminContinue)}</p>

        <form class="login-form" data-login-form novalidate>
          <label class="field">
            <span class="field-label">${escapeHtml(copy.adminUsername)}</span>
            <input name="username" type="text" autocomplete="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,31}" placeholder="admin" value="${setup ? '' : ''}">
          </label>
          ${needsToken ? `<label class="field">
            <span class="field-label">${escapeHtml(copy.adminSetupToken)}</span>
            <input name="setupToken" type="password" autocomplete="off" required maxlength="200">
            <span class="field-hint">${escapeHtml(copy.adminSetupTokenHint)}</span>
          </label>` : ''}
          ${setup ? `<label class="field">
            <span class="field-label">${escapeHtml(copy.adminDisplayName)}</span>
            <input name="displayName" type="text" autocomplete="name" maxlength="120" placeholder="Archive Keeper">
          </label>` : ''}
          <label class="field">
            <span class="field-label">${escapeHtml(copy.adminPassword)}</span>
            <input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="10" maxlength="200">
            <span class="field-hint">${escapeHtml(copy.adminPasswordHint)}</span>
          </label>
          ${setup ? `<label class="field">
            <span class="field-label">${escapeHtml(copy.adminConfirmPassword)}</span>
            <input name="confirmPassword" type="password" autocomplete="new-password" required minlength="10" maxlength="200">
          </label>` : ''}
          <p class="login-error" data-login-error role="alert" aria-live="polite" hidden></p>
          <button class="btn btn-primary login-submit" type="submit" data-login-submit>
            <span data-login-label>${escapeHtml(submitLabel)}</span>
            <span aria-hidden="true">→</span>
          </button>
        </form>

        <div class="login-panel-foot">
          <span class="live-dot"></span>
          <span>${escapeHtml(setup ? copy.adminSetupLead : copy.adminLoginLead)}</span>
        </div>
      </div>
    </section>`,
    setup(root) {
      const form = root.querySelector('[data-login-form]');
      const errorBox = root.querySelector('[data-login-error]');
      const submit = root.querySelector('[data-login-submit]');
      const label = root.querySelector('[data-login-label]');

      const showError = (message) => {
        if (!errorBox) return;
        errorBox.hidden = false;
        errorBox.textContent = message;
      };

      form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const data = new FormData(form);
        const username = String(data.get('username') || '').trim();
        const password = String(data.get('password') || '');
        const confirmPassword = String(data.get('confirmPassword') || '');
        if (setup && password !== confirmPassword) {
          showError(copy.adminPasswordMismatch);
          return;
        }
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ''; }
        if (submit) submit.disabled = true;
        if (label) label.textContent = setup ? copy.adminCreating : copy.adminSigningIn;
        try {
          if (setup) {
            await setupAdminAccount({
              username,
              displayName: String(data.get('displayName') || '').trim(),
              password,
              setupToken: needsToken ? String(data.get('setupToken') || '') : undefined,
            });
            showToast(copy.adminSetupComplete, 'success');
          } else {
            await loginAdminAccount({ username, password });
            showToast(copy.adminLoggedInAs, 'success');
          }
          await ctx.navigate(nextTarget(ctx.route.query.get('next'), locale));
        } catch (error) {
          if (submit) submit.disabled = false;
          if (label) label.textContent = setup ? copy.adminCreate : copy.adminSignIn;
          showError(error?.message || copy.errorTitle);
        }
      });
      // Clear a stale error as soon as the user edits any field.
      form?.addEventListener('input', () => {
        if (errorBox && !errorBox.hidden) {
          errorBox.hidden = true;
          errorBox.textContent = '';
        }
      });
    },
  };
}
