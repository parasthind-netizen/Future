import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config, imagesReady, ROOT } from './config.js';
import { all, filePath, get, run } from './db.js';
import { cleanName, finishSignIn, loadUser, newId, requireUser, signOut, startSignIn } from './auth.js';
import { admin, isAdmin } from './admin.js';
import { cardFiles, deleteAccount, deleteCard, ownCard, readyCard, startCard } from './cards.js';
import { UserError } from './errors.js';
import { mailReady } from './mail.js';
import { askGender, cleanGender } from './people.js';
import { samplePreview } from './sample.js';
import { cleanTheme, currentTheme, pageBits, themeCss } from './theme.js';
import { ALL_STYLES, cleanDraft, cleanLook, COUNT, emptyDraft, STYLES, withNames } from './visions.js';

export const app = express();
const PUBLIC = path.join(ROOT, 'public');
app.set('trust proxy', config.trustProxy);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"], connectSrc: ["'self'"], frameSrc: ["'self'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"],
    },
  },
  strictTransportSecurity: config.production,
}));

const limit = (minutes, max) => rateLimit({
  windowMs: minutes * 60_000,
  limit: max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'That was a lot of requests at once. Please wait a few minutes and try again.' }),
});

/* ---------- API ---------- */

const api = express.Router();
api.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  // Changes are only accepted from this site's own pages.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.get('origin');
    if (origin && URL.parse(origin)?.host !== req.get('host')) throw new UserError(403, 'This request came from another site.');
    if (!req.is('application/json')) throw new UserError(415, 'Please send JSON.');
  }
  next();
});
api.use(express.json({ limit: '32kb' }), loadUser);

const userJson = (user) => ({ name: user.name, email: user.email, gender: user.gender, admin: isAdmin(user) });

api.get('/me', (req, res) => res.json({
  year: config.year,
  user: req.user ? userJson(req.user) : null,
  askGender: askGender(),
  testImages: config.images.provider === 'test',
  slow: config.images.provider === 'local',
  setup: config.production ? null : { mail: mailReady(), images: imagesReady(), admins: config.admins.length > 0 },
}));

api.post('/auth/start', limit(15, 20), async (req, res) => res.json(await startSignIn(req.body ?? {})));
api.post('/auth/verify', limit(15, 40), (req, res) => {
  const user = finishSignIn(res, req.body ?? {});
  res.json({ user: userJson(user) });
});
api.post('/auth/signout', (req, res) => {
  signOut(req, res);
  res.json({ ok: true });
});

// The only card data visible without signing in, and only with a live share link.
api.get('/shared/:token', (req, res) => {
  const card = sharedCard(req.params.token);
  res.json({ name: card.name, year: card.year, titles: JSON.parse(card.visions).map((v) => v.title) });
});
api.get('/shared/:token/preview.webp', (req, res) => sendCardFile(res, sharedCard(req.params.token), 1));

api.use(requireUser);

// The name on the card and the gender pictures follow; either can be sent alone.
api.patch('/me', (req, res) => {
  const b = req.body ?? {};
  const user = { ...req.user };
  if (b.name !== undefined) user.name = cleanName(b.name);
  if (b.gender !== undefined) user.gender = cleanGender(b.gender);
  run('UPDATE users SET name = ?, gender = ? WHERE id = ?', user.name, user.gender, user.id);
  res.json({ user: userJson(user) });
});
api.delete('/me', (req, res) => {
  deleteAccount(req.user);
  signOut(req, res);
  res.json({ ok: true });
});

/** A draft: the nine visions, a style, and for the custom style the person's own look and the card frame around it. */
function loadDraft(user) {
  const row = get('SELECT visions, style, look, frame FROM drafts WHERE user_id = ? AND year = ?', user.id, config.year);
  return row
    ? { visions: withNames(JSON.parse(row.visions)), style: row.style, look: row.look, frame: row.frame }
    : { visions: emptyDraft(), style: 'minimal', look: '', frame: 'minimal' };
}
api.get('/draft', (req, res) => res.json(loadDraft(req.user)));
api.put('/draft', (req, res) => {
  const visions = cleanDraft(req.body?.visions);
  const { style, frame = 'minimal' } = req.body ?? {};
  if (!ALL_STYLES.includes(style)) throw new UserError(400, 'Please choose a style.');
  if (!STYLES.includes(frame)) throw new UserError(400, 'Please choose a card frame.');
  const look = cleanLook(req.body?.look);
  run(
    `INSERT INTO drafts (user_id, year, visions, style, look, frame, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id, year)
     DO UPDATE SET visions = excluded.visions, style = excluded.style, look = excluded.look, frame = excluded.frame, updated_at = excluded.updated_at`,
    req.user.id, config.year, JSON.stringify(visions), style, look, frame, Date.now(),
  );
  res.json({ ok: true });
});

