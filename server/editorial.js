/**
 * Editorial service layer.
 *
 * HTTP routes should not decide who may write. This module couples the
 * fine-grained permission checks with audited writes, while `repo.js` remains
 * pure persistence/query logic.
 */
import { PERMISSIONS } from './permissions.js';
import { requirePermission } from './policy.js';
import {
  createArticle as repoCreateArticle,
  updateArticle as repoUpdateArticle,
  deleteArticle as repoDeleteArticle,
  setArticleStatus as repoSetArticleStatus,
  createCategory as repoCreateCategory,
  updateCategory as repoUpdateCategory,
  deleteCategory as repoDeleteCategory,
  createEvent as repoCreateEvent,
  updateEvent as repoUpdateEvent,
  deleteEvent as repoDeleteEvent,
  updateSettings as repoUpdateSettings,
} from './repo.js';
import { recordAudit } from './audit.js';

export function createArticle(user, payload) {
  requirePermission(user, PERMISSIONS.ARTICLE_CREATE);
  const article = repoCreateArticle(payload);
  recordAudit({ actor: user, action: 'article.create', targetType: 'article', targetId: article.id, details: { slug: article.slug } });
  return article;
}

export function updateArticle(user, id, payload) {
  requirePermission(user, PERMISSIONS.ARTICLE_UPDATE);
  const article = repoUpdateArticle(id, payload);
  recordAudit({ actor: user, action: 'article.update', targetType: 'article', targetId: id, details: { slug: article.slug } });
  return article;
}

export function deleteArticle(user, id) {
  requirePermission(user, PERMISSIONS.ARTICLE_DELETE);
  const deleted = repoDeleteArticle(id);
  if (deleted) recordAudit({ actor: user, action: 'article.delete', targetType: 'article', targetId: id });
  return deleted;
}

export function setArticleStatus(user, id, status) {
  requirePermission(user, PERMISSIONS.ARTICLE_PUBLISH);
  const article = repoSetArticleStatus(id, status);
  recordAudit({ actor: user, action: 'article.status', targetType: 'article', targetId: id, details: { status } });
  return article;
}

export function createCategory(user, payload) {
  requirePermission(user, PERMISSIONS.TAXONOMY_MANAGE);
  const category = repoCreateCategory(payload);
  recordAudit({ actor: user, action: 'category.create', targetType: 'category', targetId: category.id });
  return category;
}

export function updateCategory(user, id, payload) {
  requirePermission(user, PERMISSIONS.TAXONOMY_MANAGE);
  const category = repoUpdateCategory(id, payload);
  recordAudit({ actor: user, action: 'category.update', targetType: 'category', targetId: id });
  return category;
}

export function deleteCategory(user, id) {
  requirePermission(user, PERMISSIONS.TAXONOMY_MANAGE);
  const deleted = repoDeleteCategory(id);
  if (deleted) recordAudit({ actor: user, action: 'category.delete', targetType: 'category', targetId: id });
  return deleted;
}

export function createEvent(user, payload) {
  requirePermission(user, PERMISSIONS.TIMELINE_MANAGE);
  const event = repoCreateEvent(payload);
  recordAudit({ actor: user, action: 'event.create', targetType: 'event', targetId: event.id });
  return event;
}

export function updateEvent(user, id, payload) {
  requirePermission(user, PERMISSIONS.TIMELINE_MANAGE);
  const event = repoUpdateEvent(id, payload);
  recordAudit({ actor: user, action: 'event.update', targetType: 'event', targetId: id });
  return event;
}

export function deleteEvent(user, id) {
  requirePermission(user, PERMISSIONS.TIMELINE_MANAGE);
  const deleted = repoDeleteEvent(id);
  if (deleted) recordAudit({ actor: user, action: 'event.delete', targetType: 'event', targetId: id });
  return deleted;
}

export function updateSettings(user, settings) {
  requirePermission(user, PERMISSIONS.SETTINGS_MANAGE);
  const updated = repoUpdateSettings(settings);
  recordAudit({ actor: user, action: 'settings.update', targetType: 'settings' });
  return updated;
}

export function recordMediaUpload(user, details = {}) {
  requirePermission(user, PERMISSIONS.MEDIA_UPLOAD);
  recordAudit({ actor: user, action: 'media.upload', targetType: 'media', details });
}
