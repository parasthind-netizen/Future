import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config, ROOT } from './config.js';
import { composePng } from './compose.js';
import { SAMPLE_VISIONS, sampleScene } from './sample-art.js';
import { onSetting } from './settings.js';
import { currentTheme } from './theme.js';
import { STYLES } from './visions.js';

/** Pictures made by `npm run sample` live here and take over when all nine exist. */
export const SAMPLE_DIR = path.join(ROOT, 'assets', 'sample');

async function tiles() {
  try {
    return await Promise.all(SAMPLE_VISIONS.map((_, i) => fs.readFile(path.join(SAMPLE_DIR, `${i + 1}.webp`))));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return SAMPLE_VISIONS.map((_, i) => sampleScene(i));
  }
}

// One rendering per style and font pairing; a new theme starts afresh.
const cache = new Map();
let warm = false;
onSetting('theme', () => {
  cache.clear();
  if (warm) warmSamples();
});

/**
 * Draws every sample now (about 6 seconds for all four), and again after each theme change, so the
 * first visitor's homepage never waits for them. The server calls this once it is listening.
 */
export function warmSamples() {
  warm = true;
  for (const style of STYLES) samplePreview(style).catch((err) => console.error(`Sample ${style} failed:`, err.message));
}

/** The sample goes through the same composer as real cards, so it follows VISION_YEAR and the chosen fonts. */
export function samplePreview(style = 'minimal') {
  const { fonts } = currentTheme();
  const key = `${style}:${fonts}`;
  if (!cache.has(key)) {
    const work = (async () => {
      const png = await composePng({
        name: 'Maya', year: config.year, style, fonts, titles: SAMPLE_VISIONS.map((v) => v.title), tiles: await tiles(),
      });
      return sharp(png).resize(1400).webp({ quality: 86 }).toBuffer();
    })();
    cache.set(key, work);
    work.catch(() => cache.delete(key));
  }
  return cache.get(key);
}
