import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { NAMES, nine, startApp } from './helpers.js';

const app = await startApp({ IMAGE_PROVIDER: 'test', USER_IMAGES_PER_DAY: '12' });
after(app.stop);

test('sign-in needs the right code, once, with limited tries', async () => {
  const c = app.client();
  assert.equal((await c.post('/api/auth/start', { mode: 'register', email: 'nope', name: 'A' })).status, 400);
  assert.equal((await c.post('/api/auth/start', { mode: 'register', email: 'a@example.com', name: ' ' })).body.field, 'name');
  const { body } = await c.post('/api/auth/start', { mode: 'register', email: 'a@example.com', name: 'Ana', gender: 'female' });
  assert.deepEqual(Object.keys(body).sort(), ['challenge', 'email'], 'the code is never in the response');
  const code = app.codes['a@example.com'];
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await c.post('/api/auth/verify', { challenge: body.challenge, code: wrong })).status, 400);
  const locked = await c.post('/api/auth/verify', { challenge: body.challenge, code });
  assert.equal(locked.status, 400);
  assert.equal(locked.body.expired, true);

  const again = await c.post('/api/auth/start', { mode: 'signin', email: 'a@example.com' });
  const good = { challenge: again.body.challenge, code: app.codes['a@example.com'] };
  const ok = await c.post('/api/auth/verify', good);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await app.client().post('/api/auth/verify', good)).status, 400, 'a code works once');
  await c.post('/api/auth/signout');
  assert.equal((await c.get('/api/draft')).status, 401);
});

test('drafts are validated and other sites cannot make changes', async () => {
  const c = app.client();
  assert.equal((await c.get('/api/draft')).status, 401);
  await c.register('draft@example.com');
  assert.equal((await c.put('/api/draft', { visions: nine().slice(1), style: 'minimal' })).status, 400);
  assert.equal((await c.put('/api/draft', { visions: nine(), style: 'neon' })).status, 400);
  assert.deepEqual((await c.get('/api/draft')).body.visions.map((v) => v.title), NAMES, 'a new draft has the nine names');
  const long = nine();
  long[3].detail = 'x'.repeat(301);
  const tooLong = await c.put('/api/draft', { visions: long, style: 'minimal' });
  assert.equal(tooLong.body.vision, 3);
  assert.match(tooLong.body.error, /^Travel: /);
  const partial = nine();
  partial[8].detail = '';
  assert.equal((await c.put('/api/draft', { visions: partial, style: 'minimal' })).status, 200);
  const saved = (await c.get('/api/draft')).body.visions;
  assert.deepEqual(saved.map((v) => v.title), NAMES, 'titles sent by the browser are ignored');
  assert.deepEqual(saved.map((v) => v.detail), partial.map((v) => v.detail));
  const incomplete = await c.post('/api/cards');
  assert.equal(incomplete.body.vision, 8, 'all nine are required to generate');
  assert.equal(incomplete.body.error, 'Please write your Passion vision first.');
  assert.equal((await c.post('/api/cards', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.post('/api/cards', {}, { 'Content-Type': 'text/plain' })).status, 415);
});

test('card: create, download, save, share, edit, privacy, limits, delete', async () => {
  const c = app.client();
  const other = app.client();
  await c.register('card@example.com', 'Zoë <b>& अनुश्री');
  await other.register('other@example.com');
  const visions = nine();
  await c.put('/api/draft', { visions, style: 'dreamy' });

  const first = await c.post('/api/cards');
  assert.equal(first.status, 202);
  assert.equal((await c.post('/api/cards')).status, 409, 'only one card at a time');
  const { id } = first.body;
  const card = await c.finish(id);
  assert.equal(card.status, 'ready', card.error);
  assert.equal(card.done, 9);
  assert.equal(card.shareUrl, null, 'private by default');
  assert.equal(card.saved, false);

  const png = await c.get(`/api/cards/${id}/card.png`);
  assert.match(png.headers.get('content-disposition'), /attachment; filename="?My-Vision-2027\.png"?/);
  const meta = await sharp(png.body).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.density], ['png', 3508, 2480, 300]);
  const pdf = await c.get(`/api/cards/${id}/card.pdf`);
  const trim = (await PDFDocument.load(pdf.body)).getPage(0).getTrimBox();
  assert.ok(Math.abs(trim.width - 841.9) < 1 && Math.abs(trim.height - 595.2) < 1, 'A4 landscape trim size');

  for (const url of ['', '/card.png', '/card.pdf', '/preview.webp']) {
    assert.equal((await other.get(`/api/cards/${id}${url}`)).status, 404);
    assert.equal((await app.client().get(`/api/cards/${id}${url}`)).status, 401);
  }
  assert.equal((await other.put(`/api/cards/${id}/share`, { enabled: true })).status, 404);

  const on = (await c.put(`/api/cards/${id}/share`, { enabled: true })).body;
  assert.equal(on.saved, true);
  const token = on.shareUrl.match(/^http:\/\/vision\.test\/s\/([\w-]{32})$/)[1];
  const seen = await app.client().get(`/api/shared/${token}`);
  assert.deepEqual(Object.keys(seen.body).sort(), ['name', 'titles', 'year']);
  assert.equal((await app.client().get(`/api/shared/${token}/preview.webp`)).status, 200);
  assert.equal((await c.put(`/api/cards/${id}/share`, { enabled: false })).body.shareUrl, null);
  assert.equal((await app.client().get(`/api/shared/${token}/preview.webp`)).status, 404, 'link dies when turned off');

  // Editing one vision makes one new picture (9 + 1 of 12 used).
  visions[0].detail = 'A changed dream';
  await c.put('/api/draft', { visions, style: 'dreamy' });
  const second = await c.finish((await c.post('/api/cards')).body.id);
  assert.equal(second.status, 'ready');
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM image_usage u JOIN users ON users.id = u.user_id WHERE email = 'card@example.com'").get().n, 10);
  assert.equal((await c.get('/api/cards')).body.cards.length, 2, 'the saved card is kept');
  // Asking for one new picture also works, and replaces the unsaved card.
  const third = await c.finish((await c.post('/api/cards', { fresh: [2] })).body.id);
  assert.equal(third.status, 'ready');
  assert.deepEqual((await c.get('/api/cards')).body.cards.map((x) => x.id), [third.id, id]);
  // A new style needs nine pictures: over the limit.
  await c.put('/api/draft', { visions, style: 'luxury' });
  assert.equal((await c.post('/api/cards')).status, 429);

  assert.equal((await c.del(`/api/cards/${third.id}`)).status, 200);
  assert.equal((await c.del('/api/me')).status, 200);
  assert.deepEqual(fs.readdirSync(path.join(app.dir, 'files')), [], 'no private images are left behind');
  assert.equal((await c.get('/api/me')).body.user, null);
});

