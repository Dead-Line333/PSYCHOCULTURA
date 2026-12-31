import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { DATA_DIR, DB_PATH, UPLOADS_DIR } from './paths.js';
import { categories } from './seed/categories.js';
import { articles } from './seed/articles.js';
import { events } from './seed/events.js';
import { settings } from './seed/settings.js';
import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS } from './permissions.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export { DB_PATH };
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export const nowIso = () => new Date().toISOString();

function ensureSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_zh TEXT NOT NULL,
      description_en TEXT NOT NULL DEFAULT '',
      description_zh TEXT NOT NULL DEFAULT '',
      accent TEXT NOT NULL DEFAULT '#ff2e88',
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      title_en TEXT NOT NULL DEFAULT '',
      title_zh TEXT NOT NULL DEFAULT '',
      subtitle_en TEXT NOT NULL DEFAULT '',
      subtitle_zh TEXT NOT NULL DEFAULT '',
      content_en TEXT NOT NULL DEFAULT '',
      content_zh TEXT NOT NULL DEFAULT '',
      tags_en TEXT NOT NULL DEFAULT '[]',
      tags_zh TEXT NOT NULL DEFAULT '[]',
      cover_image TEXT NOT NULL DEFAULT '',
      "references" TEXT NOT NULL DEFAULT '[]',
      images TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER,
      label_en TEXT NOT NULL DEFAULT '',
      label_zh TEXT NOT NULL DEFAULT '',
      title_en TEXT NOT NULL,
      title_zh TEXT NOT NULL,
      description_en TEXT NOT NULL DEFAULT '',
      description_zh TEXT NOT NULL DEFAULT '',
      article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permissions (
      code TEXT PRIMARY KEY,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_code)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created
      ON audit_log(created_at);

    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_email TEXT NOT NULL,
      content_markdown TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected')),
      review_token_hash TEXT UNIQUE,
      reject_reason TEXT,
      article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_submissions_status
      ON submissions(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS mail_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      to_addr TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_articles_status_updated
      ON articles(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_category
      ON articles(category_id);
    CREATE INDEX IF NOT EXISTS idx_events_year
      ON events(year);
  `);

  // Additive migration for archives created before figure plates existed.
  const articleColumns = db.prepare('PRAGMA table_info(articles)').all().map((column) => column.name);
  if (!articleColumns.includes('images')) {
    db.exec("ALTER TABLE articles ADD COLUMN images TEXT NOT NULL DEFAULT '[]'");
  }
}

function seedAuthorization() {
  const stamp = nowIso();
  const insertPermission = db.prepare(`
    INSERT INTO permissions (code, description) VALUES (?, ?)
    ON CONFLICT(code) DO UPDATE SET description = excluded.description
  `);
  const upsertRole = db.prepare(`
    INSERT INTO roles (key, name, description, is_system, created_at, updated_at)
    VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      name = excluded.name, description = excluded.description, is_system = 1, updated_at = excluded.updated_at
  `);
  const clearRolePermissions = db.prepare('DELETE FROM role_permissions WHERE role_id = ?');
  const insertRolePermission = db.prepare(`
    INSERT INTO role_permissions (role_id, permission_code) VALUES (?, ?)
  `);
  const findRole = db.prepare('SELECT id FROM roles WHERE key = ?');

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const [code, description] of PERMISSION_DEFINITIONS) insertPermission.run(code, description);
    for (const role of ROLE_DEFINITIONS) {
      upsertRole.run(role.key, role.name, role.description, stamp, stamp);
      const row = findRole.get(role.key);
      if (!row) throw new Error(`Unable to seed role: ${role.key}`);
      clearRolePermissions.run(row.id);
      for (const permission of role.permissions) insertRolePermission.run(row.id, permission);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function seedDatabase() {
  const marker = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('seeded');
  if (marker) return;

  const stamp = nowIso();
  const insertCategory = db.prepare(`
    INSERT INTO categories (slug, name_en, name_zh, description_en, description_zh, accent, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertArticle = db.prepare(`
    INSERT INTO articles (
      slug, category_id, title_en, title_zh, subtitle_en, subtitle_zh,
      content_en, content_zh, tags_en, tags_zh, cover_image, "references", images,
      status, featured, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertEvent = db.prepare(`
    INSERT INTO events (
      year, label_en, label_zh, title_en, title_zh, description_en, description_zh,
      article_id, featured, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');

  db.exec('BEGIN IMMEDIATE');
  try {
    const categoryIds = new Map();
    for (const category of categories) {
      const result = insertCategory.run(
        category.slug,
        category.name_en,
        category.name_zh,
        category.description_en,
        category.description_zh,
        category.accent,
        category.position,
        stamp,
        stamp,
      );
      categoryIds.set(category.slug, Number(result.lastInsertRowid));
    }

    const articleIds = new Map();
    for (const article of articles) {
      const categoryId = categoryIds.get(article.category_slug);
      if (!categoryId) throw new Error(`Unknown category in seed: ${article.category_slug}`);
      const result = insertArticle.run(
        article.slug,
        categoryId,
        article.title_en,
        article.title_zh,
        article.subtitle_en,
        article.subtitle_zh,
        article.content_en,
        article.content_zh,
        JSON.stringify(article.tags_en || []),
        JSON.stringify(article.tags_zh || []),
        article.cover_image || '',
        JSON.stringify(article.references || []),
        JSON.stringify(article.images || []),
        article.status || 'published',
        article.featured ? 1 : 0,
        article.created_at || stamp,
        article.updated_at || stamp,
      );
      articleIds.set(article.slug, Number(result.lastInsertRowid));
    }

    for (const event of events) {
      insertEvent.run(
        event.year ?? null,
        event.label_en || String(event.year ?? ''),
        event.label_zh || String(event.year ?? ''),
        event.title_en,
        event.title_zh,
        event.description_en,
        event.description_zh,
        event.article_slug ? articleIds.get(event.article_slug) ?? null : null,
        event.featured ? 1 : 0,
        stamp,
        stamp,
      );
    }

    for (const [key, value] of settings) insertSetting.run(key, String(value));
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('seeded', stamp);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

ensureSchema();
seedAuthorization();
seedDatabase();

export const articleSelect = `
  SELECT a.*, c.slug AS category_slug, c.name_en AS category_name_en, c.name_zh AS category_name_zh,
         c.accent AS category_accent
  FROM articles a
  JOIN categories c ON c.id = a.category_id
`;
