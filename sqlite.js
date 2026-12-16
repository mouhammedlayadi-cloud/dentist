'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const {
  getDefaultSiteConfig,
  getDefaultSections,
  getDefaultServices,
  getDefaultMedia,
  normalizeSiteConfig,
} = require('../defaults');
const { sha256, hashPassword, verifyPassword, generateSessionTokens } = require('../security');
const { getAlgiersNow, addDaysToIso } = require('../validation');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'clinic.db');
const UPLOADS_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');
const DUMMY_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

function safeJsonParse(str, fallback) {
  if (typeof str !== 'string') return str ?? fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

function mapServiceRow(row) {
  if (!row) return null;
  return {
    ...row,
    tags_ar: safeJsonParse(row.tags_ar, []),
    tags_fr: safeJsonParse(row.tags_fr, []),
    tags_en: safeJsonParse(row.tags_en, []),
    is_visible: Boolean(row.is_visible),
  };
}

function mapMediaRow(row) {
  if (!row) return null;
  return { ...row, is_visible: Boolean(row.is_visible) };
}

function mapPageRow(row) {
  if (!row) return null;
  return {
    ...row,
    show_in_nav: Boolean(row.show_in_nav),
    show_in_footer: Boolean(row.show_in_footer),
    is_published: Boolean(row.is_published),
  };
}

function mapSectionRow(row) {
  if (!row) return null;
  return {
    ...row,
    is_visible: Boolean(row.is_visible),
    draft_is_visible: Boolean(row.draft_is_visible),
  };
}

function createSqliteStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const db = new Database(DB_PATH);
  try {
    fs.chmodSync(DB_PATH, 0o600);
  } catch (_) { /* ignore */ }

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      csrf_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      service TEXT NOT NULL,
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      note TEXT,
      lang TEXT NOT NULL DEFAULT 'ar',
      consent_given INTEGER NOT NULL CHECK (consent_given = 1),
      consent_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'no_answer', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_appointments_schedule ON appointments(appointment_date, appointment_time);
    CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
    CREATE INDEX IF NOT EXISTS idx_appointments_created ON appointments(created_at DESC);

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sent', 'preview', 'failed')),
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS site_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      draft_json TEXT NOT NULL,
      published_json TEXT NOT NULL,
      has_draft_changes INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      published_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_sections (
      key TEXT PRIMARY KEY,
      label_ar TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      is_visible INTEGER NOT NULL DEFAULT 1,
      draft_sort_order INTEGER NOT NULL,
      draft_is_visible INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      icon TEXT NOT NULL DEFAULT 'tooth',
      title_ar TEXT NOT NULL,
      title_fr TEXT NOT NULL DEFAULT '',
      title_en TEXT NOT NULL DEFAULT '',
      desc_ar TEXT NOT NULL DEFAULT '',
      desc_fr TEXT NOT NULL DEFAULT '',
      desc_en TEXT NOT NULL DEFAULT '',
      tags_ar TEXT NOT NULL DEFAULT '[]',
      tags_fr TEXT NOT NULL DEFAULT '[]',
      tags_en TEXT NOT NULL DEFAULT '[]',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_visible INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
      usage TEXT NOT NULL DEFAULT 'gallery' CHECK (usage IN ('gallery', 'doctor', 'logo', 'favicon', 'video', 'general')),
      title_ar TEXT NOT NULL DEFAULT '',
      title_fr TEXT NOT NULL DEFAULT '',
      title_en TEXT NOT NULL DEFAULT '',
      alt_ar TEXT NOT NULL DEFAULT '',
      alt_fr TEXT NOT NULL DEFAULT '',
      alt_en TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      storage_path TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      width INTEGER,
      height INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title_ar TEXT NOT NULL,
      title_fr TEXT NOT NULL DEFAULT '',
      title_en TEXT NOT NULL DEFAULT '',
      excerpt_ar TEXT NOT NULL DEFAULT '',
      excerpt_fr TEXT NOT NULL DEFAULT '',
      excerpt_en TEXT NOT NULL DEFAULT '',
      body_ar TEXT NOT NULL DEFAULT '',
      body_fr TEXT NOT NULL DEFAULT '',
      body_en TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT '',
      show_in_nav INTEGER NOT NULL DEFAULT 0,
      show_in_footer INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_stats (
      stat_date TEXT NOT NULL,
      path TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (stat_date, path)
    );
  `);

  // Safe migration: add `lang` column to existing appointments table if absent
  const cols = db.prepare('PRAGMA table_info(appointments)').all().map((c) => c.name);
  if (!cols.includes('lang')) {
    db.exec("ALTER TABLE appointments ADD COLUMN lang TEXT NOT NULL DEFAULT 'ar'");
  }

  // No hardcoded admin credentials — if users table is empty on a fresh local DB,
  // /admin presents a one-time atomic setup screen (POST /api/admin/setup).
  const createFirstAdminTx = db.transaction((username, passwordHash) => {
    if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c > 0) return null;
    const info = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, passwordHash);
    return { id: Number(info.lastInsertRowid), username, role: 'admin' };
  });

  // Seed initial CMS content once
  if (db.prepare('SELECT COUNT(*) AS c FROM site_config WHERE id = 1').get().c === 0) {
    const def = JSON.stringify(getDefaultSiteConfig());
    db.prepare('INSERT INTO site_config (id, draft_json, published_json, has_draft_changes) VALUES (1, ?, ?, 0)').run(def, def);

    const insSec = db.prepare(
      'INSERT OR IGNORE INTO site_sections (key, label_ar, sort_order, is_visible, draft_sort_order, draft_is_visible) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const s of getDefaultSections()) {
      insSec.run(s.key, s.label_ar, s.sort_order, s.is_visible ? 1 : 0, s.sort_order, s.is_visible ? 1 : 0);
    }

    const insSvc = db.prepare(
      `INSERT OR IGNORE INTO services (slug, icon, title_ar, title_fr, title_en, desc_ar, desc_fr, desc_en, tags_ar, tags_fr, tags_en, image_url, sort_order, is_visible, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const sv of getDefaultServices()) {
      insSvc.run(
        sv.slug, sv.icon, sv.title_ar, sv.title_fr, sv.title_en,
        sv.desc_ar, sv.desc_fr, sv.desc_en,
        JSON.stringify(sv.tags_ar), JSON.stringify(sv.tags_fr), JSON.stringify(sv.tags_en),
        sv.image_url, sv.sort_order, sv.is_visible ? 1 : 0, sv.status
      );
    }

    const insMed = db.prepare(
      `INSERT INTO media_assets (kind, usage, title_ar, title_fr, title_en, alt_ar, alt_fr, alt_en, url, storage_path, mime_type, size_bytes, sort_order, is_visible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of getDefaultMedia()) {
      insMed.run(
        m.kind, m.usage, m.title_ar, m.title_fr, m.title_en,
        m.alt_ar, m.alt_fr, m.alt_en, m.url, m.storage_path,
        m.mime_type, m.size_bytes, m.sort_order, m.is_visible ? 1 : 0
      );
    }
  }

  return {
    driver: 'sqlite',
    authMode: 'local',
    uploadsDir: UPLOADS_DIR,

    close() {
      try { db.close(); } catch (_) { /* ignore */ }
    },

    // --- Auth & Sessions ---
    async needsAdminSetup() {
      return db.prepare('SELECT COUNT(*) AS c FROM users').get().c === 0;
    },

    async createInitialAdmin(username, password) {
      return createFirstAdminTx.immediate(username, hashPassword(password));
    },

    async authenticateAdmin(identifier, password) {
      const user = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE').get(identifier);
      const ok = user ? verifyPassword(password, user.password_hash) : (verifyPassword(password, DUMMY_HASH), false);
      if (!user || !ok) return null;
      return { id: user.id, username: user.username, role: 'admin' };
    },

    async createSession(user) {
      const { token, csrfToken, expiresAt } = generateSessionTokens();
      db.prepare('INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)').run(
        sha256(token), user.id, csrfToken, expiresAt
      );
      return { token, csrfToken, expiresAt };
    },

    async getSessionByToken(token) {
      const row = db.prepare(
        `SELECT s.id, s.user_id, s.csrf_token, s.expires_at, u.username
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      ).get(sha256(token));
      if (!row) return null;
      if (Date.now() > row.expires_at) {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
        return null;
      }
      return { ...row, role: 'admin' };
    },

    async destroySessionByToken(token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    },

    async pruneExpiredSessions() {
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    },

    async changeAdminPassword(session, currentPassword, newPassword) {
      const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(session.user_id);
      if (!user || !verifyPassword(currentPassword, user.password_hash)) {
        return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
      }
      db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
        hashPassword(newPassword), user.id
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(user.id, session.id);
      return { ok: true };
    },

    // --- Site Config & Sections ---
    async getSiteConfigRow() {
      const row = db.prepare('SELECT * FROM site_config WHERE id = 1').get();
      return {
        draft: normalizeSiteConfig(safeJsonParse(row?.draft_json, {})),
        published: normalizeSiteConfig(safeJsonParse(row?.published_json, {})),
        has_draft_changes: Boolean(row?.has_draft_changes),
        updated_at: row?.updated_at || new Date().toISOString(),
        published_at: row?.published_at || new Date().toISOString(),
      };
    },

    async saveSiteDraft(draftConfig, sectionsDraft) {
      const clean = normalizeSiteConfig(draftConfig);
      db.prepare("UPDATE site_config SET draft_json = ?, has_draft_changes = 1, updated_at = datetime('now') WHERE id = 1").run(
        JSON.stringify(clean)
      );
      if (Array.isArray(sectionsDraft)) {
        const upd = db.prepare('UPDATE site_sections SET draft_sort_order = ?, draft_is_visible = ? WHERE key = ?');
        for (const s of sectionsDraft) {
          upd.run(Number(s.sort_order) || 1, s.is_visible ? 1 : 0, String(s.key));
        }
      }
      return this.getSiteConfigRow();
    },

    async publishSite({ promoteDraftServices = false, promoteDraftPages = false } = {}) {
      const row = await this.getSiteConfigRow();
      const json = JSON.stringify(row.draft);
      db.prepare(
        "UPDATE site_config SET published_json = ?, has_draft_changes = 0, published_at = datetime('now'), updated_at = datetime('now') WHERE id = 1"
      ).run(json);
      db.exec('UPDATE site_sections SET sort_order = draft_sort_order, is_visible = draft_is_visible');
      if (promoteDraftServices) {
        db.exec("UPDATE services SET status = 'published', updated_at = datetime('now') WHERE status = 'draft'");
      }
      if (promoteDraftPages) {
        db.exec("UPDATE pages SET is_published = 1, updated_at = datetime('now') WHERE is_published = 0");
      }
      return this.getSiteConfigRow();
    },

    async discardSiteDraft() {
      const row = await this.getSiteConfigRow();
      db.prepare("UPDATE site_config SET draft_json = ?, has_draft_changes = 0, updated_at = datetime('now') WHERE id = 1").run(
        JSON.stringify(row.published)
      );
      db.exec('UPDATE site_sections SET draft_sort_order = sort_order, draft_is_visible = is_visible');
      return this.getSiteConfigRow();
    },

    async listSections() {
      return db.prepare('SELECT * FROM site_sections ORDER BY draft_sort_order ASC').all().map(mapSectionRow);
    },

    async getPublicBundle({ preview = false } = {}) {
      const cfg = await this.getSiteConfigRow();
      const config = preview ? cfg.draft : cfg.published;
      const sectionsRaw = db.prepare(
        preview ? 'SELECT * FROM site_sections ORDER BY draft_sort_order ASC' : 'SELECT * FROM site_sections ORDER BY sort_order ASC'
      ).all().map(mapSectionRow);
      const sections = sectionsRaw.map((s) => ({
        key: s.key,
        label_ar: s.label_ar,
        sort_order: preview ? s.draft_sort_order : s.sort_order,
        is_visible: preview ? s.draft_is_visible : s.is_visible,
      }));
      const services = db.prepare(
        preview
          ? 'SELECT * FROM services WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC'
          : "SELECT * FROM services WHERE is_visible = 1 AND status = 'published' ORDER BY sort_order ASC, id ASC"
      ).all().map(mapServiceRow);
      const media = db.prepare(
        'SELECT * FROM media_assets WHERE is_visible = 1 ORDER BY sort_order ASC, id DESC'
      ).all().map(mapMediaRow);
      const pages = db.prepare(
        preview
          ? 'SELECT * FROM pages ORDER BY sort_order ASC, id ASC'
          : 'SELECT * FROM pages WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
      ).all().map(mapPageRow);
      return { config, sections, services, media, pages, meta: { updated_at: cfg.updated_at, published_at: cfg.published_at } };
    },

    // --- Services CRUD ---
    async listServices() {
      return db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all().map(mapServiceRow);
    },
    async createService(data) {
      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM services').get().m;
      const res = db.prepare(
        `INSERT INTO services (slug, icon, title_ar, title_fr, title_en, desc_ar, desc_fr, desc_en, tags_ar, tags_fr, tags_en, image_url, sort_order, is_visible, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        data.slug, data.icon, data.title_ar, data.title_fr, data.title_en,
        data.desc_ar, data.desc_fr, data.desc_en,
        JSON.stringify(data.tags_ar || []), JSON.stringify(data.tags_fr || []), JSON.stringify(data.tags_en || []),
        data.image_url || '', data.sort_order ?? maxOrder + 1, data.is_visible ? 1 : 0, data.status || 'published'
      );
      return mapServiceRow(db.prepare('SELECT * FROM services WHERE id = ?').get(res.lastInsertRowid));
    },
    async updateService(id, data) {
      const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
      if (!existing) return null;
      db.prepare(
        `UPDATE services SET slug=?, icon=?, title_ar=?, title_fr=?, title_en=?, desc_ar=?, desc_fr=?, desc_en=?,
         tags_ar=?, tags_fr=?, tags_en=?, image_url=?, sort_order=?, is_visible=?, status=?, updated_at=datetime('now')
         WHERE id=?`
      ).run(
        data.slug ?? existing.slug,
        data.icon ?? existing.icon,
        data.title_ar ?? existing.title_ar,
        data.title_fr ?? existing.title_fr,
        data.title_en ?? existing.title_en,
        data.desc_ar ?? existing.desc_ar,
        data.desc_fr ?? existing.desc_fr,
        data.desc_en ?? existing.desc_en,
        JSON.stringify(data.tags_ar ?? safeJsonParse(existing.tags_ar, [])),
        JSON.stringify(data.tags_fr ?? safeJsonParse(existing.tags_fr, [])),
        JSON.stringify(data.tags_en ?? safeJsonParse(existing.tags_en, [])),
        data.image_url ?? existing.image_url,
        data.sort_order ?? existing.sort_order,
        data.is_visible === undefined ? existing.is_visible : (data.is_visible ? 1 : 0),
        data.status ?? existing.status,
        id
      );
      return mapServiceRow(db.prepare('SELECT * FROM services WHERE id = ?').get(id));
    },
    async deleteService(id) {
      return db.prepare('DELETE FROM services WHERE id = ?').run(id).changes > 0;
    },
    async reorderServices(ids) {
      const upd = db.prepare('UPDATE services SET sort_order = ? WHERE id = ?');
      ids.forEach((id, i) => upd.run(i + 1, Number(id)));
    },

    // --- Media CRUD ---
    async listMedia() {
      return db.prepare('SELECT * FROM media_assets ORDER BY sort_order ASC, id DESC').all().map(mapMediaRow);
    },
    async getMediaById(id) {
      return mapMediaRow(db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id));
    },
    async createMedia(data) {
      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM media_assets').get().m;
      const res = db.prepare(
        `INSERT INTO media_assets (kind, usage, title_ar, title_fr, title_en, alt_ar, alt_fr, alt_en, url, storage_path, mime_type, size_bytes, width, height, sort_order, is_visible)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        data.kind, data.usage || 'gallery', data.title_ar || '', data.title_fr || '', data.title_en || '',
        data.alt_ar || '', data.alt_fr || '', data.alt_en || '',
        data.url, data.storage_path || '', data.mime_type || 'image/jpeg',
        Number(data.size_bytes) || 0, data.width || null, data.height || null,
        data.sort_order ?? maxOrder + 1, data.is_visible === false ? 0 : 1
      );
      return mapMediaRow(db.prepare('SELECT * FROM media_assets WHERE id = ?').get(res.lastInsertRowid));
    },
    async updateMedia(id, data) {
      const existing = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id);
      if (!existing) return null;
      db.prepare(
        `UPDATE media_assets SET kind=?, usage=?, title_ar=?, title_fr=?, title_en=?, alt_ar=?, alt_fr=?, alt_en=?,
         url=?, storage_path=?, mime_type=?, size_bytes=?, width=?, height=?, sort_order=?, is_visible=?
         WHERE id=?`
      ).run(
        data.kind ?? existing.kind,
        data.usage ?? existing.usage,
        data.title_ar ?? existing.title_ar,
        data.title_fr ?? existing.title_fr,
        data.title_en ?? existing.title_en,
        data.alt_ar ?? existing.alt_ar,
        data.alt_fr ?? existing.alt_fr,
        data.alt_en ?? existing.alt_en,
        data.url ?? existing.url,
        data.storage_path ?? existing.storage_path,
        data.mime_type ?? existing.mime_type,
        data.size_bytes ?? existing.size_bytes,
        data.width === undefined ? existing.width : data.width,
        data.height === undefined ? existing.height : data.height,
        data.sort_order ?? existing.sort_order,
        data.is_visible === undefined ? existing.is_visible : (data.is_visible ? 1 : 0),
        id
      );
      return mapMediaRow(db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id));
    },
    async deleteMedia(id) {
      const row = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id);
      if (!row) return null;
      db.prepare('DELETE FROM media_assets WHERE id = ?').run(id);
      if (row.storage_path && !row.storage_path.includes('..')) {
        const fp = path.join(UPLOADS_DIR, path.basename(row.storage_path));
        if (fs.existsSync(fp)) {
          try { fs.unlinkSync(fp); } catch (_) { /* ignore */ }
        }
      }
      return mapMediaRow(row);
    },
    async saveUploadedFile(buffer, fileName) {
      const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '')}`;
      const fp = path.join(UPLOADS_DIR, safeName);
      fs.writeFileSync(fp, buffer);
      return { storage_path: safeName, url: `/uploads/${safeName}` };
    },
    async deleteStorageFile(storagePath) {
      if (!storagePath) return;
      const fp = path.join(UPLOADS_DIR, path.basename(storagePath));
      if (fs.existsSync(fp)) {
        try { fs.unlinkSync(fp); } catch (_) { /* ignore */ }
      }
    },

    // --- Pages CRUD ---
    async listPages() {
      return db.prepare('SELECT * FROM pages ORDER BY sort_order ASC, id ASC').all().map(mapPageRow);
    },
    async getPageBySlug(slug, { preview = false } = {}) {
      const row = preview
        ? db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug)
        : db.prepare('SELECT * FROM pages WHERE slug = ? AND is_published = 1').get(slug);
      return mapPageRow(row);
    },
    async createPage(data) {
      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM pages').get().m;
      const res = db.prepare(
        `INSERT INTO pages (slug, title_ar, title_fr, title_en, excerpt_ar, excerpt_fr, excerpt_en, body_ar, body_fr, body_en, cover_image_url, show_in_nav, show_in_footer, sort_order, is_published)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        data.slug, data.title_ar, data.title_fr, data.title_en,
        data.excerpt_ar, data.excerpt_fr, data.excerpt_en,
        data.body_ar, data.body_fr, data.body_en,
        data.cover_image_url || '',
        data.show_in_nav ? 1 : 0,
        data.show_in_footer === false ? 0 : 1,
        data.sort_order ?? maxOrder + 1,
        data.is_published ? 1 : 0
      );
      return mapPageRow(db.prepare('SELECT * FROM pages WHERE id = ?').get(res.lastInsertRowid));
    },
    async updatePage(id, data) {
      const existing = db.prepare('SELECT * FROM pages WHERE id = ?').get(id);
      if (!existing) return null;
      db.prepare(
        `UPDATE pages SET slug=?, title_ar=?, title_fr=?, title_en=?, excerpt_ar=?, excerpt_fr=?, excerpt_en=?,
         body_ar=?, body_fr=?, body_en=?, cover_image_url=?, show_in_nav=?, show_in_footer=?, sort_order=?, is_published=?, updated_at=datetime('now')
         WHERE id=?`
      ).run(
        data.slug ?? existing.slug,
        data.title_ar ?? existing.title_ar,
        data.title_fr ?? existing.title_fr,
        data.title_en ?? existing.title_en,
        data.excerpt_ar ?? existing.excerpt_ar,
        data.excerpt_fr ?? existing.excerpt_fr,
        data.excerpt_en ?? existing.excerpt_en,
        data.body_ar ?? existing.body_ar,
        data.body_fr ?? existing.body_fr,
        data.body_en ?? existing.body_en,
        data.cover_image_url ?? existing.cover_image_url,
        data.show_in_nav === undefined ? existing.show_in_nav : (data.show_in_nav ? 1 : 0),
        data.show_in_footer === undefined ? existing.show_in_footer : (data.show_in_footer ? 1 : 0),
        data.sort_order ?? existing.sort_order,
        data.is_published === undefined ? existing.is_published : (data.is_published ? 1 : 0),
        id
      );
      return mapPageRow(db.prepare('SELECT * FROM pages WHERE id = ?').get(id));
    },
    async deletePage(id) {
      return db.prepare('DELETE FROM pages WHERE id = ?').run(id).changes > 0;
    },
    async reorderPages(ids) {
      const upd = db.prepare('UPDATE pages SET sort_order = ? WHERE id = ?');
      ids.forEach((id, i) => upd.run(i + 1, Number(id)));
    },

    // --- Appointments & Emails ---
    async findDuplicateAppointment(phone, date, time) {
      return db.prepare(
        `SELECT id FROM appointments WHERE phone = ? AND appointment_date = ? AND appointment_time = ? AND status != 'cancelled' LIMIT 1`
      ).get(phone, date, time) || null;
    },
    async countRecentPendingByPhone(phone) {
      return db.prepare(
        `SELECT COUNT(*) AS count FROM appointments WHERE phone = ? AND status = 'new' AND created_at >= datetime('now', '-1 day')`
      ).get(phone).count;
    },
    async createAppointment(data) {
      const consentAt = new Date().toISOString();
      const res = db.prepare(
        `INSERT INTO appointments (first_name, last_name, phone, service, appointment_date, appointment_time, note, lang, consent_given, consent_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'new')`
      ).run(
        data.first_name, data.last_name, data.phone, data.service,
        data.appointment_date, data.appointment_time, data.note, data.lang || 'ar', consentAt
      );
      return { id: Number(res.lastInsertRowid), ...data, status: 'new', consent_at: consentAt };
    },
    async listAppointments({ status = 'all', q = '', date = '', sort = 'date_asc', validStatuses = [] } = {}) {
      const where = [];
      const params = [];
      if (status !== 'all' && validStatuses.includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (date) {
        where.push('appointment_date = ?');
        params.push(date);
      }
      if (q) {
        const like = `%${q.replace(/[%_]/g, '\\$&')}%`;
        const phoneLike = `%${q.replace(/\s+/g, '').replace(/[%_]/g, '\\$&')}%`;
        where.push(
          `(first_name LIKE ? ESCAPE '\\' OR last_name LIKE ? ESCAPE '\\' OR (first_name || ' ' || last_name) LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')`
        );
        params.push(like, like, like, phoneLike);
      }
      let orderBy = 'appointment_date ASC, appointment_time ASC, id DESC';
      if (sort === 'date_desc') orderBy = 'appointment_date DESC, appointment_time DESC, id DESC';
      else if (sort === 'created_desc') orderBy = 'created_at DESC, id DESC';

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db.prepare(`SELECT * FROM appointments ${whereSql} ORDER BY ${orderBy} LIMIT 500`).all(...params);
      const countRows = db.prepare('SELECT status, COUNT(*) AS count FROM appointments GROUP BY status').all();
      const counts = { all: 0, new: 0, confirmed: 0, no_answer: 0, cancelled: 0 };
      for (const r of countRows) {
        if (Object.prototype.hasOwnProperty.call(counts, r.status)) {
          counts[r.status] = r.count;
          counts.all += r.count;
        }
      }
      return { rows, counts };
    },
    async updateAppointmentStatus(id, status) {
      const res = db.prepare("UPDATE appointments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
      if (res.changes === 0) return null;
      return db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
    },
    async deleteAppointment(id) {
      return db.prepare('DELETE FROM appointments WHERE id = ?').run(id).changes > 0;
    },
    async logEmail(entry) {
      db.prepare(
        `INSERT INTO email_logs (appointment_id, recipient, subject, body_text, status, error_message) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(entry.appointment_id, entry.recipient, entry.subject, entry.body_text, entry.status, entry.error_message || null);
    },
    async listEmailLogs(limit = 30) {
      return db.prepare('SELECT * FROM email_logs ORDER BY id DESC LIMIT ?').all(limit);
    },

    // --- Analytics & Overview ---
    async recordPageView(pagePath) {
      const today = getAlgiersNow().dateStr;
      const cleanPath = String(pagePath || '/').slice(0, 120);
      db.prepare(
        `INSERT INTO daily_stats (stat_date, path, views) VALUES (?, ?, 1)
         ON CONFLICT(stat_date, path) DO UPDATE SET views = views + 1`
      ).run(today, cleanPath);
    },

    async getOverviewStats() {
      const today = getAlgiersNow().dateStr;
      const start7 = addDaysToIso(today, -6);
      const totalViews = db.prepare('SELECT COALESCE(SUM(views), 0) AS c FROM daily_stats').get().c;
      const todayViews = db.prepare('SELECT COALESCE(SUM(views), 0) AS c FROM daily_stats WHERE stat_date = ?').get(today).c;
      const viewsByDayRows = db.prepare(
        'SELECT stat_date, SUM(views) AS views FROM daily_stats WHERE stat_date >= ? GROUP BY stat_date ORDER BY stat_date ASC'
      ).all(start7);
      const apptByDayRows = db.prepare(
        "SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM appointments WHERE substr(created_at, 1, 10) >= ? GROUP BY d"
      ).all(start7);

      const viewsMap = new Map(viewsByDayRows.map((r) => [r.stat_date, r.views]));
      const apptMap = new Map(apptByDayRows.map((r) => [r.d, r.c]));
      const series = [];
      for (let i = -6; i <= 0; i++) {
        const d = addDaysToIso(today, i);
        series.push({ date: d, views: viewsMap.get(d) || 0, appointments: apptMap.get(d) || 0 });
      }

      const countRows = db.prepare('SELECT status, COUNT(*) AS count FROM appointments GROUP BY status').all();
      const apptCounts = { all: 0, new: 0, confirmed: 0, no_answer: 0, cancelled: 0 };
      for (const r of countRows) {
        if (Object.prototype.hasOwnProperty.call(apptCounts, r.status)) {
          apptCounts[r.status] = r.count;
          apptCounts.all += r.count;
        }
      }
      const todayAppts = db.prepare("SELECT COUNT(*) AS c FROM appointments WHERE appointment_date = ? AND status != 'cancelled'").get(today).c;
      const servicesCount = db.prepare("SELECT COUNT(*) AS c FROM services WHERE is_visible = 1 AND status = 'published'").get().c;
      const servicesTotal = db.prepare('SELECT COUNT(*) AS c FROM services').get().c;
      const mediaCount = db.prepare('SELECT COUNT(*) AS c FROM media_assets').get().c;
      const pagesPublished = db.prepare('SELECT COUNT(*) AS c FROM pages WHERE is_published = 1').get().c;
      const pagesTotal = db.prepare('SELECT COUNT(*) AS c FROM pages').get().c;
      const recentAppointments = db.prepare('SELECT * FROM appointments ORDER BY id DESC LIMIT 5').all();
      const cfg = await this.getSiteConfigRow();

      return {
        today,
        totalViews,
        todayViews,
        todayAppts,
        apptCounts,
        servicesCount,
        servicesTotal,
        mediaCount,
        pagesPublished,
        pagesTotal,
        hasDraftChanges: cfg.has_draft_changes,
        series,
        recentAppointments,
      };
    },
  };
}

module.exports = { createSqliteStore };
