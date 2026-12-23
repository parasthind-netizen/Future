// The gender question at sign-up; the admin panel's People page (the switch, the list, removing a registration); the admin sign-in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { nine, startApp } from './helpers.js';

const app = await startApp({ IMAGE_PROVIDER: 'test', ADMIN_EMAILS: 'boss@example.com,root@example.com' });
after(app.stop);
console.error = () => {};

const boss = app.client();
await boss.register('boss@example.com', 'Priya Boss', 'female');
const files = () => fs.readdirSync(path.join(app.dir, 'files')).filter((f) => f.endsWith('.webp') || f.endsWith('.png') || f.endsWith('.pdf'));

test('sign-up asks for gender while the question is on; it can be changed later', async () => {
  const c = app.client();
  assert.equal((await c.get('/api/me')).body.askGender, true, 'on by default');
  const start = (gender) => c.post('/api/auth/start', { mode: 'register', email: 'gita@example.com', name: 'Gita', gender });
  assert.equal((await start(undefined)).body.field, 'gender');
  assert.equal((await start('robot')).body.field, 'gender');
  assert.equal((await start('__proto__')).body.field, 'gender');
  const ok = await start('female');
  assert.equal(ok.status, 200);
  const done = await c.post('/api/auth/verify', { challenge: ok.body.challenge, code: app.codes['gita@example.com'] });
  assert.equal(done.body.user.gender, 'female');
  assert.equal((await c.get('/api/me')).body.user.gender, 'female');
  assert.equal((await app.client().post('/api/auth/start', { mode: 'signin', email: 'gita@example.com' })).status, 200, 'signing in never asks');

  assert.equal((await c.patch('/api/me', { gender: 'robot' })).body.field, 'gender');
  const changed = await c.patch('/api/me', { gender: 'none' });
  assert.deepEqual([changed.body.user.name, changed.body.user.gender], ['Gita', 'none'], 'the name stays when only the gender is sent');
  assert.equal((await c.patch('/api/me', { name: 'Gita R' })).body.user.gender, 'none', 'and the other way round');
});

test('an account without an answer is asked before its first card', async () => {
  // Signing in with a new email makes an account with no name and no gender.
  const c = app.client();
  const begin = await c.post('/api/auth/start', { mode: 'signin', email: 'quick@example.com' });
  await c.post('/api/auth/verify', { challenge: begin.body.challenge, code: app.codes['quick@example.com'] });
  assert.equal((await c.get('/api/me')).body.user.gender, '');
  await c.put('/api/draft', { visions: nine(), style: 'minimal' });
  assert.equal((await c.post('/api/cards')).body.field, 'name');
  await c.patch('/api/me', { name: 'Quinn' });
  assert.equal((await c.post('/api/cards')).body.field, 'gender');
  await c.patch('/api/me', { gender: 'none' });
  assert.equal((await c.finish((await c.post('/api/cards')).body.id)).status, 'ready');
});

test('admins turn the question off and on; off means nobody is asked and nothing is stored', async () => {
  const someone = app.client();
  await someone.register('someone@example.com', 'Sam', 'male');
  assert.equal((await someone.put('/api/admin/signup', { gender: false })).status, 403);
  assert.equal((await boss.put('/api/admin/signup', { gender: 'no' })).body.field, 'gender');
  assert.deepEqual((await boss.put('/api/admin/signup', { gender: false })).body.signup, { gender: false });
  assert.equal((await app.client().get('/api/me')).body.askGender, false);
  assert.deepEqual((await boss.get('/api/admin/overview')).body.signup, { gender: false });

  const c = app.client();
  const res = await c.register('off@example.com', 'Olu', 'robot');
  assert.equal(res.status, 200, 'any answer is ignored while the question is off');
  assert.equal(res.body.user.gender, '');
  await c.put('/api/draft', { visions: nine(), style: 'minimal' });
  assert.equal((await c.finish((await c.post('/api/cards')).body.id)).status, 'ready', 'and no answer is needed for a card');

  assert.deepEqual((await boss.put('/api/admin/signup', { gender: true })).body.signup, { gender: true });
  assert.equal((await app.client().get('/api/me')).body.askGender, true);
});

