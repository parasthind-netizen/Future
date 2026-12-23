import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const FILES = path.join(config.dataDir, 'files');
fs.mkdirSync(FILES, { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, 'vision.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  -- gender: female, male, none (prefer not to say), or '' when never asked.
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    gender TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS codes (
    id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    gender TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS codes_email ON codes(email, created_at);
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS drafts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, year INTEGER NOT NULL,
    visions TEXT NOT NULL, style TEXT NOT NULL DEFAULT 'minimal', updated_at INTEGER NOT NULL,
    look TEXT NOT NULL DEFAULT '', frame TEXT NOT NULL DEFAULT 'minimal',
    PRIMARY KEY (user_id, year)
  );
  CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year INTEGER NOT NULL, name TEXT NOT NULL, visions TEXT NOT NULL, style TEXT NOT NULL,
    look TEXT NOT NULL DEFAULT '', frame TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, error TEXT,
    saved INTEGER NOT NULL DEFAULT 0, share_token TEXT UNIQUE, created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS cards_user ON cards(user_id, created_at);
  -- One running card per person, enforced by the database.
  CREATE UNIQUE INDEX IF NOT EXISTS cards_one_running ON cards(user_id) WHERE status = 'generating';
  CREATE TABLE IF NOT EXISTS tiles (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, hash TEXT NOT NULL,
    file TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, hash)
  );
  CREATE TABLE IF NOT EXISTS image_usage (user_id TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS usage_time ON image_usage(created_at);
  -- Settings changed in the admin panel: one JSON value per group (mail, templates, look, theme, signup).
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
`);

// Columns added after the first release; a database made earlier gets them here.
function addColumn(table, column, ddl) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}
addColumn('drafts', 'look', "TEXT NOT NULL DEFAULT ''");
addColumn('drafts', 'frame', "TEXT NOT NULL DEFAULT 'minimal'");
addColumn('cards', 'look', "TEXT NOT NULL DEFAULT ''");
addColumn('cards', 'frame', "TEXT NOT NULL DEFAULT ''");
addColumn('users', 'gender', "TEXT NOT NULL DEFAULT ''");
addColumn('codes', 'gender', "TEXT NOT NULL DEFAULT ''");

export const get = (sql, ...args) => db.prepare(sql).get(...args);
export const all = (sql, ...args) => db.prepare(sql).all(...args);
export const run = (sql, ...args) => db.prepare(sql).run(...args);

export function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Names are server-made ids, never anything a visitor typed.
export const filePath = (name) => path.join(FILES, name);
export const removeFiles = (...names) => { for (const n of names) fs.rmSync(filePath(n), { force: true }); };
