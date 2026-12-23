import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { config } from './config.js';
import { all, db, filePath, get, removeFiles, run, transaction } from './db.js';
import { newId } from './auth.js';
import { assertImagesReady, makeTile } from './images.js';
import { composePdf, composePng, toPreview } from './compose.js';
import { UserError } from './errors.js';
import { notify } from './mail.js';
import { askGender, pictureGender } from './people.js';
import { currentTheme } from './theme.js';
import { requireComplete, requireLook } from './visions.js';

const DAY = 86_400_000;
const CONCURRENT_IMAGES = 3;
const TILES_KEPT = 36;

/**
 * One key per vision. Identical visions still get separate pictures, and a
 * change of picture maker starts afresh so one card never mixes two looks.
 * A change of gender makes new pictures too; without one, keys stay as they were.
 */
function tileKeys(visions, style, look, gender) {
  const seen = new Map();
  return visions.map(({ title, detail }) => {
    const text = JSON.stringify([title, detail, style, config.images.provider, ...(style === 'custom' ? [look] : []), ...(gender ? [`person:${gender}`] : [])]);
    const copy = seen.get(text) ?? 0;
    seen.set(text, copy + 1);
    return crypto.createHash('sha256').update(`${copy}${text}`).digest('hex');
  });
}

export const cardFiles = (id) => [`card-${id}.png`, `card-${id}.webp`, `card-${id}.pdf`];
/** The card around the pictures: the style's own, or the frame chosen to go with a custom look. */
const frameOf = ({ style, frame }) => (style === 'custom' ? frame : style);
const findTile = (userId, key) => get('SELECT file FROM tiles WHERE user_id = ? AND hash = ?', userId, key);
/** Marks the card failed and, if email is on, tells the person why (they may have left the page). */
function fail(id, user, message) {
  run("UPDATE cards SET status = 'failed', error = ? WHERE id = ?", message, id);
  notify('card_failed', user, { reason: message });
}

// A restart ends any work in progress; pictures already made are kept for the retry.
run(
  "UPDATE cards SET status = 'failed', error = ? WHERE status = 'generating'",
  'Something interrupted your card. Please try again; finished pictures are kept.',
);

/**
 * Starts a card and returns its id straight away. Pictures are reused when a
 * vision and style haven't changed, so edits and retries only pay for new ones.
 */
export function startCard(user, draft, fresh = []) {
  requireComplete(draft.visions);
  requireLook(draft.style, draft.look);
  if (!user.name) throw new UserError(400, 'Please add the name you want on your card.', { field: 'name' });
  if (askGender() && !user.gender) throw new UserError(400, 'Please choose Female, Male or Prefer not to say, so pictures of you match.', { field: 'gender' });
  assertImagesReady();

  const gender = pictureGender(user);
  const keys = tileKeys(draft.visions, draft.style, draft.look, gender);
  const id = newId();
  const now = Date.now();
  const { reserved, oldFiles } = transaction(() => {
    if (get("SELECT 1 FROM cards WHERE user_id = ? AND status = 'generating'", user.id)) {
      throw new UserError(409, 'Your card is already being made.', { running: true });
    }
    const repaint = new Set(fresh.map((i) => keys[i]));
    const needed = keys.filter((k) => repaint.has(k) || !findTile(user.id, k)).length;
    const since = now - DAY;
    const mine = get('SELECT COUNT(*) n FROM image_usage WHERE user_id = ? AND created_at > ?', user.id, since).n;
    const site = get('SELECT COUNT(*) n FROM image_usage WHERE created_at > ?', since).n;
    if (needed && mine + needed > config.images.userPerDay) {
      throw new UserError(429, "You've reached today's limit for new pictures. Your visions are saved, so please come back tomorrow.");
    }
    if (needed && site + needed > config.images.sitePerDay) {
      throw new UserError(429, "We've reached today's limit for new cards. Your visions are saved, so please come back tomorrow.");
    }

    const oldFiles = [];
    for (const key of repaint) {
      const tile = findTile(user.id, key);
      if (!tile) continue;
      oldFiles.push(tile.file);
      run('DELETE FROM tiles WHERE user_id = ? AND hash = ?', user.id, key);
    }
    run("DELETE FROM cards WHERE user_id = ? AND status = 'failed'", user.id);
    run('DELETE FROM image_usage WHERE created_at < ?', now - 2 * DAY);
    const reserve = db.prepare('INSERT INTO image_usage VALUES (?,?)');
    const reserved = Array.from({ length: needed }, () => reserve.run(user.id, now).lastInsertRowid);
    run(
      "INSERT INTO cards (id, user_id, year, name, visions, style, look, frame, status, created_at) VALUES (?,?,?,?,?,?,?,?,'generating',?)",
      id, user.id, config.year, user.name, JSON.stringify(draft.visions), draft.style, draft.look, frameOf(draft), now,
    );
    return { reserved, oldFiles };
  });
  removeFiles(...oldFiles);
  buildCard({ id, user, visions: draft.visions, style: draft.style, look: draft.look, gender, frame: frameOf(draft), keys, reserved }).catch((err) => {
    console.error(`Card ${id} failed:`, err);
    fail(id, user, "We couldn't finish your card this time. Please try again; finished pictures are kept.");
  });
  return id;
}

