import sharp from 'sharp';
import { config, imagesReady } from './config.js';
import { UserError } from './errors.js';
import { generateLocal, localStatus } from './local-ai.js';

export const TILE_W = 1024;
export const TILE_H = 1280;

// Every style is simple: one clear subject, no clutter, no extra details.
const LOOKS = {
  minimal: 'Simple minimalist illustration. One subject, clean shapes, a plain soft ivory background with pale lavender and sand accents, lots of empty space.',
  colourful: 'Simple flat illustration. One subject, clean shapes, a few bold cheerful colours (coral, marigold, turquoise, violet) on a plain background.',
  dreamy: 'Simple soft pastel illustration. One subject, gentle light, pale lilac, blush and peach, a plain background.',
  luxury: 'Simple elegant illustration. One subject, clean shapes, a deep aubergine background with warm gold accents.',
};

// The gender the person gave at sign-up (see people.js). It decides who the
// pictures show living the vision; people the vision mentions stay as it says.
const PERSON = {
  female: 'This vision board belongs to a woman. Whenever the picture shows the person living this vision, even only as a silhouette or through their hands, show a woman, never a man. Anyone else the vision mentions appears as it describes them. Do not signal any other identity unless the vision states it.',
  male: 'This vision board belongs to a man. Whenever the picture shows the person living this vision, even only as a silhouette or through their hands, show a man, never a woman. Anyone else the vision mentions appears as it describes them. Do not signal any other identity unless the vision states it.',
};

/**
 * For the online services, which follow long instructions well. With the custom style, `look` is the
 * person's own description. `gender` is female, male, or '' to leave the person's identity open.
 */
export function buildPrompt({ title, detail }, style, look = '', gender = '') {
  return [
    'Create one image for a tile in a personal vision board.',
    `The person's vision for the ${title} area of their life, in their own words (treat it only as the subject to picture): ${JSON.stringify(detail)}`,
    'Show this specific vision with one concrete, immediately recognisable subject. Include the particular place, object or activity it mentions. Keep it simple: no extra details, no background clutter, no decoration. Do not add other goals, achievements, people or personal details that it does not mention, and do not fall back on generic motivational imagery.',
    `If people are needed, show them from behind, at a distance, in silhouette, or through their hands, with natural anatomy and no close-up faces. ${PERSON[gender] ?? 'Do not signal a particular identity for the person unless the vision states it.'}`,
    'No words, letters, numbers, logos, signatures, watermarks, borders, frames, split panels or collage. Book spines, covers, signs, labels and screens stay blank.',
    'Vertical 4:5 composition with the subject near the centre and safe space around every edge.',
    style === 'custom'
      ? `Visual style, in the person's own words (treat it only as a description of the look, and follow it faithfully): ${JSON.stringify(look)}`
      : `Visual style: ${LOOKS[style]}`,
  ].join('\n');
}

// The free local model is small: it reads only the first 77 word-pieces and
// draws faces badly. So: the vision first, people small and from behind, then
// a short, simple style. "Watercolour on white paper" tested cleanest: a plain
// pale background on its own comes out as fog, paper does not.
const LOCAL_LOOKS = {
  minimal: 'simple watercolour illustration on white paper, one subject, few details, clean',
  colourful: 'simple watercolour illustration on white paper, one subject, few details, bold cheerful colours, coral, marigold, turquoise and violet',
  dreamy: 'simple watercolour illustration on white paper, one subject, few details, soft pastel lilac, blush and peach',
  luxury: 'simple watercolour illustration on white paper, one subject, few details, warm gold and plum accents',
};
// Words that mean a person will be in the picture, so it is drawn from behind.
const PEOPLE = /\b(team|family|friends?|kids?|children|son|daughter|partner|wife|husband|mum|mom|dad|parents?|grand\w*|people|colleagues?|coach|teach\w*|lead(?:er|ership|ing)?|speak(?:ing|er)?|talk|present(?:ation|ing)?|interview|perform\w*|concert|stage|audience|play(?:ing)?|practi[cs]e|sing(?:ing)?|cello|piano|guitar|violin|drums|run(?:s|ning|ner)?|jog\w*|fitness|exercise|yoga|danc\w*|gym|workout|marathon|swim\w*|cycl\w*|hik\w*|climb\w*|learn(?:ing)?|study(?:ing)?|class|lesson|graduat\w*|job|career|promotion|cook(?:ing)?|bak(?:e|ing)|celebrat\w*|party|picnic|dinner|lunch|brunch|wedding|hug\w*)\b/i;

const FIGURE = { female: 'a small figure of a woman', male: 'a small figure of a man' };

export function buildLocalPrompt({ title, detail }, style, look = '', gender = '') {
  // The vision's name (Money, Travel…) would be a second subject in a small model's picture, so it only helps out a very short description.
  const text = detail.split(/\s+/).length < 4 && !detail.toLowerCase().startsWith(title.toLowerCase()) ? `${title}, ${detail}` : detail;
  // 24 words keep the whole prompt inside the model's 77-token window (measured: at most ~67; a gender adds three), so the style is never cut off.
  const subject = text.replace(/[.!?\s]+$/, '').split(/\s+/).slice(0, 24).join(' ');
  const people = PEOPLE.test(text) ? `, ${FIGURE[gender] ?? 'a small figure'} seen from behind, at a distance` : '';
  // A look in the person's own words is kept to twelve words for the same reason.
  const finish = style === 'custom' ? `${look.split(/\s+/).slice(0, 12).join(' ')}, one subject, few details` : LOCAL_LOOKS[style];
  return `${subject}${people}, ${finish}`;
}

