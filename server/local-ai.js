// Talks to local-ai/worker.py: a free, open-source picture model on this computer.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import readline from 'node:readline';
import { config } from './config.js';

const settings = config.images.local;
let worker = null;
let ready = null;
let queue = Promise.resolve();
let seq = 0;
const pending = new Map();
let state = { phase: 'off' };
let everReady = false;

export const localStatus = () => ({ ...state, everReady });
export const localInstalled = () => fs.existsSync(settings.python);

/** Starts the worker (or returns the running one) and resolves when the model is loaded. */
export function startLocal() {
  if (ready) return ready;
  state = { phase: 'starting' };
  fs.mkdirSync(settings.modelsDir, { recursive: true });
  const args = [settings.worker, '--model', settings.model, '--steps', String(settings.steps),
    '--width', String(settings.width), '--height', String(settings.height)];
  const child = spawn(settings.python, args, {
    env: { ...process.env, HF_HOME: settings.modelsDir, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  worker = child;
  ready = new Promise((resolve, reject) => {
    const fail = (message) => {
      if (worker !== child) return;
      worker = null;
      ready = null;
      state = { phase: 'failed', message };
      const err = new Error(message);
      reject(err);
      for (const p of pending.values()) p.reject(err);
      pending.clear();
    };
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.ready) {
        everReady = true;
        state = { phase: 'ready', device: msg.device, model: msg.model };
        resolve();
      } else if (msg.status) {
        state = { phase: msg.status };
      } else if (pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg);
      }
    });
    child.on('error', (err) => fail(`could not start ${settings.python}: ${err.message}`));
    child.on('exit', (code, signal) => fail(`the picture worker stopped (${signal || `exit code ${code}`})`));
  });
  ready.catch(() => {});
  return ready;
}

/** One picture. Jobs run one at a time; the model is the bottleneck anyway. */
export function generateLocal(prompt, guidance = 8, seed = undefined) {
  const run = async () => {
    await startLocal();
    const child = worker;
    const id = String(++seq);
    const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    child.stdin.write(`${JSON.stringify({ id, prompt, guidance, seed })}\n`);
    const timer = setTimeout(() => {
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      p.reject(new Error(`no picture after ${Math.round(settings.timeout / 1000)} s; restarting the worker`));
      child.kill();
    }, settings.timeout);
    try {
      return await result;
    } finally {
      clearTimeout(timer);
    }
  };
  const turn = queue.then(run, run);
  queue = turn.catch(() => {});
  return turn;
}

/** Ends the worker, for shutdown. A later generateLocal() starts a fresh one. */
export function stopLocal() {
  const child = worker;
  if (!child) return;
  worker = null;
  ready = null;
  state = { phase: 'off' };
  child.kill();
}

process.on('exit', stopLocal);
