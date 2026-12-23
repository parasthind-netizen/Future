import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (!process.env.SKIP_ENV_FILE && fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const int = (name, fallback) => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number, got "${raw}"`);
  return n;
};

const dataDir = path.resolve(ROOT, env.DATA_DIR || 'data');
const localPython = env.LOCAL_AI_PYTHON
  || path.join(ROOT, 'local-ai', 'venv', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));

// Which picture maker to use: the one named, else the first one that is set up.
const provider = (env.IMAGE_PROVIDER
  || (env.GEMINI_API_KEY ? 'gemini' : env.OPENAI_API_KEY ? 'openai' : fs.existsSync(localPython) ? 'local' : '')).toLowerCase();

export const config = {
  year: int('VISION_YEAR', 2027),
  port: int('PORT', 3000),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, ''),
  production: env.NODE_ENV === 'production',
  trustProxy: int('TRUST_PROXY', 0),
  dataDir,
  images: {
    provider,
    userPerDay: int('USER_IMAGES_PER_DAY', 45),
    sitePerDay: int('SITE_IMAGES_PER_DAY', 900),
    gemini: {
      key: env.GEMINI_API_KEY,
      model: env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3',
      url: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
    },
    openai: {
      key: env.OPENAI_API_KEY,
      model: env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-flare',
      quality: env.OPENAI_IMAGE_QUALITY || 'medium',
      url: env.OPENAI_BASE_URL || 'https://api.openai.com',
    },
    // A free, open-source model running on this computer. See: npm run setup-local-ai
    local: {
      python: localPython,
      worker: env.LOCAL_AI_WORKER || path.join(ROOT, 'local-ai', 'worker.py'),
      model: env.LOCAL_AI_MODEL || 'SimianLuo/LCM_Dreamshaper_v7',
      steps: int('LOCAL_AI_STEPS', 4),
      width: int('LOCAL_AI_WIDTH', 512),
      height: int('LOCAL_AI_HEIGHT', 640),
      timeout: int('LOCAL_AI_TIMEOUT_MS', 10 * 60_000),
      modelsDir: path.join(dataDir, 'models'),
    },
  },
  // Starting values for email; what an admin saves in the admin panel takes over from these.
  smtp: {
    host: env.SMTP_HOST,
    port: int('SMTP_PORT', 587),
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || 'My Vision <hello@example.com>',
  },
  // People who may open the admin panel, by the email they sign in with.
  admins: (env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
};

if (config.year < 2000 || config.year > 2999) throw new Error('VISION_YEAR must be a four-digit year, such as 2027');
if (!['', 'gemini', 'openai', 'local', 'test'].includes(provider)) throw new Error('IMAGE_PROVIDER must be gemini, openai, local or test');

/** True when pictures can actually be made with the current settings. */
export function imagesReady() {
  if (provider === 'test') return true;
  if (provider === 'local') return fs.existsSync(config.images.local.python);
  return Boolean(provider && config.images[provider]?.key);
}

export function checkProduction() {
  if (!config.production) return;
  const problems = [];
  if (!config.baseUrl.startsWith('https://')) problems.push('BASE_URL must start with https://');
  if (provider === 'test') problems.push('IMAGE_PROVIDER=test is only for local testing');
  else if (!imagesReady()) problems.push('GEMINI_API_KEY or OPENAI_API_KEY is needed, or run: npm run setup-local-ai');
  if (problems.length) throw new Error(`Cannot start in production:\n - ${problems.join('\n - ')}`);
}