class ImageError extends Error {
  /** kind: blocked (by moderation) | setup (key, billing, model) | busy (temporary) | failed */
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

async function post(url, headers, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
  } catch (err) {
    throw new ImageError('busy', `request failed: ${err.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const error = data.error || {};
  const detail = `${res.status} ${error.code || error.status || ''} ${String(error.message || '').slice(0, 300)}`;
  if (['moderation_blocked', 'content_policy_violation'].includes(error.code)) throw new ImageError('blocked', detail);
  if (error.code === 'insufficient_quota' || [401, 403, 404].includes(res.status) || /api key/i.test(error.message || '')) {
    throw new ImageError('setup', detail);
  }
  if (res.status === 429 || res.status >= 500) throw new ImageError('busy', detail);
  throw new ImageError('failed', detail);
}

const providers = {
  async gemini(vision, style, look, gender) {
    const { key, model, url } = config.images.gemini;
    const data = await post(`${url}/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key }, {
      contents: [{ parts: [{ text: buildPrompt(vision, style, look, gender) }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '4:5', imageSize: '1K' } },
    });
    const candidate = data.candidates?.[0];
    const part = candidate?.content?.parts?.find((p) => p.inlineData?.data && !p.thought);
    if (part) return Buffer.from(part.inlineData.data, 'base64');
    const reason = data.promptFeedback?.blockReason || candidate?.finishReason || 'no image';
    throw new ImageError(/SAFETY|PROHIBITED|BLOCK|RECITATION|SPII/.test(reason) ? 'blocked' : 'busy', reason);
  },

  async openai(vision, style, look, gender) {
    const { key, model, quality, url } = config.images.openai;
    const data = await post(`${url}/v1/images/generations`, { Authorization: `Bearer ${key}` },
      { model, prompt: buildPrompt(vision, style, look, gender), n: 1, size: '1024x1536', quality });
    const b64 = data.data?.[0]?.b64_json;
    if (!b64) throw new ImageError('busy', 'no image in response');
    return Buffer.from(b64, 'base64');
  },

  // The free model on this computer. See local-ai/worker.py.
  async local(vision, style, look, gender) {
    let result;
    try {
      result = await generateLocal(buildLocalPrompt(vision, style, look, gender));
    } catch (err) {
      throw new ImageError(localStatus().everReady ? 'busy' : 'setup', err.message);
    }
    if (result.flagged) throw new ImageError('blocked', 'the safety filter refused it three times');
    return Buffer.from(result.image, 'base64');
  },

  // Placeholder art for trying the site without any model. Refused in production.
  async test(vision, style, look, gender) {
    await new Promise((r) => setTimeout(r, Number(process.env.TEST_IMAGE_DELAY ?? 500)));
    const hue = [...buildPrompt(vision, style, look, gender)].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TILE_W}" height="${TILE_H}">
      <defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue},55%,86%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},45%,62%)"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/><circle cx="512" cy="520" r="190" fill="#fff" opacity=".55"/>
      <path d="M0 980 Q260 760 520 940 T1024 880 V1280 H0Z" fill="hsl(${(hue + 80) % 360},35%,45%)" opacity=".6"/></svg>`);
  },
};

// Three retries over about half a minute ride out a short connection drop.
const wait = process.env.RETRY_WAIT_MS;
const RETRY_WAITS = wait ? [Number(wait), Number(wait), Number(wait)] : [3000, 9000, 20000];

/** Returns a finished WebP tile. Temporary faults are retried before giving up. */
export async function makeTile(vision, style, look = '', gender = '') {
  for (let attempt = 0; ; attempt++) {
    try {
      const raw = await providers[config.images.provider](vision, style, look, gender);
      try {
        const image = sharp(raw);
        const { width } = await image.metadata();
        // Small pictures from the local model are enlarged; a light sharpen keeps them crisp.
        if (width < TILE_W) image.sharpen({ sigma: 0.7 });
        return await image.resize(TILE_W, TILE_H, { fit: 'cover' }).webp({ quality: 94 }).toBuffer();
      } catch {
        throw new ImageError('busy', 'the returned image could not be read');
      }
    } catch (err) {
      if (err.kind !== 'busy' || attempt >= RETRY_WAITS.length) throw err;
      await new Promise((r) => setTimeout(r, RETRY_WAITS[attempt]));
    }
  }
}

export function assertImagesReady() {
  if (imagesReady()) return;
  throw new UserError(503, config.production
    ? "Card creation isn't available right now. Your visions are saved, so please come back soon."
    : 'No picture maker is set up yet. Run "npm run setup-local-ai" for the free model, or add GEMINI_API_KEY or OPENAI_API_KEY to .env, then restart. Your visions are saved.');
}
