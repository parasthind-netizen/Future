// The admin panel's API: people and sign-up, email settings, templates, the look of emails, reminders and the site theme.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { deleteAccount } from './cards.js';
import { config, imagesReady } from './config.js';
import { all, get } from './db.js';
import { UserError } from './errors.js';
import { GENDERS, signupSettings } from './people.js';
import { CHECK, DEFAULT_LOOK, LOOK_FONTS, PLACEHOLDERS, TEMPLATES, checkTemplate, cleanLook } from './email-templates.js';
import { emailLook, mailReady, mailSettings, previewEmail, recentSince, reminderStatus, sendTest, startReminders, templates } from './mail.js';
import { loadSetting, saveSetting } from './settings.js';
import { COLOR_KEYS, COLOR_NAMES, DEFAULT_THEME, FONTS, PRESETS, SPARKLES, cleanTheme, currentTheme, presetOf } from './theme.js';

export const isAdmin = (user) => Boolean(user && config.admins.includes(user.email));

export const admin = express.Router();
admin.use((req, _res, next) => {
  if (!isAdmin(req.user)) throw new UserError(403, 'This page is for site admins.');
  next();
});

const count = (sql, ...args) => get(sql, ...args).n;
const DAY = 86_400_000;

admin.get('/overview', (_req, res) => {
  const now = Date.now();
  const theme = currentTheme();
  const m = mailSettings();
  const { provider } = config.images;
  const labels = {
    openai: `OpenAI (${config.images.openai.model})`, gemini: `Google Gemini (${config.images.gemini.model})`,
    local: 'the free model on this computer', test: 'placeholder pictures (test mode)', '': 'not set up',
  };
  res.json({
    year: config.year,
    baseUrl: config.baseUrl,
    people: count('SELECT COUNT(*) n FROM users'),
    cards: count("SELECT COUNT(*) n FROM cards WHERE status = 'ready'"),
    cardsWeek: count("SELECT COUNT(*) n FROM cards WHERE status = 'ready' AND created_at > ?", recentSince()),
    generating: count("SELECT COUNT(*) n FROM cards WHERE status = 'generating'"),
    imagesToday: count('SELECT COUNT(*) n FROM image_usage WHERE created_at > ?', now - DAY),
    limits: { user: config.images.userPerDay, site: config.images.sitePerDay },
    images: { label: labels[provider] ?? provider, ready: imagesReady() },
    mail: { ready: mailReady(), enabled: m.enabled, host: m.host },
    theme: { preset: PRESETS[presetOf(theme.colors)]?.name ?? 'Custom colours', fonts: FONTS[theme.fonts].name },
    unfinished: reminderStatus().pending,
    signup: signupSettings(),
  });
});

/* ---------- People ---------- */

const LIST_MAX = 100;

// Newest first, found by part of an email or name. % and _ are matched as typed.
admin.get('/people', (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = "WHERE u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\'";
  const rows = all(
    `SELECT u.id, u.email, u.name, u.gender, u.created_at, d.visions,
       (SELECT COUNT(*) FROM cards c WHERE c.user_id = u.id AND c.status = 'ready') cards,
       EXISTS (SELECT 1 FROM cards c WHERE c.user_id = u.id AND c.status = 'generating') making
     FROM users u LEFT JOIN drafts d ON d.user_id = u.id AND d.year = ? ${where} ORDER BY u.created_at DESC LIMIT ?`,
    config.year, like, like, LIST_MAX,
  );
  res.json({
    signup: signupSettings(),
    genders: GENDERS,
    total: count('SELECT COUNT(*) n FROM users'),
    matches: count(`SELECT COUNT(*) n FROM users u ${where}`, like, like),
    people: rows.map((p) => ({
      id: p.id, email: p.email, name: p.name, gender: p.gender, createdAt: p.created_at, cards: p.cards, making: Boolean(p.making),
      visions: p.visions ? JSON.parse(p.visions).filter((v) => v.detail).length : 0,
      admin: isAdmin(p), you: p.id === req.user.id,
    })),
  });
});

admin.put('/signup', (req, res) => {
  if (typeof req.body?.gender !== 'boolean') throw new UserError(400, 'Please choose whether to ask for gender.', { field: 'gender' });
  saveSetting('signup', { ...signupSettings(), gender: req.body.gender });
  res.json({ signup: signupSettings() });
});

// Removes everything the person made; the email can register again afterwards.
admin.delete('/people/:id', (req, res) => {
  const person = get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!person) throw new UserError(404, 'That registration has already been removed.');
  if (person.id === req.user.id) throw new UserError(400, 'You can’t remove your own registration here. To delete your account, use “Delete my account” on My cards.');
  deleteAccount(person);
  res.json({ ok: true, email: person.email });
});

/* ---------- Email ---------- */

function mailJson() {
  const { pass, ...m } = mailSettings();
  return { ...m, hasPassword: Boolean(pass), siteUrl: config.baseUrl, production: config.production };
}
const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