test('admins list and find people, and remove a registration with everything it made', async () => {
  const asha = app.client();
  await asha.register('asha@example.com', 'Asha Rao', 'female');
  await asha.put('/api/draft', { visions: nine(), style: 'luxury' });
  const card = await asha.finish((await asha.post('/api/cards')).body.id);
  const shared = (await asha.put(`/api/cards/${card.id}/share`, { enabled: true })).body.shareUrl;
  const token = shared.split('/s/')[1];
  assert.equal((await app.client().get(`/api/shared/${token}`)).status, 200);

  assert.equal((await asha.get('/api/admin/people')).status, 403, 'admins only');
  assert.equal((await asha.del(`/api/admin/people/${'x'.repeat(22)}`)).status, 403);
  const { body: list } = await boss.get('/api/admin/people');
  assert.equal(list.total, list.people.length);
  assert.equal(list.people[0].email, 'asha@example.com', 'newest first');
  const row = list.people[0];
  assert.deepEqual([row.name, row.gender, row.visions, row.cards, row.making, row.you], ['Asha Rao', 'female', 9, 1, false, false]);
  const me = list.people.find((p) => p.email === 'boss@example.com');
  assert.deepEqual([me.you, me.admin], [true, true]);
  assert.deepEqual(list.genders, { female: 'Female', male: 'Male', none: 'Prefer not to say' });

  // Found by part of an email or a name, whatever the case; % and _ are only themselves.
  assert.deepEqual((await boss.get('/api/admin/people?q=ASHA')).body.people.map((p) => p.email), ['asha@example.com']);
  assert.deepEqual((await boss.get('/api/admin/people?q=rao')).body.people.map((p) => p.email), ['asha@example.com']);
  const none = (await boss.get('/api/admin/people?q=%25')).body;
  assert.deepEqual([none.people.length, none.matches], [0, 0]);
  assert.equal((await boss.get('/api/admin/people?q=_')).body.matches, 0);

  assert.equal((await boss.del(`/api/admin/people/${me.id}`)).status, 400, 'not your own, from here');
  const before = files().length;
  const removed = await boss.del(`/api/admin/people/${row.id}`);
  assert.deepEqual(removed.body, { ok: true, email: 'asha@example.com' });
  assert.equal((await asha.get('/api/draft')).status, 401, 'signed out at once');
  assert.equal((await app.client().get(`/api/shared/${token}`)).status, 404, 'the share link is gone');
  assert.equal(before - files().length, 3 + 9, 'the card files and nine pictures are deleted');
  assert.equal((await boss.del(`/api/admin/people/${row.id}`)).status, 404);
  assert.equal((await boss.get('/api/admin/people?q=asha')).body.matches, 0);

  // The email can register again, starting fresh.
  const again = app.client();
  assert.equal((await again.register('asha@example.com', 'Asha Rao', 'female')).status, 200);
  assert.deepEqual((await again.get('/api/cards')).body.cards, []);
});

test('a person whose card is being made is removed once it has finished', async () => {
  const c = app.client();
  await c.register('busy@example.com', 'Bea', 'female');
  await c.put('/api/draft', { visions: nine(), style: 'minimal' });
  const { id } = (await c.post('/api/cards')).body;
  const row = (await boss.get('/api/admin/people?q=busy')).body.people[0];
  assert.equal(row.making, true);
  const refused = await boss.del(`/api/admin/people/${row.id}`);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /still being made/);
  await c.finish(id);
  assert.equal((await boss.del(`/api/admin/people/${row.id}`)).status, 200);
});

test('the admin sign-in sends codes only to admins, and answers everyone else the same way', async () => {
  const c = app.client();
  const shape = (body) => Object.keys(body).sort();
  // Not an admin: the same kind of answer, but no code is made or sent, and no account appears.
  const stranger = await c.post('/api/auth/start', { mode: 'admin', email: 'nobody@example.com' });
  assert.equal(stranger.status, 200);
  assert.deepEqual(shape(stranger.body), ['challenge', 'email']);
  assert.equal(app.codes['nobody@example.com'], undefined);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM codes WHERE email = ?').get('nobody@example.com').n, 0);
  const guess = await c.post('/api/auth/verify', { challenge: stranger.body.challenge, code: '123456' });
  assert.equal(guess.body.expired, true);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM users WHERE email = ?').get('nobody@example.com').n, 0);
  assert.equal((await c.post('/api/auth/start', { mode: 'admin', email: 'not an email' })).body.field, 'email');

  // An admin gets a code, whatever the case or spaces, even before having an account, and lands signed in as an admin.
  const admin = await c.post('/api/auth/start', { mode: 'admin', email: ' Root@Example.com ' });
  assert.deepEqual(shape(admin.body), ['challenge', 'email']);
  const done = await c.post('/api/auth/verify', { challenge: admin.body.challenge, code: app.codes['root@example.com'] });
  assert.deepEqual([done.body.user.email, done.body.user.admin], ['root@example.com', true]);
  assert.equal((await c.get('/api/admin/overview')).status, 200);
});
