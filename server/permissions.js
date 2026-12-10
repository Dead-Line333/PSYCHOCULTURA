/**
 * Permission registry and role definitions.
 *
 * This module deliberately knows nothing about HTTP or the database driver.
 * Roles and permissions are seeded into SQLite so a future multi-user profile
 * can add roles or assign several roles per user without changing route code.
 */
export const PERMISSIONS = Object.freeze({
  ARTICLE_READ: 'article.read',
  ARTICLE_CREATE: 'article.create',
  ARTICLE_UPDATE: 'article.update',
  ARTICLE_DELETE: 'article.delete',
  ARTICLE_PUBLISH: 'article.publish',
  TAXONOMY_MANAGE: 'taxonomy.manage',
  TIMELINE_MANAGE: 'timeline.manage',
  SETTINGS_MANAGE: 'settings.manage',
  MEDIA_UPLOAD: 'media.upload',
  USERS_MANAGE: 'users.manage',
  AUDIT_READ: 'audit.read',
  ARCHIVE_EXPORT: 'archive.export',
  ARCHIVE_IMPORT: 'archive.import',
});

export const PERMISSION_DEFINITIONS = Object.freeze([
  [PERMISSIONS.ARTICLE_READ, 'Read unpublished article records'],
  [PERMISSIONS.ARTICLE_CREATE, 'Create article records'],
  [PERMISSIONS.ARTICLE_UPDATE, 'Edit article records'],
  [PERMISSIONS.ARTICLE_DELETE, 'Delete article records'],
  [PERMISSIONS.ARTICLE_PUBLISH, 'Change publication state'],
  [PERMISSIONS.TAXONOMY_MANAGE, 'Manage categories and tags'],
  [PERMISSIONS.TIMELINE_MANAGE, 'Manage historical events'],
  [PERMISSIONS.SETTINGS_MANAGE, 'Edit site-wide editorial copy'],
  [PERMISSIONS.MEDIA_UPLOAD, 'Upload cover and figure images'],
  [PERMISSIONS.USERS_MANAGE, 'Invite or manage future editors'],
  [PERMISSIONS.AUDIT_READ, 'Read the editorial audit trail'],
  [PERMISSIONS.ARCHIVE_EXPORT, 'Export the complete archive as a portable file'],
  [PERMISSIONS.ARCHIVE_IMPORT, 'Import a portable archive file'],
]);

export const ADMIN_ROLE_KEY = 'admin';

export const ROLE_DEFINITIONS = Object.freeze([
  {
    key: ADMIN_ROLE_KEY,
    name: 'Administrator',
    description: 'Sole custodian of the archive. Full editorial and user control.',
    permissions: PERMISSION_DEFINITIONS.map(([code]) => code),
  },
  {
    key: 'editor',
    name: 'Editor',
    description: 'Reserved for a future collaborative archive. Can write and publish.',
    permissions: [
      PERMISSIONS.ARTICLE_READ,
      PERMISSIONS.ARTICLE_CREATE,
      PERMISSIONS.ARTICLE_UPDATE,
      PERMISSIONS.ARTICLE_PUBLISH,
      PERMISSIONS.MEDIA_UPLOAD,
    ],
  },
  {
    key: 'viewer',
    name: 'Viewer',
    description: 'Reserved future read-only member role.',
    permissions: [PERMISSIONS.ARTICLE_READ],
  },
]);

const ALL_PERMISSION_CODES = new Set(PERMISSION_DEFINITIONS.map(([code]) => code));

/** True when a resolved user object carries the exact permission. */
export function hasPermission(user, permission) {
  return Boolean(user && ALL_PERMISSION_CODES.has(permission) && user.permissions?.includes(permission));
}

export function hasAnyPermission(user, permissions = []) {
  return permissions.some((permission) => hasPermission(user, permission));
}

