// Stands in for local-ai/worker.py so the server side can be tested in seconds.
import fs from 'node:fs';
import readline from 'node:readline';
import sharp from 'sharp';

const PNG = (await sharp({ create: { width: 16, height: 20, channels: 3, background: '#c9b7e8' } }).png().toBuffer()).toString('base64');
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
say({ status: 'loading', device: 'fake' });
say({ ready: true, device: 'fake', model: process.argv[process.argv.indexOf('--model') + 1] });

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const job = JSON.parse(line);
  if (process.env.FAKE_WORKER_LOG) fs.appendFileSync(process.env.FAKE_WORKER_LOG, `${job.prompt}\n`);
  if (job.prompt.includes('crash me')) process.exit(3);
  if (job.prompt.includes('hang me')) return;
  const flagged = job.prompt.includes('flag me');
  say({ id: job.id, flagged, seconds: 0.01, ...(flagged ? {} : { image: PNG }) });
});
process.stdin.on('end', () => process.exit(0));
