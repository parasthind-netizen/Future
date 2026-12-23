// Both AI services are replaced by a local stand-in that follows their published formats.
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import sharp from 'sharp';
import { listen, nine, startApp } from './helpers.js';

const picture = (await sharp({ create: { width: 80, height: 100, channels: 3, background: '#b9a3d9' } }).png().toBuffer()).toString('base64');
let calls = [];
let respond;
const service = await listen((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; }).on('end', () => {
    const call = { url: req.url, headers: req.headers, body: JSON.parse(raw) };
    calls.push(call);
    const [status, body] = respond(call, calls.length);
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
});
const url = `http://127.0.0.1:${service.address().port}`;
const app = await startApp({ IMAGE_PROVIDER: '', GEMINI_API_KEY: 'g-secret', GEMINI_BASE_URL: url, OPENAI_API_KEY: 'o-secret', OPENAI_BASE_URL: url });
const { config } = await import('../server/config.js');
const { buildLocalPrompt, buildPrompt } = await import('../server/images.js');
const { saveSetting } = await import('../server/settings.js');
console.error = () => {};
after(() => { app.stop(); service.close(); });

const gemini = () => [200, { candidates: [{ content: { parts: [{ thought: true, inlineData: { data: 'bad' } }, { text: 'Here' }, { inlineData: { mimeType: 'image/png', data: picture } }] } }] }];
const textOf = (call) => call.body.contents[0].parts[0].text;
let n = 0;
let c;
beforeEach(async () => {
  calls = [];
  config.images.provider = 'gemini';
  c = app.client();
  await c.register(`p${n++}@example.com`);
  await c.put('/api/draft', { visions: nine(), style: 'minimal' });
});
const make = async () => c.finish((await c.post('/api/cards')).body.id);

test('Gemini: nine requests, one per vision, key only in the header', async () => {
  respond = gemini;
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  assert.equal(calls[0].url, '/v1beta/models/gemini-nano-banana-3:generateContent');
  assert.equal(calls[0].headers['x-goog-api-key'], 'g-secret');
  assert.equal(calls[0].body.generationConfig.imageConfig.aspectRatio, '4:5');
  for (const v of nine()) assert.equal(calls.filter((x) => textOf(x).includes(`"${v.detail}"`)).length, 1);
  assert.equal(calls.filter((x) => textOf(x).includes('vision for the Personal Growth area of their life')).length, 1, 'each picture knows its vision’s name');
  assert.ok(!calls.some((x) => textOf(x).includes('Dream')), 'titles sent by the browser are not used');
  assert.ok(!calls.some((x) => textOf(x).includes('Asha')), 'the name is not sent to the AI service');
});

test('OpenAI: documented request and response', async () => {
  config.images.provider = 'openai';
  respond = () => [200, { data: [{ b64_json: picture }] }];
  assert.equal((await make()).status, 'ready');
  assert.equal(calls[0].url, '/v1/images/generations');
  assert.equal(calls[0].headers.authorization, 'Bearer o-secret');
  assert.deepEqual([calls[0].body.model, calls[0].body.size], ['gpt-image-2.5-flare', '1024x1536']);
});

test('a look in the person’s own words replaces the set style in every prompt', async () => {
  config.images.provider = 'openai';
  respond = () => [200, { data: [{ b64_json: picture }] }];
  await c.put('/api/draft', { visions: nine(), style: 'custom', look: 'Soft pencil sketch', frame: 'dreamy' });
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  for (const call of calls) {
    assert.match(call.body.prompt, /in the person's own words[^\n]*"Soft pencil sketch"/);
    assert.doesNotMatch(call.body.prompt, /Simple minimalist|pastel illustration/);
  }
  // Another frame reuses every picture; another description means nine new ones.
  calls = [];
  await c.put('/api/draft', { visions: nine(), style: 'custom', look: 'Soft pencil sketch', frame: 'luxury' });
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 0);
  await c.put('/api/draft', { visions: nine(), style: 'custom', look: 'Bright anime', frame: 'luxury' });
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  // The small local model gets the first twelve words of the same description.
  const local = buildLocalPrompt(nine()[0], 'custom', 'Bright anime with thick black outlines and flat colour fills everywhere all over the place');
  assert.equal(local, 'Something specific number 1, Bright anime with thick black outlines and flat colour fills everywhere all, one subject, few details');
  // A very short description gets the vision's name to help it out.
  assert.match(buildLocalPrompt({ title: 'Money', detail: 'More savings' }, 'minimal'), /^Money, More savings, simple watercolour/);
  assert.match(buildPrompt(nine()[0], 'luxury'), /\nVisual style: Simple elegant illustration/);
});

test('pictures of the person follow the gender given at sign-up, unless it is declined or the question is off', async () => {
  config.images.provider = 'openai';
  respond = () => [200, { data: [{ b64_json: picture }] }];
  const prompts = () => calls.map((x) => x.body.prompt);
  // Registered as female (the test default).
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  for (const p of prompts()) assert.match(p, /show a woman, never a man/);
  // A new answer makes all nine again.
  calls = [];
  assert.equal((await c.patch('/api/me', { gender: 'male' })).body.user.gender, 'male');
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  for (const p of prompts()) assert.match(p, /show a man, never a woman/);
  // "Prefer not to say" leaves the person's identity open, as before the question existed.
  calls = [];
  await c.patch('/api/me', { gender: 'none' });
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 9);
  for (const p of prompts()) {
    assert.doesNotMatch(p, /woman|\bman\b/);
    assert.match(p, /Do not signal a particular identity for the person/);
  }
  // With the question off, a saved answer is ignored: the same neutral pictures are reused.
  await c.patch('/api/me', { gender: 'female' });
  saveSetting('signup', { gender: false });
  calls = [];
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 0);
  saveSetting('signup', { gender: true });
  // The small local model gets the same steer, in its own short words.
  const run = { title: 'Run a 10K', detail: 'Run a 10K race in the spring' };
  assert.match(buildLocalPrompt(run, 'minimal', '', 'male'), /, a small figure of a man seen from behind, at a distance, /);
  assert.match(buildLocalPrompt(run, 'minimal'), /, a small figure seen from behind, at a distance, /);
});

test('temporary faults are retried without the visitor noticing', async () => {
  respond = (_call, i) => (i <= 2 ? [503, { error: { message: 'overloaded' } }] : gemini());
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 11);
});

test('a refused vision is named, and the retry only makes that picture', async () => {
  respond = (call) => (textOf(call).includes('number 4"') ? [200, { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }] : gemini());
  const card = await make();
  assert.equal(card.status, 'failed');
  assert.equal(card.done, 8);
  assert.match(card.error, /“Travel”/);
  calls = [];
  respond = gemini;
  assert.equal((await make()).status, 'ready');
  assert.equal(calls.length, 1);
});

test('a bad key stops early, hides the detail, and costs no allowance', async () => {
  respond = () => [400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid: g-secret' } }];
  const card = await make();
  assert.equal(card.status, 'failed');
  assert.ok(calls.length <= 3);
  assert.doesNotMatch(card.error, /key|secret/i);
  const used = app.db.prepare('SELECT COUNT(*) n FROM image_usage WHERE user_id = (SELECT user_id FROM cards WHERE id = ?)').get(card.id).n;
  assert.equal(used, 0);
});