const cardJson = (c) => ({
  id: c.id,
  year: c.year,
  name: c.name,
  style: c.style,
  look: c.look,
  frame: c.frame || c.style,
  status: c.status,
  done: c.done,
  error: c.error,
  saved: Boolean(c.saved),
  createdAt: c.created_at,
  titles: JSON.parse(c.visions).map((v) => v.title),
  shareUrl: c.share_token ? `${config.baseUrl}/s/${c.share_token}` : null,
});

api.get('/cards', (req, res) => {
  res.json({ cards: all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', req.user.id).map(cardJson) });
});
api.post('/cards', limit(15, 30), (req, res) => {
  const fresh = Array.isArray(req.body?.fresh) ? req.body.fresh.filter((i) => Number.isInteger(i) && i >= 0 && i < COUNT) : [];
  res.status(202).json({ id: startCard(req.user, loadDraft(req.user), fresh) });
});
api.get('/cards/:id', (req, res) => res.json(cardJson(ownCard(req.user, req.params.id))));
api.delete('/cards/:id', (req, res) => {
  deleteCard(ownCard(req.user, req.params.id));
  res.json({ ok: true });
});
api.post('/cards/:id/save', (req, res) => {
  const card = readyCard(req.user, req.params.id);
  run('UPDATE cards SET saved = 1 WHERE id = ?', card.id);
  res.json(cardJson(ownCard(req.user, card.id)));
});
// Turning sharing off destroys the link; turning it on again makes a new one.
api.put('/cards/:id/share', (req, res) => {
  const card = readyCard(req.user, req.params.id);
  if (typeof req.body?.enabled !== 'boolean') throw new UserError(400, 'Please choose whether to share this card.');
  if (!req.body.enabled) run('UPDATE cards SET share_token = NULL WHERE id = ?', card.id);
  else if (!card.share_token) run('UPDATE cards SET share_token = ?, saved = 1 WHERE id = ?', newId(24), card.id);
  res.json(cardJson(ownCard(req.user, card.id)));
});
api.get('/cards/:id/preview.webp', (req, res) => sendCardFile(res, readyCard(req.user, req.params.id), 1));
api.get('/cards/:id/card.png', (req, res) => sendCardFile(res, readyCard(req.user, req.params.id), 0, true));
api.get('/cards/:id/card.pdf', (req, res) => sendCardFile(res, readyCard(req.user, req.params.id), 2, true));

api.use('/admin', admin);
api.use(() => { throw new UserError(404, 'Not found.'); });

function sharedCard(token) {
  const card = get("SELECT * FROM cards WHERE share_token = ? AND status = 'ready'", token);
  if (!card) throw new UserError(404, 'This card is private, or its link has been turned off.');
  return card;
}

function sendCardFile(res, card, index, download = false) {
  const file = cardFiles(card.id)[index];
  if (download) res.attachment(`My-Vision-${card.year}${path.extname(file)}`);
  res.sendFile(filePath(file), { cacheControl: false, dotfiles: 'allow' });
}

app.use('/api', api);

/* ---------- Pages ---------- */

// Sample cards follow the chosen fonts, so browsers check back rather than keep an old copy.
for (const style of STYLES) {
  app.get(`/sample-${style}.webp`, async (_req, res) => {
    const image = await samplePreview(style);
    res.set('Cache-Control', 'no-cache').type('webp').send(image);
  });
}

// The theme as a stylesheet: variables only. An admin can preview unsaved colours with ?preview=<json>.
app.get('/theme.css', loadUser, (req, res) => {
  let theme = currentTheme();
  if (typeof req.query.preview === 'string' && isAdmin(req.user)) {
    try { theme = cleanTheme(JSON.parse(req.query.preview)); } catch { /* an unreadable preview shows the saved theme */ }
  }
  res.set('Cache-Control', 'no-cache').type('css').send(themeCss(theme));
});

app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.use('/fonts', express.static(path.join(PUBLIC, 'fonts'), { maxAge: '30d' }));
app.use('/assets', express.static(path.join(PUBLIC, 'assets')));

// One HTML page for every route. It carries the year and what the theme needs before any script runs.
const template = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').replaceAll('{{YEAR}}', String(config.year));
let rendered = { key: '', html: '' };
function page() {
  const theme = currentTheme();
  const key = JSON.stringify(theme);
  if (rendered.key !== key) {
    const bits = pageBits(theme);
    rendered = { key, html: template.replace('{{THEME_COLOR}}', bits.themeColor).replace('{{PRELOAD}}', bits.preload).replace('{{BODY}}', bits.bodyAttrs).replace('{{BRAND}}', bits.brand) };
  }
  return rendered.html;
}
app.get('/{*path}', (req, res) => {
  if (/\.[^/]*$/.test(req.path)) return res.status(404).type('text').send('Not found');
  if (req.path !== '/') res.set('X-Robots-Tag', 'noindex');
  res.set('Cache-Control', 'no-cache').type('html').send(page());
});

app.use((err, req, res, _next) => {
  if (res.headersSent) return res.destroy();
  if (err instanceof UserError) return res.status(err.status).json({ error: err.message, ...err.extra });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: "We couldn't read that request." });
  console.error(`${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});
