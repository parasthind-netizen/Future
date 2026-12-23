// Sending email: sign-in codes, notifications and admin tests, through SMTP settings saved in the admin panel (or .env).
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { all, get } from './db.js';
import { UserError } from './errors.js';
import { CHECK, DEFAULT_LOOK, TEMPLATES, fill, renderHtml, renderText } from './email-templates.js';
import { loadSetting } from './settings.js';

const fromEnv = () => ({
  enabled: Boolean(config.smtp.host), host: config.smtp.host || '', port: config.smtp.port, secure: config.smtp.port === 465,
  user: config.smtp.user || '', pass: config.smtp.pass || '', from: config.smtp.from, perMinute: 20,
});
/** Settings saved in the admin panel win; .env fills in anything not saved. */
export const mailSettings = () => ({ ...fromEnv(), ...(loadSetting('mail') ?? {}) });
export const mailReady = () => { const m = mailSettings(); return Boolean(m.enabled && m.host); };
export const emailLook = () => ({ ...DEFAULT_LOOK, ...(loadSetting('look') ?? {}) });
/** Every template with the admin's edits applied. The code template is always on. */
export function templates() {
  const saved = loadSetting('templates') ?? {};
  return Object.fromEntries(Object.entries(TEMPLATES).map(([key, t]) => [key, { ...t, enabled: true, ...saved[key], ...(t.required ? { enabled: true } : {}) }]));
}