admin.get('/mail', (_req, res) => res.json(mailJson()));
admin.put('/mail', (req, res) => {
  const b = req.body ?? {};
  const enabled = Boolean(b.enabled);
  if (!enabled && config.production) throw new UserError(400, 'On a live site, email can’t be turned off: nobody could sign in.', { field: 'enabled' });
  const host = text(b.host, 253).replace(/\s/g, '');
  if (enabled && !host) throw new UserError(400, 'Please enter the SMTP host.', { field: 'host' });
  const port = Number(b.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UserError(400, 'Please enter a port between 1 and 65535.', { field: 'port' });
  const from = text(b.from, 200);
  if (enabled && !/^[^<>@\s]+@[^<>@\s]+$|^.+<[^<>@\s]+@[^<>@\s]+>$/.test(from)) {
    throw new UserError(400, 'Please enter the “From” address, like My Vision <hello@yourdomain.com>.', { field: 'from' });
  }
  // The two common ports each need one setting; the wrong one fails with an unhelpful TLS error.
  const secure = Boolean(b.secure);
  if (port === 587 && secure) throw new UserError(400, 'Port 587 starts plain and then switches to a secure connection, so turn off “Use SSL/TLS from the start” (or use port 465).', { field: 'secure' });
  if (port === 465 && !secure) throw new UserError(400, 'Port 465 is secure from the start, so turn on “Use SSL/TLS from the start” (or use port 587).', { field: 'secure' });
  const perMinute = Number(b.perMinute);
  if (!Number.isInteger(perMinute) || perMinute < 1 || perMinute > 120) throw new UserError(400, 'Please choose between 1 and 120 emails a minute.', { field: 'perMinute' });
  const given = typeof b.pass === 'string' ? b.pass : '';
  if (given.length > 500) throw new UserError(400, 'That password is too long.', { field: 'pass' });
  const pass = given || mailSettings().pass;
  saveSetting('mail', { enabled, host, port, secure, user: text(b.user, 200), pass, from, perMinute });
  res.json(mailJson());
});

const templateJson = () => ({
  templates: Object.entries(templates()).map(([key, t]) => ({
    key, name: t.name, when: t.when, required: Boolean(t.required), enabled: t.enabled, subject: t.subject, message: t.message,
    isDefault: t.subject === TEMPLATES[key].subject && t.message === TEMPLATES[key].message,
    placeholders: t.placeholders.map((p) => ({ token: `{{${p}}}`, help: PLACEHOLDERS[p] })),
  })),
});
admin.get('/templates', (_req, res) => res.json(templateJson()));
admin.put('/templates/:key', (req, res) => {
  const { key } = req.params;
  const clean = checkTemplate(key, req.body);
  const saved = loadSetting('templates') ?? {};
  saveSetting('templates', { ...saved, [key]: { ...clean, enabled: TEMPLATES[key].required || Boolean(req.body?.enabled) } });
  res.json(templateJson());
});
admin.post('/templates/reset', (req, res) => {
  const key = req.body?.key;
  if (key !== undefined && !TEMPLATES[key]) throw new UserError(404, 'There is no template with that name.');
  const saved = loadSetting('templates') ?? {};
  if (key) delete saved[key];
  saveSetting('templates', key ? saved : {});
  res.json(templateJson());
});

admin.get('/look', (_req, res) => res.json({ look: emailLook(), fonts: Object.entries(LOOK_FONTS).map(([key, [name]]) => ({ key, name })), defaults: DEFAULT_LOOK }));
admin.put('/look', (req, res) => {
  saveSetting('look', cleanLook(req.body));
  res.json({ look: emailLook() });
});

// An HTML page for the preview frame. Inline styles are what email needs, so this one response allows them.
admin.get('/mail/preview', (req, res) => {
  const { template = 'welcome', subject, message, look } = req.query;
  if (template !== 'check' && !TEMPLATES[template]) throw new UserError(404, 'There is no template with that name.');
  const overrides = {};
  if (typeof subject === 'string') overrides.subject = subject.slice(0, 150);
  if (typeof message === 'string') overrides.message = message.slice(0, 3000);
  let chosen = emailLook();
  if (typeof look === 'string') {
    try { chosen = cleanLook(JSON.parse(look)); } catch (err) { if (err instanceof UserError) throw err; throw new UserError(400, 'The look could not be read.'); }
  }
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'");
  res.set('Cache-Control', 'private, no-store').type('html').send(previewEmail(template, overrides, chosen));
});

const testLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, handler: (_req, res) => res.status(429).json({ error: 'That is a lot of test emails. Please wait a few minutes.' }) });
admin.post('/mail/test', testLimit, async (req, res) => {
  const to = String(req.body?.to ?? '').trim().toLowerCase();
  if (!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/.test(to)) throw new UserError(400, 'Please enter a full email address to send the test to.', { field: 'to' });
  const kind = String(req.body?.kind ?? 'check');
  const { seconds } = await sendTest(kind, to);
  const what = kind === 'check' ? CHECK.name : TEMPLATES[kind].name;
  res.json({ ok: true, message: `${what} sent to ${to} in ${seconds} s.` });
});

admin.get('/reminders', (_req, res) => res.json(reminderStatus()));
admin.post('/reminders', (_req, res) => res.status(202).json(startReminders()));

/* ---------- Theme ---------- */

const themeJson = () => ({
  theme: currentTheme(),
  defaults: DEFAULT_THEME,
  presets: Object.entries(PRESETS).map(([key, p]) => ({ key, ...p })),
  fonts: Object.entries(FONTS).map(([key, f]) => ({ key, name: f.name, note: f.note })),
  colorKeys: COLOR_KEYS.map((key) => ({ key, name: COLOR_NAMES[key] })),
  sparkles: SPARKLES,
});
admin.get('/theme', (_req, res) => res.json(themeJson()));
admin.put('/theme', (req, res) => {
  saveSetting('theme', cleanTheme(req.body));
  res.json(themeJson());
});
