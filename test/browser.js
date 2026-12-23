// Walks through the whole site in a real browser: npm run test:browser
// Uses installed Chrome (or BROWSER_CHANNEL=msedge). Screenshots go to SHOTS if set.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const mobile = process.argv.includes('--mobile'); // 360 px: a small phone
const port = mobile ? 4102 : 4101;
const base = `http://localhost:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-e2e-'));
const shots = process.env.SHOTS;
let log = '';
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, SKIP_ENV_FILE: '1', NODE_ENV: 'development', DATA_DIR: dir, PORT: port, BASE_URL: base, IMAGE_PROVIDER: 'test', TEST_IMAGE_DELAY: '900', SMTP_HOST: '', ADMIN_EMAILS: 'asha@example.com' },
});
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; process.stderr.write(d); });
const until = async (fn) => {
  for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`timed out\n${log}`);
};

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
const problems = [];
try {
  await until(() => log.includes('is running'));
  const context = await browser.newContext({ viewport: mobile ? { width: 360, height: 780 } : { width: 1280, height: 860 }, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { // 400s and the 502 are the form checks this walkthrough sets off on purpose.
    if (m.type() === 'error' && !/status of (400|502)/.test(m.text())) problems.push(m.text()); });
  const heading = (text) => page.getByRole('heading', { level: 1, name: text }).waitFor();
  const shot = async (name, fullPage = true) => {
    const spill = await page.evaluate((width) => document.documentElement.scrollWidth - width, page.viewportSize().width);
    assert.ok(spill <= 0, `${name} scrolls sideways by ${spill}px`);
    if (shots) await page.screenshot({ path: path.join(shots, `${mobile ? 'm' : 'd'}-${name}.png`), fullPage });
  };

  // The homepage appears only once its pictures are in: never an empty frame.
  const allPictures = () => page.evaluate(() => [...document.querySelectorAll('main img')].every((i) => i.complete && i.naturalWidth > 0));
  await page.goto(base);
  await heading(/Design your/);
  assert.ok(await allPictures(), 'every picture is loaded by the time the page shows');
  assert.equal(await page.locator('main img').count(), 7);
  await page.locator('#loader').waitFor({ state: 'hidden' });
  await page.locator('.gallery img').last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth), null, { timeout: 60000 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(1000); // the page turns in
  await shot('home');

  // The sign-in is on the landing page itself, and turns over to the code.
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByText('Please enter your name.').waitFor();
  await page.getByLabel('Your name').fill('Asha');
  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByText('Please choose Female, Male or Prefer not to say.').waitFor();
  assert.ok(await page.getByLabel('Female').evaluate((el) => el === document.activeElement), 'the question takes the focus');
  await page.getByLabel('Female').check();
  await page.getByText('Please choose Female').waitFor({ state: 'detached' }); // choosing clears the error
  await shot('signup', false);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByRole('heading', { name: 'Check your email' }).waitFor();
  await page.waitForTimeout(700);
  await shot('code', false);
  const code = (await until(() => log.match(/code for asha@example\.com: (\d{6})/)))[1];
  await page.getByLabel('Your code').fill(code);
  await page.getByRole('button', { name: 'Continue' }).click();

  // Signed in, the home page welcomes Asha and points to the next step.
  await page.getByText('Welcome, Asha').waitFor();
  await heading(/Design your/);
  assert.ok(await allPictures());
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth), null, { timeout: 60000 });
  await page.waitForTimeout(1000);
  await shot('welcome');
  await page.getByRole('link', { name: 'Start my nine visions' }).click();

  // The nine visions are named the same for everyone; each name heads its page and labels its small card.
  const names = ['Career', 'Health', 'Money', 'Travel', 'Learning', 'Relationships', 'Personal Growth', 'Lifestyle', 'Passion'];
  const wishes = ['Lead my own team', 'Run a 10K', 'Pay off my student loan this year', 'See the northern lights', 'Speak Spanish with Abuela', 'Sunday dinners with friends', 'Say yes to public speaking', 'A calm balcony garden', 'Play the cello'];
  for (let i = 0; i < 9; i++) {
    await heading(`Vision ${names[i]}`);
    if (i === 0) {
      assert.deepEqual(await page.locator('.map .front').allTextContents(), names);
      await page.getByRole('button', { name: 'Next vision' }).click(); // nothing written yet
      await page.getByText('Please write a line about your Career vision.').waitFor();
    }
    await page.getByLabel('What do you want to achieve?').fill(`${wishes[i]}.`);
    if (i === 5) {
      await page.getByText('6 of 9 visions completed').waitFor();
      await page.getByText('All changes saved').waitFor();
      await page.waitForTimeout(900); // the small cards finish turning over
      await shot('visions');
      await page.reload(); // progress survives a reload
      await page.getByText('6 of 9 visions completed').waitFor();
      await page.getByRole('button', { name: 'Relationships, written' }).click();
    }
    await page.getByRole('button', { name: i === 8 ? 'Review my visions' : 'Next vision' }).click();
  }
  await heading('Your nine visions');
  assert.deepEqual(await page.locator('.review h3').allTextContents(), names);
  assert.ok(await page.getByLabel('Female').isChecked(), 'the answer from sign-up can be changed here');
  await shot('review');
  await page.getByRole('button', { name: 'Choose a style' }).click();
  await heading('Choose your style');
  await page.getByText('Dreamy photo collage').click();
  await shot('style');
  await page.getByRole('button', { name: 'Generate My Vision Card' }).click();
  await heading('Your dreams are taking shape…');
  await page.getByText(/[1-9] of 9 pictures ready/).waitFor();
  await shot('making');

  await heading('Here’s your 2027, Asha');
  await page.waitForFunction(() => document.querySelector('.art').naturalWidth > 0);
  await page.waitForTimeout(1100); // entrance animation
  await shot('card');
  for (const [name, start] of [['Download PNG', '\x89PNG'], ['Download print-ready PDF', '%PDF']]) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]);
    assert.equal(fs.readFileSync(await download.path()).subarray(0, 4).toString('latin1'), start);
  }
  await page.getByRole('button', { name: 'Save to my account' }).click();
  await page.getByRole('heading', { name: 'Saved to your account' }).waitFor();
  await page.getByRole('button', { name: 'Create a share link' }).click();
  const link = await page.getByLabel('Share link').inputValue();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await visitor.getByRole('heading', { name: 'Asha’s vision for 2027' }).waitFor();
  await page.getByRole('button', { name: 'Turn off this link' }).click();
  await page.getByRole('button', { name: 'Create a share link' }).waitFor();
  await visitor.reload();
  await visitor.getByRole('heading', { name: 'This card isn’t available' }).waitFor();

  await page.getByRole('link', { name: 'Edit and regenerate' }).click();
  await heading('Your nine visions');
  await page.getByLabel('New picture').nth(3).check();
  await page.getByRole('button', { name: 'Choose a style' }).click();
  // A style in Asha's own words: it must be described, and comes with a choice of frame.
  await page.getByText('Your own style').click();
  await page.getByRole('button', { name: 'Generate My Vision Card' }).click();
  await page.getByText('Please describe the look you want').waitFor();
  await page.getByRole('button', { name: 'Pixel art' }).click();
  await page.getByLabel('Describe the look you want').fill('Pixel art, 16-bit, bright and cheerful');
  await page.getByText('Luxury', { exact: true }).click();
  await shot('custom');
  await page.getByRole('button', { name: 'Generate My Vision Card' }).click();
  await heading('Here’s your 2027, Asha');
  await page.getByRole('link', { name: 'Cards', exact: true }).click();
  await heading('My cards');
  assert.equal(await page.locator('.cards li').count(), 2);
  await shot('cards');

  // The admin panel: Asha is an admin on this test server.
  const cssVar = (name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  await page.getByRole('link', { name: 'Admin' }).click();
  await heading('Admin');
  await page.getByText('people registered').waitFor();

  // People: Ravi registers elsewhere, then Asha finds and removes the registration.
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  const { challenge } = await post('/api/auth/start', { mode: 'register', email: 'ravi@example.com', name: 'Ravi Kumar', gender: 'male' });
  await post('/api/auth/verify', { challenge, code: (await until(() => log.match(/code for ravi@example\.com: (\d{6})/)))[1] });
  await page.getByRole('link', { name: 'People', exact: true }).click();
  await heading('People');
  await page.getByText('ravi@example.com').waitFor();
  await page.waitForTimeout(800); // the page turns in
  await shot('admin-people');
  await page.getByLabel('Find someone').fill('RAVI');
  await page.getByText('1 match', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Remove ravi@example.com' }).click();
  await page.getByRole('button', { name: 'Remove registration' }).click();
  await page.getByText('ravi@example.com has been removed.').waitFor();
  await page.getByText('No one matches').waitFor();
  await page.getByLabel('Ask for gender').uncheck();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Sign-up no longer asks for gender.').waitFor();
  await page.getByLabel('Ask for gender').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Sign-up now asks for gender.').waitFor();
  await page.getByRole('link', { name: 'Theme & effects' }).click();
  await heading('Theme & effects');
  await page.getByRole('button', { name: 'Midnight & Gold' }).click();
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--ivory').trim() === '#15111F'); // previewed at once
  await page.getByText('Cinzel & Poppins').click();
  await page.getByLabel('Drifting sparkles').selectOption('lively');
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--display').includes('Cinzel'));
  await shot('admin-theme');
  await page.getByRole('button', { name: 'Save theme' }).click();
  await page.getByText('Theme saved').waitFor();
  await page.reload();
  await heading('Theme & effects');
  assert.equal(await cssVar('--ivory'), '#15111F', 'the saved theme comes with the page');
  assert.ok((await cssVar('--display')).includes('Cinzel'));
  await page.waitForFunction(() => document.body.dataset.sparkles === 'lively' && document.querySelector('#sparkles'));
  await page.getByRole('button', { name: 'Back to the defaults' }).click();
  await page.getByRole('button', { name: 'Save theme' }).click();
  await page.getByText('Theme saved').waitFor();
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--ivory').trim() === '#160D2A'); // the sunset default

  await page.getByRole('link', { name: 'Email & templates' }).click();
  await heading('Email & templates');
  await page.getByLabel('Send emails').check();
  await page.getByLabel('SMTP host').fill('127.0.0.1');
  await page.getByLabel('SMTP port').fill('9'); // nothing listens there, so the test email must fail clearly
  await page.getByLabel('“From” address').fill('My Vision <hello@vision.test>');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Email settings saved').waitFor();
  await page.getByRole('button', { name: 'Send test' }).click();
  await page.getByText('The email service said').waitFor({ timeout: 30000 });
  await page.getByLabel('Template').selectOption('welcome');
  await page.getByRole('button', { name: '{{visions_url}}' }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  await page.frameLocator('#preview-frame').getByText('Hi Asha').waitFor();
  await shot('admin-email', false);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Message').fill('Hello {{nope}}');
  await page.getByRole('button', { name: 'Save template' }).click();
  await page.getByText('isn’t a placeholder').waitFor();
  await page.getByLabel('Send emails').uncheck(); // so the sign-in at the end prints its code again
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Email settings saved.', { exact: true }).waitFor();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await heading(/Design your/);
  await page.goto(`${base}/cards`);
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();

  // The admin panel has a sign-in of its own, and returns to the page asked for.
  await page.goto(`${base}/admin/people`);
  await heading('Admin sign in');
  assert.equal(new URL(page.url()).search, '?next=%2Fadmin%2Fpeople');
  await page.waitForTimeout(800); // the page turns in
  await shot('admin-login', false);
  const codes = () => [...log.matchAll(/code for asha@example\.com: (\d{6})/g)].map((m) => m[1]);
  const sent = codes().length;
  await page.getByLabel('Admin email').fill('asha@example.com');
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByText('If asha@example.com is an admin email, we’ve sent it a 6-digit code.').waitFor();
  await page.getByLabel('Your code').fill(await until(() => codes().length > sent && codes().at(-1)));
  await page.getByRole('button', { name: 'Continue' }).click();
  await heading('People');
  assert.deepEqual(problems, []);
  console.log(`${mobile ? 'Mobile' : 'Desktop'} walkthrough passed`);
} finally {
  await browser.close();
  server.kill();
  await new Promise((r) => server.once('exit', r));
  fs.rmSync(dir, { recursive: true, force: true });
}
