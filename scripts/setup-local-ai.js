// Installs a free, open-source picture model on this computer: npm run setup-local-ai
// Needs Python 3.11-3.13 or uv (https://docs.astral.sh/uv/). Downloads about 6 GB once.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../server/config.js';

const local = config.images.local;
const venv = path.join(ROOT, 'local-ai', 'venv');
const win = process.platform === 'win32';
const has = (cmd, args = ['--version']) => spawnSync(cmd, args, { stdio: 'ignore', shell: win }).status === 0;

function run(cmd, args, options = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: win, ...options });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} did not finish properly (exit code ${r.status})`);
  return r;
}

console.log('Setting up the free AI picture model. The first time this downloads about 6 GB, so it can take a while.');

try {
  if (!fs.existsSync(local.python)) {
    if (has('uv')) {
      run('uv', ['venv', '--python', '3.12', venv]);
    } else {
      const candidates = win
        ? [['py', ['-3.12']], ['py', ['-3.11']], ['py', ['-3.13']], ['python', []]]
        : [['python3.12', []], ['python3.11', []], ['python3.13', []], ['python3', []]];
      const found = candidates.find(([cmd, args]) => has(cmd, [...args, '--version']));
      if (!found) {
        throw new Error('Python was not found. Install Python 3.12 from https://www.python.org/downloads/ (tick "Add to PATH"), '
          + 'or install uv from https://docs.astral.sh/uv/, then run this again.');
      }
      run(found[0], [...found[1], '-m', 'venv', venv]);
    }
  }
  const pip = (args) => (has('uv') ? run('uv', ['pip', 'install', '--python', local.python, ...args]) : run(local.python, ['-m', 'pip', 'install', ...args]));
  const gpu = has('nvidia-smi');
  console.log(gpu
    ? '\nNVIDIA graphics card found: installing the graphics-card version of PyTorch.'
    : '\nNo NVIDIA graphics card found: installing the processor-only version of PyTorch. Pictures will be slower but still work.');
  if (gpu && !win) pip(['torch']);
  else pip(['torch', '--index-url', gpu ? 'https://download.pytorch.org/whl/cu128' : 'https://download.pytorch.org/whl/cpu']);
  pip(['-r', path.join(ROOT, 'local-ai', 'requirements.txt')]);

  console.log('\nDownloading the model and making a test picture. The bars below show the download.');
  fs.mkdirSync(local.modelsDir, { recursive: true });
  const test = path.join(local.modelsDir, 'test-picture.png');
  const r = run(local.python, [local.worker, '--model', local.model, '--steps', String(local.steps), '--width', String(local.width),
    '--height', String(local.height), '--warmup', test], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, HF_HOME: local.modelsDir, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
  });
  const lines = String(r.stdout).trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const done = lines.find((l) => l.warmup);
  const ready = lines.find((l) => l.ready);
  if (!done || done.flagged) throw new Error('The test picture was not made. Scroll up for the reason.');
  console.log(`\nAll set. Test picture: ${test}`);
  console.log(`On this computer (${ready?.device}) one picture takes about ${Math.ceil(done.seconds)} seconds, so a card takes about ${Math.ceil((done.seconds * 9) / 60)} minutes.`);
  console.log('Restart the site. It uses this model whenever no API key is set; to insist on it, set IMAGE_PROVIDER=local in .env.');
} catch (err) {
  console.error(`\nSetup stopped: ${err.message}`);
  process.exit(1);
}