async function buildCard({ id, user, visions, style, look, gender, frame, keys, reserved }) {
  const blocked = [];
  let fatal = null;
  const queue = keys.map((key, i) => ({ key, vision: visions[i] })).filter(({ key }) => !findTile(user.id, key));
  let done = keys.length - queue.length;
  run('UPDATE cards SET done = ? WHERE id = ?', done, id);

  async function worker() {
    while (queue.length && !fatal) {
      const { key, vision } = queue.shift();
      try {
        const image = await makeTile(vision, style, look, gender);
        const file = `tile-${newId()}.webp`;
        await fs.writeFile(filePath(file), image);
        run('INSERT INTO tiles VALUES (?,?,?,?)', user.id, key, file, Date.now());
        reserved.pop();
        run('UPDATE cards SET done = ? WHERE id = ?', ++done, id);
      } catch (err) {
        // Visions are private, so only the reason is logged.
        console.error(`Card ${id}: one picture failed (${err.kind || 'error'}): ${err.message}`);
        if (err.kind === 'blocked') blocked.push(vision.title);
        else fatal = err;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENT_IMAGES }, worker));
  // Only finished pictures count towards the daily limits.
  for (const rowid of reserved) run('DELETE FROM image_usage WHERE rowid = ?', rowid);

  if (fatal) {
    return fail(id, user, fatal.kind === 'setup'
      ? "The picture service isn't working properly right now. We've kept your visions and any finished pictures, so please try again later."
      : 'The picture service is busy right now. Please try again in a moment; finished pictures are kept.');
  }
  if (blocked.length) {
    if (style === 'custom' && blocked.length === keys.length) {
      return fail(id, user, 'The picture service refused every picture, so the style you described is probably the problem. Please describe the look differently and try again.');
    }
    const list = blocked.map((t) => `“${t}”`).join(', ');
    return fail(id, user, `The picture service couldn't picture ${list}. Please reword ${blocked.length > 1 ? 'them' : 'it'} and try again; your other pictures are ready.`);
  }

  const tiles = await Promise.all(keys.map((k) => fs.readFile(filePath(findTile(user.id, k).file))));
  const { name, year } = get('SELECT name, year FROM cards WHERE id = ?', id);
  const card = { name, year, style: frame, fonts: currentTheme().fonts, titles: visions.map((v) => v.title), tiles };
  const png = await composePng(card);
  const outputs = [png, await toPreview(png), await composePdf(card)];
  await Promise.all(cardFiles(id).map((file, i) => fs.writeFile(filePath(file), outputs[i])));

  const stale = transaction(() => {
    const old = all('SELECT id FROM cards WHERE user_id = ? AND saved = 0 AND id <> ?', user.id, id);
    for (const c of old) run('DELETE FROM cards WHERE id = ?', c.id);
    run("UPDATE cards SET status = 'ready' WHERE id = ?", id);
    const extra = all('SELECT hash, file FROM tiles WHERE user_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?', user.id, TILES_KEPT)
      .filter((t) => !keys.includes(t.hash));
    for (const t of extra) run('DELETE FROM tiles WHERE user_id = ? AND hash = ?', user.id, t.hash);
    return [...old.flatMap((c) => cardFiles(c.id)), ...extra.map((t) => t.file)];
  });
  removeFiles(...stale);
  notify('card_ready', user, { card_url: `${config.baseUrl}/card/${id}` });
}

export function ownCard(user, id) {
  const card = get('SELECT * FROM cards WHERE id = ? AND user_id = ?', id, user.id);
  if (!card) throw new UserError(404, "We couldn't find that card.");
  return card;
}

export function readyCard(user, id) {
  const card = ownCard(user, id);
  if (card.status !== 'ready') throw new UserError(409, "That card isn't finished yet.");
  return card;
}

export function deleteCard(card) {
  if (card.status === 'generating') throw new UserError(409, 'Please wait until this card has finished.');
  run('DELETE FROM cards WHERE id = ?', card.id);
  removeFiles(...cardFiles(card.id));
}

export function deleteAccount(user) {
  const cards = all('SELECT id, status FROM cards WHERE user_id = ?', user.id);
  if (cards.some((c) => c.status === 'generating')) {
    throw new UserError(409, 'A card is still being made. Please wait for it to finish, then try again.');
  }
  const tiles = all('SELECT file FROM tiles WHERE user_id = ?', user.id);
  transaction(() => {
    run('DELETE FROM codes WHERE email = ?', user.email);
    run('DELETE FROM users WHERE id = ?', user.id);
  });
  removeFiles(...cards.flatMap((c) => cardFiles(c.id)), ...tiles.map((t) => t.file));
}
