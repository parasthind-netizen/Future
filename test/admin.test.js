// The admin panel's API: who gets in, email settings and notifications through a fake mail server, templates, the look of emails, reminders, the theme.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { decodeMail, fakeSmtp, nine, startApp, waitFor } from './helpers.js';

const smtp = await fakeSmtp();
const app = await startApp({ IMAGE_PROVIDER: 'test', ADMIN_EMAILS: ' Boss@Example.com, second@example.com ' });
after(() => { app.stop(); smtp.close(); });
console.error = () => {};

const boss = app.client();
await boss.register('boss@example.com', 'Priya Boss');
const mailTo = (email, re) => smtp.mails.filter((m) => new RegExp(`^To: ${email.replace('.', '\\.')}`, 'im').test(m) && re.test(m));
const lastMail = (email, re) => mailTo(email, re).at(-1);
/** Signs up through the fake mail server, once sign-in codes travel by email. */
async function registerByMail(client, email, name) {
  const before = mailTo(email, /is your My Vision 2027 code/).length;
  const { body } = await client.post('/api/auth/start', { mode: 'register', email, name, gender: 'none' });
  const mail = await waitFor(() => mailTo(email, /is your My Vision 2027 code/).length > before && lastMail(email, /is your/));
  return client.post('/api/auth/verify', { challenge: body.challenge, code: mail.match(/Subject: (\d{6}) is your/)[1] });
}

test('only admins reach the admin API; the overview counts things', async () => {
  const someone = app.client();
  await someone.register('someone@example.com');
  assert.equal((await app.client().get('/api/admin/overview')).status, 401);
  assert.equal((await someone.get('/api/admin/overview')).status, 403);
  assert.equal((await someone.get('/api/me')).body.user.admin, false);
  assert.equal((await boss.get('/api/me')).body.user.admin, true, 'admin emails are matched whatever their case or spacing');
  const { status, body } = await boss.get('/api/admin/overview');
  assert.equal(status, 200);
  assert.equal(body.people, 2);
  assert.equal(body.mail.ready, false);
  assert.deepEqual(body.theme, { preset: 'Sunset Purple', fonts: 'Anton & Figtree' });
});

