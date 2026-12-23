// Replaces the drawn homepage sample with nine real AI pictures.
// With an API key this makes nine paid images; with the free local model it is free.
// Run with: npm run sample           (all nine)
//           npm run sample -- 6 7    (only pictures 6 and 7, for example after a failure)
import fs from 'node:fs/promises';
import path from 'node:path';
import { config, imagesReady } from '../server/config.js';
import { makeTile } from '../server/images.js';
import { SAMPLE_DIR } from '../server/sample.js';
import { SAMPLE_VISIONS } from '../server/sample-art.js';

if (!imagesReady() || config.images.provider === 'test') {
  console.error('Set up a picture maker first: npm run setup-local-ai, or a GEMINI_API_KEY or OPENAI_API_KEY in .env.');
  process.exit(1);
}
const wanted = process.argv.slice(2).map(Number);
if (wanted.some((n) => !Number.isInteger(n) || n < 1 || n > SAMPLE_VISIONS.length)) {
  console.error(`Give picture numbers from 1 to ${SAMPLE_VISIONS.length}, for example: npm run sample -- 6 7`);
  process.exit(1);
}
const todo = wanted.length ? wanted.map((n) => n - 1) : SAMPLE_VISIONS.map((_, i) => i);
await fs.mkdir(SAMPLE_DIR, { recursive: true });
for (const i of todo) {
  const vision = SAMPLE_VISIONS[i];
  process.stdout.write(`${i + 1}/${SAMPLE_VISIONS.length} ${vision.title}... `);
  try {
    await fs.writeFile(path.join(SAMPLE_DIR, `${i + 1}.webp`), await makeTile(vision, 'minimal'));
    console.log('done');
  } catch (err) {
    const rest = todo.filter((j) => j >= i).map((j) => j + 1).join(' ');
    console.error(`failed: ${err.message}\nMake the remaining pictures with: npm run sample -- ${rest}`);
    process.exit(1);
  }
}
console.log('Restart the site to see the new sample card.');
