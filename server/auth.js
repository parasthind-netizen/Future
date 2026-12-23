import crypto from 'node:crypto';
import { config } from './config.js';
import { get, run, transaction } from './db.js';
import { notify, sendCode } from './mail.js';
import { UserError } from './errors.js';
import { askGender, cleanGender } from './people.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const SESSION_DAYS = 60;
const COOKIE = config.production ? '__Host-vision' : 'vision';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const newId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');

export function cleanName(value) {
  const name = String(value ?? '').normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!name) throw new UserError(400, 'Please enter your name.', { field: 'name' });
  if ([...name].length > 40) throw new UserError(400, 'Please keep your name to 40 characters.', { field: 'name' });
  return name;
}

function cleanEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/.test(email)) {
    throw new UserError(400, 'Please enter a full email address, like name@example.com.', { field: 'email' });
  }
  return email;
}

/**
 * Sends a six-digit code. The answer is the same whether or not the address
 * has an account, so nobody can use this to find out who is registered.
 * mode: register (with a name), signin, or admin (the admin panel's own sign-in).
 */
export async function startSignIn({ email: rawEmail, name: rawName, mode, gender: rawGender }) {
  const register = mode === 'register';
  const name = register ? cleanName(rawName) : '';
  const email = cleanEmail(rawEmail);
  const gender = register && askGender() ? cleanGender(rawGender) : '';
  // The admin sign-in sends codes to admins only, yet answers everyone alike, after about as long as
  // sending takes, so it never tells who the admins are. A made-up challenge matches no code.
  if (mode === 'admin' && !config.admins.includes(email)) {
    await new Promise((r) => setTimeout(r, 300 + crypto.randomInt(500)));
    return { challenge: newId(), email };
  }
  const now = Date.now();
  run('DELETE FROM codes WHERE created_at < ?', now - DAY);
  const recent = get('SELECT COUNT(*) n FROM codes WHERE email = ? AND created_at > ?', email, now - 15 * MIN).n;
  if (recent >= 5) throw new UserError(429, 'Too many codes requested. Please wait 15 minutes and try again.');

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const id = newId();
  run('INSERT INTO codes (id, email, name, gender, code_hash, created_at, expires_at) VALUES (?,?,?,?,?,?,?)',
    id, email, name, gender, sha(`${id}:${code}`), now, now + 10 * MIN);
  // The email greets the person by the name they gave, or the one on their account.
  await sendCode(email, name || get('SELECT name FROM users WHERE email = ?', email)?.name || '', code);
  return { challenge: id, email };
}

export function finishSignIn(res, { challenge, code }) {
  const row = get('SELECT * FROM codes WHERE id = ?', String(challenge ?? ''));
  if (!row || row.expires_at < Date.now()) throw new UserError(400, 'That code has expired. Please request a new one.', { expired: true });
  if (row.attempts >= 5) throw new UserError(400, 'Too many tries with that code. Please request a new one.', { expired: true });
  run('UPDATE codes SET attempts = attempts + 1 WHERE id = ?', row.id);
  const given = Buffer.from(sha(`${row.id}:${String(code ?? '').replace(/\s/g, '')}`));
  if (!crypto.timingSafeEqual(given, Buffer.from(row.code_hash))) {
    throw new UserError(400, "That code doesn't match. Please check the email and try again.", { field: 'code' });
  }

  const token = newId(32);
  let created = false;
  const user = transaction(() => {
    // Used once: expired rather than deleted, so the per-email limit still counts it.
    run('UPDATE codes SET expires_at = 0 WHERE id = ?', row.id);
    created = run('INSERT INTO users (id, email, name, gender, created_at) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
      newId(), row.email, row.name, row.gender, Date.now()).changes === 1;
    const u = get('SELECT * FROM users WHERE email = ?', row.email);
    // An existing account keeps what it has; sign-up details only fill in what is missing.
    if (!u.name && row.name) { run('UPDATE users SET name = ? WHERE id = ?', row.name, u.id); u.name = row.name; }
    if (!u.gender && row.gender) { run('UPDATE users SET gender = ? WHERE id = ?', row.gender, u.id); u.gender = row.gender; }
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), u.id, Date.now() + SESSION_DAYS * DAY);
    return u;
  });
  res.cookie(COOKIE, token, cookieOptions(SESSION_DAYS * DAY));
  if (created) notify('welcome', user);
  return user;
}

const cookieOptions = (maxAge) => ({ httpOnly: true, secure: config.production, sameSite: 'lax', path: '/', maxAge });

function readToken(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
}

export function loadUser(req, _res, next) {
  const token = readToken(req);
  req.user = token && get(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
    sha(token), Date.now());
  next();
}

export function requireUser(req, _res, next) {
  if (!req.user) throw new UserError(401, 'Please sign in to continue.');
  next();
}

export function signOut(req, res) {
  const token = readToken(req);
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
  const { maxAge, ...opts } = cookieOptions(0);
  res.clearCookie(COOKIE, opts);
}
