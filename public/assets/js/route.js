import { DEFAULT_LOCALE, normalizeLocale } from './i18n.js';

export function parseRoute(pathname, search = '') {
  const segments = pathname.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  const possibleLocale = segments[0];
  const locale = (possibleLocale === 'zh' || possibleLocale === 'en') ? normalizeLocale(possibleLocale) : null;
  const rest = locale ? segments.slice(1) : segments;
  const query = new URLSearchParams(search);
  const route = { locale: locale || DEFAULT_LOCALE, routeName: '404', params: {}, query, segments: rest, hasLocale: Boolean(locale) };

  if (!locale) {
    route.routeName = rest.length ? 'unprefixed' : 'root';
    return route;
  }

  if (!rest.length) { route.routeName = 'home'; return route; }
  if (rest[0] === 'archive' && rest.length === 1) { route.routeName = 'archive'; return route; }
  if (rest[0] === 'search' && rest.length === 1) { route.routeName = 'search'; return route; }
  if (rest[0] === 'categories' && rest.length === 1) { route.routeName = 'categories'; return route; }
  if (rest[0] === 'category' && rest.length === 2) {
    route.routeName = 'category';
    route.params.slug = rest[1];
    return route;
  }
  if (rest[0] === 'tags' && rest.length === 1) { route.routeName = 'tags'; return route; }
  if (rest[0] === 'timeline' && rest.length === 1) { route.routeName = 'timeline'; return route; }
  if (rest[0] === 'article' && rest.length === 2) {
    route.routeName = 'article';
    route.params.slug = rest[1];
    return route;
  }
  if (rest[0] === 'editor' && rest.length === 2) {
    route.routeName = 'editor';
    route.params.id = rest[1];
    return route;
  }
  if (rest[0] === 'desk' && rest.length === 1) { route.routeName = 'desk'; return route; }
  if (rest[0] === 'login' && rest.length === 1) { route.routeName = 'login'; return route; }
  if (rest[0] === 'about' && rest.length === 1) { route.routeName = 'about'; return route; }
  return route;
}

export function prefixedPath(locale, pathname, search = '', hash = '') {
  const clean = `/${normalizeLocale(locale)}${pathname && pathname !== '/' ? pathname : ''}`;
  return `${clean}${search || ''}${hash || ''}`;
}

export function switchLocalePath(pathname, newLocale, search = '', hash = '') {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'zh' || parts[0] === 'en') {
    parts[0] = normalizeLocale(newLocale);
    const prefix = `/${parts.join('/')}`;
    return `${prefix}${search || ''}${hash || ''}`;
  }
  return prefixedPath(newLocale, pathname, search, hash);
}

export function currentPath({ pathname, search = '', hash = '' }) {
  return `${pathname}${search}${hash}`;
}
