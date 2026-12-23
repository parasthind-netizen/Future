// Settings an admin changes from the site itself (email, templates, theme). Stored as JSON, one row per group.
import { get, run } from './db.js';

const cache = new Map();
const listeners = new Map();

/** The saved value for a group, or undefined when nothing has been saved yet. */
export function loadSetting(key) {
  if (!cache.has(key)) {
    const row = get('SELECT value FROM settings WHERE key = ?', key);
    cache.set(key, row ? JSON.parse(row.value) : undefined);
  }
  return cache.get(key);
}

export function saveSetting(key, value) {
  run(
    'INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    key, JSON.stringify(value), Date.now(),
  );
  cache.set(key, value);
  for (const fn of listeners.get(key) ?? []) fn(value);
}

/** Runs fn whenever the group is saved, so caches built from it can be dropped. */
export function onSetting(key, fn) {
  listeners.set(key, [...(listeners.get(key) ?? []), fn]);
}
