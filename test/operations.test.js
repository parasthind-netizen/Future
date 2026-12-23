// Runs the real server as its own process: email delivery, crash recovery, new year, production mode.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fakeSmtp, nine } from './helpers.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-ops-'));
const smtp = await fakeSmtp();
const { mails } = smtp;

const running = new Set();
async function serve(port, env = {}) {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env, SKIP_ENV_FILE: '1', NODE_ENV: 'development', DATA_DIR: dir, PORT: port, BASE_URL: `http://localhost:${port}`,
      VISION_YEAR: '2027', IMAGE_PROVIDER: 'test', TEST_IMAGE_DELAY: '400', SMTP_HOST: '127.0.0.1', SMTP_PORT: smtp.port, ...env,
    },
  });
  running.add(child);
  let log = '';
  await new Promise((resolve, reject) => {
    const read = (d) => { log += d; if (log.includes('is running')) resolve(); };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('exit', () => reject(new Error(log)));
  });
  return () => new Promise((r) => { running.delete(child); child.once('exit', r); child.kill('SIGKILL'); });
}
after(() => {
  for (const c of running) c.kill('SIGKILL');
  smtp.close();
  setTimeout(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }), 300);
});

const call = async (port, method, url, { cookie = '', body } = {}) => {
  const res = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: { cookie, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: await res.json(), setCookie: res.headers.get('set-cookie') };
};
const finish = async (port, cookie, id, ok = (c) => c.status !== 'generating') => {
  for (let i = 0; i < 400; i++) {
    const { body } = await call(port, 'GET', `/api/cards/${id}`, { cookie });
    if (ok(body)) return body;
    await new Promise((r) => setTimeout(r, 75));
  }
  throw new Error('timed out');
};

test('emailed code, crash recovery, then a new year', async () => {
  let stop = await serve(4111);
  const begin = await call(4111, 'POST', '/api/auth/start', { body: { mode: 'register', name: 'Asha', email: 'asha@example.com', gender: 'female' } });
  assert.equal(begin.status, 200);
  assert.equal(mails.length, 1);
  assert.match(mails[0], /To: asha@example\.com/i);
  const code = mails[0].match(/Subject: (\d{6}) is your My Vision 2027 code/)[1];
  const done = await call(4111, 'POST', '/api/auth/verify', { body: { challenge: begin.body.challenge, code } });
  const cookie = done.setCookie.split(';')[0];
  await call(4111, 'PUT', '/api/draft', { cookie, body: { visions: nine(), style: 'luxury' } });
  const { body: { id } } = await call(4111, 'POST', '/api/cards', { cookie });
  await finish(4111, cookie, id, (c) => c.done >= 3);
  await stop(); // killed halfway through

  stop = await serve(4111);
  const broken = (await call(4111, 'GET', `/api/cards/${id}`, { cookie })).body; // still signed in
  assert.equal(broken.status, 'failed');
  assert.match(broken.error, /interrupted/);
  assert.ok(broken.done >= 3);
  const retry = await finish(4111, cookie, (await call(4111, 'POST', '/api/cards', { cookie })).body.id);
  assert.equal(retry.status, 'ready');
  await stop();

  stop = await serve(4111, { VISION_YEAR: '2028' });
  assert.match(await (await fetch('http://127.0.0.1:4111/')).text(), /<title>My Vision 2028<\/title>/);
  assert.ok((await call(4111, 'GET', '/api/draft', { cookie })).body.visions.every((v) => !v.detail), 'a fresh start');
  assert.equal((await call(4111, 'GET', '/api/cards', { cookie })).body.cards[0].year, 2027, 'old cards keep their year');
  await stop();
});

test('production mode starts when complete, with strict settings', async () => {
  const prod = { NODE_ENV: 'production', BASE_URL: 'https://vision.example', TRUST_PROXY: '1', IMAGE_PROVIDER: 'gemini', GEMINI_API_KEY: 'not-real', DATA_DIR: path.join(dir, 'prod') };
  await assert.rejects(serve(4112, { ...prod, SMTP_HOST: '' }), /Email is not set up/, 'no email, no start');
  const stop = await serve(4112, prod);
  const me = await call(4112, 'GET', '/api/me');
  assert.equal(me.body.setup, null, 'setup details are not shown publicly');
  // The test mail server has no encryption, so production must refuse to send a code through it.
  const start = await call(4112, 'POST', '/api/auth/start', { body: { mode: 'signin', email: 'a@example.com' } });
  assert.equal(start.status, 502);
  assert.match(start.body.error, /couldn't send your code/);
  await stop();
});
