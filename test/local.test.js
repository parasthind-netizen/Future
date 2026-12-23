// The free local model, with a stand-in worker that answers instantly.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { nine, startApp } from './helpers.js';

const log = path.join(os.tmpdir(), `vision-prompts-${process.pid}.txt`);
const app = await startApp({
  IMAGE_PROVIDER: 'local', LOCAL_AI_PYTHON: process.execPath, LOCAL_AI_WORKER: path.resolve('test/fake-worker.js'),
  LOCAL_AI_TIMEOUT_MS: '400', FAKE_WORKER_LOG: log,
});
console.error = () => {};
after(() => { app.stop(); fs.rmSync(log, { force: true }); });

let n = 0;
let c;
let visions;
beforeEach(async () => {
  c = app.client();
  await c.register(`local${n++}@example.com`);
  visions = nine();
  fs.writeFileSync(log, '');
});
const save = (style = 'colourful') => c.put('/api/draft', { visions, style });
const make = async () => c.finish((await c.post('/api/cards')).body.id);

test('a card from the local model, with short prompts in the model’s own format', async () => {
  visions[1].detail = 'Cycle the whole coast road from Lisbon to Porto, camping on the beaches with my brother, stopping at every bakery, a sentence this long is still fine.';
  await save();
  const card = await make();
  assert.equal(card.status, 'ready', card.error);
  const prompts = fs.readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(prompts.length, 9);
  assert.ok(prompts.some((p) => p.startsWith('Something specific number 1, simple watercolour illustration')), 'the person’s own words, without the vision’s name');
  assert.ok(prompts.every((p) => p.split(/\s+/).length <= 60), 'kept short for the 77-token limit');
});

test('the safety filter names the vision; the next try remakes only that one', async () => {
  visions[4].detail = 'please flag me';
  await save();
  const card = await make();
  assert.equal(card.status, 'failed');
  assert.match(card.error, /“Learning”/);
  assert.equal(card.done, 8);
  visions[4].detail = 'a quiet garden';
  await save();
  fs.writeFileSync(log, '');
  assert.equal((await make()).status, 'ready');
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1);
});

test('a crashed or stuck worker is restarted, and the card can be tried again', async () => {
  visions[2].detail = 'crash me';
  await save();
  let card = await make();
  assert.equal(card.status, 'failed');
  assert.match(card.error, /busy right now/);
  visions[2].detail = 'hang me';
  await save();
  card = await make();
  assert.equal(card.status, 'failed', 'a stuck worker is given up on');
  visions[2].detail = 'a calm lake';
  await save();
  card = await make();
  assert.equal(card.status, 'ready', card.error);
  assert.equal(card.done, 9);
});
