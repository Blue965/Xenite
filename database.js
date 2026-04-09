/**
 * backend/models/database.js
 * SQLite schema + helper methods
 */
const Database = require('better-sqlite3');
const path     = require('path');
const crypto   = require('crypto');

const DB_PATH = path.join(__dirname, '..', '..', 'data', 'botforge.db');

// Ensure data dir exists
const fs = require('fs');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

// ── Encryption helpers ────────────────────────────────────
const ALGO = 'aes-256-cbc';
const KEY  = Buffer.from(
  (process.env.ENCRYPTION_KEY || 'botforge_default_key_32_chars!!').padEnd(32).slice(0, 32)
);

function encrypt(text) {
  if (!text) return null;
  const iv     = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGO, KEY, iv);
  const enc    = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return iv.toString('hex') + ':' + enc.toString('hex');
}

function decrypt(data) {
  if (!data) return null;
  try {
    const [ivHex, encHex] = data.split(':');
    const iv     = Buffer.from(ivHex, 'hex');
    const enc    = Buffer.from(encHex, 'hex');
    const dec    = crypto.createDecipheriv(ALGO, KEY, iv);
    return Buffer.concat([dec.update(enc), dec.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ── Schema ────────────────────────────────────────────────
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    discord_id    TEXT UNIQUE NOT NULL,
    username      TEXT NOT NULL,
    discriminator TEXT,
    avatar        TEXT,
    email         TEXT,
    access_token  TEXT,
    refresh_token TEXT,
    created_at    INTEGER DEFAULT (unixepoch()),
    last_login    INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS bots (
    id           TEXT PRIMARY KEY,
    owner_id     TEXT NOT NULL,
    name         TEXT NOT NULL,
    avatar       TEXT,
    token_enc    TEXT NOT NULL,
    client_id    TEXT,
    status       TEXT DEFAULT 'offline',
    modules      TEXT DEFAULT '[]',
    config       TEXT DEFAULT '{}',
    created_at   INTEGER DEFAULT (unixepoch()),
    updated_at   INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (owner_id) REFERENCES users(discord_id) ON DELETE CASCADE
  );
`);

// ── Prepared statements ────────────────────────────────────
const stmts = {
  upsertUser: db.prepare(`
    INSERT INTO users (id, discord_id, username, discriminator, avatar, email, access_token, refresh_token, last_login)
    VALUES (@id, @discord_id, @username, @discriminator, @avatar, @email, @access_token, @refresh_token, unixepoch())
    ON CONFLICT(discord_id) DO UPDATE SET
      username=excluded.username, discriminator=excluded.discriminator,
      avatar=excluded.avatar, email=excluded.email,
      access_token=excluded.access_token, refresh_token=excluded.refresh_token,
      last_login=unixepoch()
  `),

  getUserById: db.prepare(`SELECT * FROM users WHERE discord_id = ?`),

  getBotsByOwner: db.prepare(`
    SELECT id, owner_id, name, avatar, client_id, status, modules, config, created_at, updated_at
    FROM bots WHERE owner_id = ? ORDER BY created_at DESC
  `),

  getBotById: db.prepare(`SELECT * FROM bots WHERE id = ? AND owner_id = ?`),

  insertBot: db.prepare(`
    INSERT INTO bots (id, owner_id, name, avatar, token_enc, client_id, status, modules, config)
    VALUES (@id, @owner_id, @name, @avatar, @token_enc, @client_id, @status, @modules, @config)
  `),

  updateBotModules: db.prepare(`
    UPDATE bots SET modules = @modules, config = @config, updated_at = unixepoch()
    WHERE id = @id AND owner_id = @owner_id
  `),

  updateBotStatus: db.prepare(`
    UPDATE bots SET status = @status, updated_at = unixepoch()
    WHERE id = @id
  `),

  deleteBot: db.prepare(`DELETE FROM bots WHERE id = ? AND owner_id = ?`),
};

// ── User model ─────────────────────────────────────────────
const User = {
  upsert(profile, tokens) {
    const id = crypto.randomUUID();
    stmts.upsertUser.run({
      id,
      discord_id:    profile.id,
      username:      profile.username,
      discriminator: profile.discriminator || '0',
      avatar:        profile.avatar,
      email:         profile.email || null,
      access_token:  encrypt(tokens.accessToken),
      refresh_token: encrypt(tokens.refreshToken || ''),
    });
    return stmts.getUserById.get(profile.id);
  },
  findById(discordId) {
    return stmts.getUserById.get(discordId);
  },
};

// ── Bot model ──────────────────────────────────────────────
const Bot = {
  create({ ownerId, name, avatar, token, clientId }) {
    const id = crypto.randomUUID();
    stmts.insertBot.run({
      id,
      owner_id:  ownerId,
      name,
      avatar:    avatar || null,
      token_enc: encrypt(token),
      client_id: clientId || null,
      status:    'offline',
      modules:   '[]',
      config:    '{}',
    });
    return { id, name, status: 'offline', modules: [], config: {} };
  },

  findAllByOwner(ownerId) {
    const rows = stmts.getBotsByOwner.all(ownerId);
    return rows.map(r => ({
      ...r,
      modules: JSON.parse(r.modules || '[]'),
      config:  JSON.parse(r.config  || '{}'),
    }));
  },

  findOne(id, ownerId) {
    const row = stmts.getBotById.get(id, ownerId);
    if (!row) return null;
    return {
      ...row,
      token:   decrypt(row.token_enc),
      modules: JSON.parse(row.modules || '[]'),
      config:  JSON.parse(row.config  || '{}'),
    };
  },

  updateModules(id, ownerId, modules, config) {
    stmts.updateBotModules.run({
      id, owner_id: ownerId,
      modules: JSON.stringify(modules),
      config:  JSON.stringify(config),
    });
  },

  updateStatus(id, status) {
    stmts.updateBotStatus.run({ id, status });
  },

  delete(id, ownerId) {
    stmts.deleteBot.run(id, ownerId);
  },
};

module.exports = { db, User, Bot, encrypt, decrypt };
