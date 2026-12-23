import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

/** Starts the real app in this process with its own empty data folder. */
export async function startApp(env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-test-'));
  Object.assign(process.env, {
    SKIP_ENV_FILE: '1', DATA_DIR: dir, NODE_ENV: 'development', VISION_YEAR: '2027', BASE_URL: 'http://vision.test',
    TEST_IMAGE_DELAY: '5', RETRY_WAIT_MS: '5', SMTP_HOST: '', ADMIN_EMAILS: '', ...env,
  });
  const codes = {};
  const log = console.log;
  console.log = (...args) => {
    const m = String(args[0]).match(/code for (\S+): (\d{6})/);
    if (m) codes[m[1]] = m[2]; else log(...args);
  };
  const { app } = await import('../server/app.js');
  const { db } = await import('../server/db.js');
  const { stopLocal } = await import('../server/local-ai.js');
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;

  function client() {
    let cookie = '';
    const call = async (method, url, body, headers = {}) => {
      const res = await fetch(base + url, {
        method,
        headers: { cookie, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const json = res.headers.get('content-type')?.includes('json');
      return { status: res.status, headers: res.headers, body: json ? await res.json() : Buffer.from(await res.arrayBuffer()) };
    };
    return {
      get: (u) => call('GET', u),
      post: (u, b, h) => call('POST', u, b, h),
      put: (u, b) => call('PUT', u, b),
      patch: (u, b) => call('PATCH', u, b),
      del: (u) => call('DELETE', u),
      async register(email, name = 'Asha', gender = 'female') {
        const { body } = await call('POST', '/api/auth/start', { mode: 'register', email, name, gender });
        return call('POST', '/api/auth/verify', { challenge: body.challenge, code: codes[email] });
      },
      async finish(id) {
        for (let i = 0; i < 600; i++) {
          const { body } = await call('GET', `/api/cards/${id}`);
          if (body.status !== 'generating') return body;
          await new Promise((r) => setTimeout(r, 50));
        }
        throw new Error('card never finished');
      },
    };
  }
  const stop = () => {
    stopLocal();
    server.closeAllConnections();
    server.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { client, codes, db, dir, stop };
}

export const listen = (handler) => new Promise((resolve) => {
  const server = http.createServer(handler).listen(0, '127.0.0.1', () => resolve(server));
});

/** The nine visions are named the same for everyone; whatever title is sent, the server uses these. */
export const NAMES = ['Career', 'Health', 'Money', 'Travel', 'Learning', 'Relationships', 'Personal Growth', 'Lifestyle', 'Passion'];
export const nine = () => Array.from({ length: 9 }, (_, i) => ({ title: `Dream ${i + 1}`, detail: `Something specific number ${i + 1}` }));

/** A minimal mail server that accepts everything and keeps each message's raw text. */
export async function fakeSmtp() {
  const mails = [];
  const server = net.createServer((s) => {
    let inData = false;
    let buffer = '';
    s.on('error', () => {});
    s.write('220 test\r\n');
    s.on('data', (d) => {
      buffer += d;
      for (;;) {
        const end = inData ? buffer.indexOf('\r\n.\r\n') : buffer.indexOf('\r\n');
        if (end < 0) return;
        const chunk = buffer.slice(0, end);
        buffer = buffer.slice(end + (inData ? 5 : 2));
        if (inData) { mails.push(chunk); inData = false; s.write('250 ok\r\n'); }
        else if (/^DATA/i.test(chunk)) { inData = true; s.write('354 go\r\n'); }
        else if (/^QUIT/i.test(chunk)) s.end('221 bye\r\n');
        else s.write('250 ok\r\n');
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, mails, close: () => server.close() };
}

/** Undoes quoted-printable line wrapping and escapes, so text and links can be matched whole. */
export const decodeMail = (raw) => raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** Polls fn until it returns something truthy. */
export async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
}