let transport = null;
let transportKey = '';
function getTransport() {
  const m = mailSettings();
  const key = JSON.stringify([m.host, m.port, m.secure, m.user, m.pass]);
  if (!transport || key !== transportKey) {
    transport?.close();
    transport = nodemailer.createTransport({
      host: m.host,
      port: m.port,
      secure: m.secure,
      requireTLS: config.production && !m.secure,
      auth: m.user ? { user: m.user, pass: m.pass } : undefined,
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
    transportKey = key;
  }
  return transport;
}

export const siteVars = () => ({ site_name: `My Vision ${config.year}`, year: config.year, site_url: config.baseUrl, visions_url: `${config.baseUrl}/visions` });
const personVars = ({ name, email }) => ({ first_name: String(name || '').split(' ')[0] || 'there', full_name: name || '', email });
/** Made-up details for previews and test emails. */
export const sampleVars = (email = 'asha@example.com') => ({
  first_name: 'Asha', full_name: 'Asha Sharma', email, code: '482913', card_url: `${config.baseUrl}/card/example`,
  reason: 'The picture service was busy.', visions_done: 6,
});

/** One email from a template, in the chosen look. `overrides` previews unsaved edits. */
export function composeEmail(key, vars, overrides = {}) {
  const t = { ...(key === 'check' ? CHECK : templates()[key]), ...overrides };
  const v = { ...siteVars(), ...vars };
  return { subject: fill(t.subject, v), text: renderText(t.message, v), html: renderHtml(t, v, emailLook()) };
}
export const previewEmail = (key, overrides = {}, look = emailLook()) => {
  const t = { ...(key === 'check' ? CHECK : templates()[key]), ...overrides };
  return renderHtml(t, { ...siteVars(), ...sampleVars() }, look);
};

async function deliver(to, { subject, text, html }) {
  await getTransport().sendMail({ from: mailSettings().from, to, subject, text, html });
}

export async function sendCode(email, name, code) {
  if (!mailReady()) {
    if (config.production) throw new UserError(503, 'Sign-in emails aren’t set up on this site yet. Please tell the site admin.');
    console.log(`\n  Sign-in code for ${email}: ${code}   (SMTP is not set up, so no email was sent)\n`);
    return;
  }
  try {
    await deliver(email, composeEmail('code', { ...personVars({ name, email }), code }));
  } catch (err) {
    console.error('Email failed:', err.message);
    throw new UserError(502, "We couldn't send your code just now. Please check the address and try again in a minute.");
  }
}

/** A notification that must never get in the way: skipped when email or the template is off, and only logged if it fails. */
export function notify(key, user, vars = {}) {
  if (!mailReady() || !templates()[key].enabled) return;
  deliver(user.email, composeEmail(key, { ...personVars(user), ...vars })).catch((err) => console.error(`Email (${key}) failed:`, err.message));
}

/** From the admin panel: the connection check, or any template with sample details. */
export async function sendTest(kind, to) {
  if (!mailReady()) throw new UserError(400, 'Turn email on and save the SMTP settings first.');
  if (kind !== 'check' && !TEMPLATES[kind]) throw new UserError(400, 'Please choose what to send.');
  const started = Date.now();
  try {
    if (kind === 'check') await getTransport().verify();
    await deliver(to, composeEmail(kind, { ...sampleVars(to), email: to }));
  } catch (err) {
    throw new UserError(502, explainMailError(err));
  }
  return { seconds: Math.round((Date.now() - started) / 100) / 10 };
}

/** Plain words for the most common SMTP set-up mistakes; anything else is shown as the service said it. */
export function explainMailError(err) {
  const said = String(err?.message || err);
  if (/wrong version number|tls_validate_record_header|ssl3_get_record/i.test(said)) {
    return 'The SSL/TLS setting doesn’t match the port. Use port 587 with “Use SSL/TLS from the start” off, or port 465 with it on.';
  }
  if (err?.code === 'EAUTH' || /\b535\b|Username and Password not accepted|Invalid login|authentication failed/i.test(said)) {
    return 'The email service didn’t accept the username or password. For Gmail and Google Workspace, use an app password (Google Account → Security → 2-Step Verification → App passwords), not the normal password.';
  }
  return `The email service said: ${said.slice(0, 300)}`;
}

/* ---------- Reminders, sent slowly to many people ---------- */

const job = { running: false, total: 0, sent: 0, failed: 0, startedAt: 0, finishedAt: 0 };
const DAY = 86_400_000;

/** Everyone without a finished card for this year, with how far their draft has got. */
export const reminderCandidates = () => all(
  `SELECT u.id, u.email, u.name, d.visions FROM users u LEFT JOIN drafts d ON d.user_id = u.id AND d.year = ?
   WHERE NOT EXISTS (SELECT 1 FROM cards c WHERE c.user_id = u.id AND c.year = ? AND c.status = 'ready') ORDER BY u.created_at`,
  config.year, config.year,
);
export const reminderStatus = () => ({ ...job, pending: reminderCandidates().length });

export function startReminders() {
  if (job.running) throw new UserError(409, 'Reminders are already being sent.');
  if (!mailReady()) throw new UserError(400, 'Turn email on and save the SMTP settings first.');
  if (!templates().reminder.enabled) throw new UserError(400, 'The Reminder template is turned off. Turn it on to send reminders.');
  const people = reminderCandidates();
  Object.assign(job, { running: true, total: people.length, sent: 0, failed: 0, startedAt: Date.now(), finishedAt: 0 });
  (async () => {
    const gap = Math.round(60_000 / mailSettings().perMinute);
    for (const [i, person] of people.entries()) {
      if (i) await new Promise((r) => setTimeout(r, gap));
      // Someone removed in the admin panel since the run began is skipped.
      if (!get('SELECT 1 FROM users WHERE id = ?', person.id)) { job.total--; continue; }
      const done = person.visions ? JSON.parse(person.visions).filter((v) => v.detail).length : 0;
      try {
        await deliver(person.email, composeEmail('reminder', { ...personVars(person), visions_done: done }));
        job.sent++;
      } catch (err) {
        job.failed++;
        console.error('Reminder failed:', err.message);
      }
    }
    job.running = false;
    job.finishedAt = Date.now();
  })();
  return reminderStatus();
}

/** For the overview: anyone whose finished card is older than this is not "recent". */
export const recentSince = () => Date.now() - 7 * DAY;