test('SMTP settings are checked and saved, the password is kept, then codes and notifications go out', async () => {
  const base = { enabled: true, host: '127.0.0.1', port: smtp.port, secure: false, user: 'me', from: 'My Vision <hello@vision.test>', perMinute: 120 };
  assert.equal((await boss.put('/api/admin/mail', { ...base, host: ' ' })).body.field, 'host');
  assert.equal((await boss.put('/api/admin/mail', { ...base, port: 70000 })).body.field, 'port');
  assert.equal((await boss.put('/api/admin/mail', { ...base, from: 'nope' })).body.field, 'from');
  assert.equal((await boss.put('/api/admin/mail', { ...base, perMinute: 0 })).body.field, 'perMinute');
  assert.equal((await boss.put('/api/admin/mail', { ...base, port: 587, secure: true })).body.field, 'secure', '587 is STARTTLS');
  assert.equal((await boss.put('/api/admin/mail', { ...base, port: 465, secure: false })).body.field, 'secure', '465 is TLS from the start');
  const { explainMailError } = await import('../server/mail.js');
  assert.match(explainMailError(new Error('24710000:error:0A00010B:SSL routines:tls_validate_record_header:wrong version number')), /port 587 with “Use SSL\/TLS from the start” off/);
  assert.match(explainMailError(Object.assign(new Error('Invalid login: 535-5.7.8 Username and Password not accepted'), { code: 'EAUTH' })), /app password/);
  assert.match(explainMailError(new Error('connect ECONNREFUSED 127.0.0.1:9')), /^The email service said: connect ECONNREFUSED/);
  assert.equal((await boss.put('/api/admin/mail', { ...base, enabled: false, host: '' })).status, 200, 'off needs no host');

  const saved = await boss.put('/api/admin/mail', { ...base, pass: 'secret' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.hasPassword, true);
  assert.equal(saved.body.pass, undefined, 'the password never comes back');
  assert.equal((await boss.put('/api/admin/mail', { ...base, pass: '' })).body.hasPassword, true, 'blank keeps the saved password');
  assert.equal((await boss.get('/api/me')).body.setup.mail, true);
  assert.equal((await boss.get('/api/admin/overview')).body.mail.host, '127.0.0.1');

  // A sign-in code now travels by email, greeting the person by name.
  const c = app.client();
  const start = await c.post('/api/auth/start', { mode: 'register', email: 'new@example.com', name: 'Noor Ali', gender: 'female' });
  assert.equal(start.status, 200);
  const codeMail = await waitFor(() => lastMail('new@example.com', /is your My Vision 2027 code/));
  assert.match(codeMail, /^From: My Vision <hello@vision\.test>/m);
  assert.match(decodeMail(codeMail), /Hi Noor,/);
  const code = codeMail.match(/Subject: (\d{6}) is your/)[1];
  assert.equal((await c.post('/api/auth/verify', { challenge: start.body.challenge, code })).status, 200);
  // The welcome email follows once, when the account is new.
  const welcome = decodeMail(await waitFor(() => lastMail('new@example.com', /^Subject: Welcome to My Vision 2027, Noor/m)));
  assert.match(welcome, /http:\/\/vision\.test\/visions/);
  const again = await app.client().post('/api/auth/start', { mode: 'signin', email: 'new@example.com' });
  const second = await waitFor(() => mailTo('new@example.com', /is your My Vision 2027 code/).length === 2 && lastMail('new@example.com', /is your/));
  assert.match(decodeMail(second), /Hi Noor,/, 'a returning person is greeted by the name on the account');
  await app.client().post('/api/auth/verify', { challenge: again.body.challenge, code: second.match(/Subject: (\d{6})/)[1] });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(mailTo('new@example.com', /^Subject: Welcome/m).length, 1);

  // A finished card sends its link.
  await c.put('/api/draft', { visions: nine(), style: 'minimal' });
  const card = await c.finish((await c.post('/api/cards')).body.id);
  assert.equal(card.status, 'ready');
  const ready = decodeMail(await waitFor(() => lastMail('new@example.com', /^Subject: Your My Vision 2027 card is ready/m)));
  assert.ok(ready.includes(`http://vision.test/card/${card.id}`), 'the card link is in the email');
});

test('templates: placeholders are checked, edits are used, previews are escaped, defaults come back', async () => {
  const unknown = await boss.put('/api/admin/templates/welcome', { subject: 'Hi {{first_name}}', message: 'Your {{wish}} is here' });
  assert.equal(unknown.status, 400);
  assert.match(unknown.body.error, /\{\{wish\}\} isn’t a placeholder/);
  assert.equal(unknown.body.field, 'message');
  assert.equal((await boss.put('/api/admin/templates/code', { subject: 'Your code', message: 'Hello' })).status, 400, 'the code template keeps its code');
  assert.equal((await boss.put('/api/admin/templates/nope', { subject: 'a', message: 'b' })).status, 404);

  const put = await boss.put('/api/admin/templates/welcome', { subject: '  Hello   {{first_name}}!  ', message: 'Welcome aboard, {{full_name}}.  \r\n\r\n\r\n\r\nStart: {{visions_url}}.', enabled: true });
  assert.equal(put.status, 200);
  const welcome = put.body.templates.find((t) => t.key === 'welcome');
  assert.equal(welcome.subject, 'Hello {{first_name}}!');
  assert.equal(welcome.message, 'Welcome aboard, {{full_name}}.\n\nStart: {{visions_url}}.');
  assert.equal(welcome.isDefault, false);

  // Previews use sample details, escape everything, and turn addresses into links (without the full stop).
  const prev = await boss.get(`/api/admin/mail/preview?template=welcome&message=${encodeURIComponent('Hi <b>{{first_name}}</b> & {{site_url}}/visions.')}`);
  assert.equal(prev.status, 200);
  assert.match(prev.headers.get('content-type'), /text\/html/);
  assert.match(prev.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  const html = String(prev.body);
  assert.match(html, /Hi &#60;b&#62;Asha&#60;\/b&#62; &#38; <a href="http:\/\/vision\.test\/visions" [^>]*>http:\/\/vision\.test\/visions<\/a>\./);
  assert.doesNotMatch(html, /<b>Asha/);
  assert.match(String((await boss.get('/api/admin/mail/preview?template=code')).body), /letter-spacing:8px[^>]*>482913</, 'the code is shown big');
  assert.match(html, /My Vision 2027 · <a href="http:\/\/vision\.test" [^>]*>vision\.test<\/a>/, 'the footer names a domain');
  const { footerLinkText } = await import('../server/email-templates.js');
  assert.deepEqual(['http://34.205.41.6', 'http://localhost:3000', 'https://[::1]:8443', 'https://vision.example.com'].map(footerLinkText),
    ['Open the website', 'Open the website', 'Open the website', 'vision.example.com'], 'but not a bare IP address');
  assert.equal((await boss.get('/api/admin/mail/preview?template=nope')).status, 404);

  // A test email uses the edited wording.
  const sent = await boss.post('/api/admin/mail/test', { kind: 'welcome', to: 'boss@example.com' });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.match(sent.body.message, /^Welcome sent to boss@example\.com in [\d.]+ s\.$/);
  await waitFor(() => lastMail('boss@example.com', /^Subject: Hello Asha!/m));
  assert.equal((await boss.post('/api/admin/mail/test', { kind: 'welcome', to: 'not-an-address' })).body.field, 'to');
  assert.equal((await boss.post('/api/admin/mail/test', { kind: 'check', to: 'boss@example.com' })).status, 200);
  await waitFor(() => lastMail('boss@example.com', /^Subject: My Vision 2027 email check/m));

  // Turned off means not sent.
  await boss.put('/api/admin/templates/welcome', { subject: 'Hello {{first_name}}!', message: 'Welcome.', enabled: false });
  assert.equal((await boss.get('/api/admin/templates')).body.templates.find((t) => t.key === 'welcome').enabled, false);
  await registerByMail(app.client(), 'quiet@example.com', 'Quiet Person');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(mailTo('quiet@example.com', /^Subject: Hello/m).length, 0, 'no welcome while the template is off');

  const reset = await boss.post('/api/admin/templates/reset', { key: 'welcome' });
  const restored = reset.body.templates.find((t) => t.key === 'welcome');
  assert.equal(restored.isDefault, true);
  assert.equal(restored.enabled, true);
  assert.match(restored.subject, /^Welcome to \{\{site_name\}\}/);
});

test('the look of emails is checked, saved and used', async () => {
  assert.equal((await boss.put('/api/admin/look', { card: 'red', background: '#FFFFFF', accent: '#000000', text: '#000000', font: 'georgia' })).body.field, 'card');
  assert.equal((await boss.put('/api/admin/look', { card: '#ffffff', background: '#FFFFFF', accent: '#000000', text: '#000000', font: 'comic' })).body.field, 'font');
  const ok = await boss.put('/api/admin/look', { card: '#102030', background: '#000000', accent: '#ffcc00', text: '#ffffff', font: 'segoe', ornament: false });
  assert.deepEqual(ok.body.look, { card: '#102030', background: '#000000', accent: '#FFCC00', text: '#FFFFFF', font: 'segoe', ornament: false });
  const html = String((await boss.get('/api/admin/mail/preview?template=card_ready')).body);
  assert.match(html, /background:#102030;border:1px solid #FFCC00/);
  assert.match(html, /Segoe UI/);
  assert.doesNotMatch(html, /&#10022;/, 'no ornament');
  const { defaults } = (await boss.get('/api/admin/look')).body;
  assert.equal((await boss.put('/api/admin/look', defaults)).status, 200);
});

test('reminders go to everyone without a finished card, at the chosen pace', async () => {
  const partial = app.client();
  await registerByMail(partial, 'partial@example.com', 'Pat Partial');
  const visions = nine();
  for (const i of [6, 7, 8]) visions[i] = { title: '', detail: '' };
  await partial.put('/api/draft', { visions, style: 'minimal' });
  // So far: boss, someone, quiet and partial have no card; new@example.com has one.
  assert.equal((await boss.get('/api/admin/reminders')).body.pending, 4);

  const started = await boss.post('/api/admin/reminders');
  assert.equal(started.status, 202);
  assert.equal(started.body.running, true);
  assert.equal(started.body.total, 4);
  assert.equal((await boss.post('/api/admin/reminders')).status, 409, 'one run at a time');
  const done = await waitFor(async () => { const { body } = await boss.get('/api/admin/reminders'); return !body.running && body; }, 10000);
  assert.deepEqual([done.sent, done.failed], [4, 0]);
  assert.match(decodeMail(lastMail('partial@example.com', /^Subject: Your 2027 vision card is waiting, Pat/m)), /written 6 of 9 visions/);
  assert.match(decodeMail(lastMail('quiet@example.com', /waiting/)), /written 0 of 9 visions/);
  assert.equal(mailTo('new@example.com', /waiting/).length, 0, 'people with a card are left alone');
});

test('theme: checked, served as a stylesheet, used by the page and the sample card', async () => {
  const { body: t } = await boss.get('/api/admin/theme');
  assert.equal(t.theme.fonts, 'poster');
  assert.equal(t.theme.brand, 'Techsara');
  assert.equal(t.presets.length, 6);
  assert.equal((await boss.put('/api/admin/theme', { ...t.theme, colors: { ...t.theme.colors, accent: 'gold' } })).body.field, 'accent');
  assert.equal((await boss.put('/api/admin/theme', { ...t.theme, fonts: 'comic' })).body.field, 'fonts');
  assert.equal((await boss.put('/api/admin/theme', { ...t.theme, effects: { sparkles: 'blizzard' } })).status, 400);
  assert.equal((await boss.put('/api/admin/theme', { ...t.theme, brand: 'x'.repeat(41) })).body.field, 'brand');
  const sampleBefore = (await app.client().get('/sample-luxury.webp')).body;

  const midnight = t.presets.find((p) => p.key === 'midnight');
  const put = await boss.put('/api/admin/theme', { colors: midnight.colors, fonts: 'regal', brand: 'Acme <Ltd>', effects: { scene: false, float: false, glow: true, sparkles: 'off' } });
  assert.equal(put.status, 200);
  const css = String((await app.client().get('/theme.css')).body);
  assert.match(css, /--ivory:#15111F/);
  assert.match(css, /color-scheme:dark/);
  assert.match(css, /--display:"Cinzel"/);
  assert.match(css, /--script:"Great Vibes"/);
  const page = String((await app.client().get('/')).body);
  assert.match(page, /cinzel-latin-600-normal\.woff2/);
  assert.match(page, /<body class="fx-glow" data-sparkles="off" data-scene="off">/);
  assert.match(page, /<span class="org" id="org">Acme &#60;Ltd&#62;<\/span>/, 'the company name is in the header, escaped');
  assert.match(page, /theme-color" content="#15111F"/);
  assert.equal((await boss.get('/api/admin/overview')).body.theme.preset, 'Midnight & Gold');

  // Unsaved colours can be previewed, but only by an admin.
  const preview = encodeURIComponent(JSON.stringify({ ...t.theme, colors: { ...t.theme.colors, background: '#123456' } }));
  assert.match(String((await boss.get(`/theme.css?preview=${preview}`)).body), /--ivory:#123456/);
  assert.doesNotMatch(String((await app.client().get(`/theme.css?preview=${preview}`)).body), /#123456/);

  // The sample card is drawn again with the new fonts.
  const sampleAfter = await app.client().get('/sample-luxury.webp');
  assert.equal(sampleAfter.status, 200);
  assert.notDeepEqual(sampleAfter.body, sampleBefore);

  await boss.put('/api/admin/theme', t.defaults);
  assert.match(String((await app.client().get('/theme.css')).body), /--display:"Anton"/);
  assert.match(String((await app.client().get('/')).body), /data-scene="on"/);
});
