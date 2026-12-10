const API_ROOT = '/api';

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, signal, headers = {} } = options;
  const finalHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      credentials: 'same-origin',
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('network', 0, String(error));
  }
  let payload = null;
  try { payload = await response.json(); } catch { /* no JSON body */ }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('psychocultura:unauthorized'));
    }
    throw new ApiError(payload?.error || `HTTP ${response.status}`, response.status, payload?.details || null);
  }
  return payload;
}

const query = (params = {}) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
};

export const api = {
  authSession: () => request('/auth/session'),
  setupAdmin: (payload) => request('/auth/setup', { method: 'POST', body: payload }),
  loginAdmin: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  logoutAdmin: () => request('/auth/logout', { method: 'POST' }),

  health: () => request('/health'),
  home: (locale) => request(`/home${query({ locale })}`),
  articles: (params) => request(`/articles${query(params)}`),
  article: (slug, locale) => request(`/articles/${encodeURIComponent(slug)}${query({ locale })}`),
  random: (locale) => request(`/articles/random${query({ locale })}`),
  categories: (locale) => request(`/categories${query({ locale })}`),
  tags: (locale) => request(`/tags${query({ locale })}`),
  events: (locale, params = {}) => request(`/events${query({ locale, ...params })}`),
  stats: (locale) => request(`/stats${query({ locale })}`),
  settings: () => request('/settings'),
  saveSettings: (settings) => request('/settings', { method: 'PUT', body: { settings } }),
  importArchive: (archive, mode = 'merge') => request('/transfer/import', { method: 'POST', body: { archive, mode } }),

  adminArticles: (params = {}) => request(`/admin/articles${query(params)}`),
  adminArticle: (id) => request(`/admin/articles/${encodeURIComponent(id)}`),
  createArticle: (payload) => request('/admin/articles', { method: 'POST', body: payload }),
  updateArticle: (id, payload) => request(`/admin/articles/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
  deleteArticle: (id) => request(`/admin/articles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  setArticleStatus: (id, status) => request(`/admin/articles/${encodeURIComponent(id)}/status`, { method: 'PUT', body: { status } }),

  adminEvents: () => request('/admin/events'),
  createEvent: (payload) => request('/admin/events', { method: 'POST', body: payload }),
  updateEvent: (id, payload) => request(`/admin/events/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
  deleteEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createCategory: (payload) => request('/categories', { method: 'POST', body: payload }),
  updateCategory: (id, payload) => request(`/categories/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
  deleteCategory: (id) => request(`/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  async preview({ markdown, locale, references }) {
    return request('/preview', { method: 'POST', body: { markdown, locale, references } });
  },

  async uploadImage(dataUrl) {
    return request('/uploads', { method: 'POST', body: { data: dataUrl } });
  },
};

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('file read failed'));
    reader.readAsDataURL(file);
  });
}