test('a style in the person’s own words: checked, kept, and framed as chosen', async () => {
  const c = app.client();
  await c.register('look@example.com');
  const visions = nine();
  assert.equal((await c.put('/api/draft', { visions, style: 'custom', look: 'x'.repeat(161) })).body.field, 'look');
  assert.equal((await c.put('/api/draft', { visions, style: 'custom', look: 'Ink', frame: 'neon' })).status, 400);
  assert.equal((await c.put('/api/draft', { visions, style: 'custom', look: '', frame: 'luxury' })).status, 200, 'an unfinished draft may leave it blank');
  assert.equal((await c.post('/api/cards')).body.field, 'look', 'but a card needs it');
  await c.put('/api/draft', { visions, style: 'custom', look: '  Soft  pencil sketch ', frame: 'luxury' });
  assert.deepEqual((await c.get('/api/draft')).body, { visions: visions.map((v, i) => ({ title: NAMES[i], detail: v.detail })), style: 'custom', look: 'Soft pencil sketch', frame: 'luxury' });
  const card = await c.finish((await c.post('/api/cards')).body.id);
  assert.equal(card.status, 'ready', card.error);
  assert.deepEqual([card.style, card.look, card.frame], ['custom', 'Soft pencil sketch', 'luxury']);
  // The luxury board is dark between the pictures; the four set styles would give ivory or pastel here.
  const png = (await c.get(`/api/cards/${card.id}/card.png`)).body;
  const [r, g, b] = await sharp(png).extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer();
  assert.ok(r < 90 && g < 90 && b < 90, `expected the dark luxury frame, got rgb(${r}, ${g}, ${b})`);
});

test('pages follow the year setting and carry security headers', async () => {
  const page = await app.client().get('/');
  assert.match(String(page.body), /<title>My Vision 2027<\/title>/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await app.client().get('/visions')).status, 200);
  assert.equal((await app.client().get('/.env')).status, 404);
  assert.equal((await app.client().get('/assets/..%2f..%2f.env')).status, 404);
});
