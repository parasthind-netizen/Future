// The site's look: six colours, a font pairing and a few effects, chosen in the admin panel.
// Everything the stylesheet needs is mixed from the six colours here, so one place decides the palette.
import path from 'node:path';
import { ROOT } from './config.js';
import { UserError } from './errors.js';
import { loadSetting } from './settings.js';

export const COLOR_KEYS = ['background', 'panel', 'text', 'highlight', 'accent', 'link'];
export const COLOR_NAMES = {
  background: 'Background', panel: 'Panels and cards', text: 'Text', highlight: 'Soft highlight', accent: 'Accent (gold)', link: 'Links',
};

export const PRESETS = {
  sunset: { name: 'Sunset Purple', colors: { background: '#160D2A', panel: '#24173F', text: '#F7EFFF', highlight: '#3A2860', accent: '#FFB27A', link: '#C9A7FF' } },
  ivory: { name: 'Ivory & Lavender', colors: { background: '#FBF7EF', panel: '#FFFDF9', text: '#3A2E4F', highlight: '#EAE3F5', accent: '#C79A4B', link: '#6B549A' } },
  blush: { name: 'Blush & Rose', colors: { background: '#FBF3F0', panel: '#FFFBF9', text: '#4A2B38', highlight: '#F7E2E3', accent: '#C9896A', link: '#A4506B' } },
  sage: { name: 'Sage & Cream', colors: { background: '#F6F5EC', panel: '#FDFCF6', text: '#2F3E34', highlight: '#E3EBDC', accent: '#B99A5B', link: '#4E7A5E' } },
  sky: { name: 'Sky & Slate', colors: { background: '#F3F6FA', panel: '#FCFDFF', text: '#243246', highlight: '#E1E9F5', accent: '#C19A5B', link: '#3E6BA8' } },
  midnight: { name: 'Midnight & Gold', colors: { background: '#15111F', panel: '#211A30', text: '#F4ECF7', highlight: '#2E2542', accent: '#D9B768', link: '#CDB7F2' } },
};

/**
 * Font pairings. `display` is for the big titles, `heading` (if given) for the
 * smaller headings, `script` for the name line and the footer, `body` for
 * everything else; `card` names the files the card renderer uses, with a size
 * factor for script faces that run small.
 */
export const FONTS = {
  poster: {
    name: 'Anton & Figtree', note: 'Tall poster capitals for the big titles, with a clean, friendly sans. Cards keep an elegant serif.',
    display: { family: 'Anton', weight: 400, preload: 'anton-latin-400-normal.woff2', sans: true, upper: true },
    heading: { family: 'Figtree', weight: 800, sans: true },
    script: { family: 'Figtree', style: 'normal', weight: 600, scale: 1, sans: true },
    body: { family: 'Figtree' },
    card: { display: ['Playfair Display Semi-Bold', 'PlayfairDisplay[wght].ttf'], script: ['Playfair Display Italic', 'PlayfairDisplay-Italic[wght].ttf', 1] },
  },
  playfair: {
    name: 'Playfair & DM Sans', note: 'A classic editorial serif with a clean, modern sans.',
    display: { family: 'Playfair Display', weight: 600, preload: 'playfair-display-latin-600-normal.woff2' },
    script: { family: 'Playfair Display', style: 'italic', weight: 400, scale: 1 },
    body: { family: 'DM Sans' },
    card: { display: ['Playfair Display Semi-Bold', 'PlayfairDisplay[wght].ttf'], script: ['Playfair Display Italic', 'PlayfairDisplay-Italic[wght].ttf', 1] },
  },
  regal: {
    name: 'Cinzel & Poppins', note: 'Roman capitals with a friendly geometric sans. Names appear in a flowing script.',
    display: { family: 'Cinzel', weight: 600, preload: 'cinzel-latin-600-normal.woff2' },
    script: { family: 'Great Vibes', style: 'normal', weight: 400, scale: 1.4 },
    body: { family: 'Poppins' },
    card: { display: ['Cinzel Semi-Bold', 'Cinzel[wght].ttf'], script: ['Great Vibes', 'GreatVibes-Regular.ttf', 1.3] },
  },
  soft: {
    name: 'Lora & Nunito', note: 'A warm, calligraphic serif with a soft, rounded sans.',
    display: { family: 'Lora', weight: 600, preload: 'lora-latin-600-normal.woff2' },
    script: { family: 'Lora', style: 'italic', weight: 400, scale: 1 },
    body: { family: 'Nunito' },
    card: { display: ['Lora Semi-Bold', 'Lora[wght].ttf'], script: ['Lora Italic', 'Lora-Italic[wght].ttf', 1] },
  },
  modern: {
    name: 'Instrument Serif & Outfit', note: 'A slim, fashionable serif with a light geometric sans.',
    display: { family: 'Instrument Serif', weight: 400, preload: 'instrument-serif-latin-400-normal.woff2' },
    script: { family: 'Instrument Serif', style: 'italic', weight: 400, scale: 1.1 },
    body: { family: 'Outfit' },
    card: { display: ['Instrument Serif', 'InstrumentSerif-Regular.ttf'], script: ['Instrument Serif Italic', 'InstrumentSerif-Italic.ttf', 1.08] },
  },
  classic: {
    name: 'Cormorant & Figtree', note: 'The original pairing: a delicate old-style serif with a plain sans.',
    display: { family: 'Cormorant', weight: 600, preload: 'cormorant-garamond-latin-600-normal.woff2' },
    script: { family: 'Cormorant', style: 'italic', weight: 500, scale: 1.05 },
    body: { family: 'Figtree' },
    card: { display: ['Vision Display', 'VisionDisplay.ttf'], script: ['Vision Script', 'VisionScript.ttf', 1] },
  },
};

export const SPARKLES = ['off', 'few', 'gentle', 'lively'];
export const BRAND_MAX = 40;
export const DEFAULT_THEME = {
  colors: PRESETS.sunset.colors, fonts: 'poster', brand: 'Techsara',
  effects: { scene: true, float: true, glow: true, sparkles: 'few' },
};

/** The theme in use: the saved one (checked when it was saved), else the default. */
export function currentTheme() {
  const saved = loadSetting('theme');
  return saved ? { ...DEFAULT_THEME, ...saved, effects: { ...DEFAULT_THEME.effects, ...saved.effects } } : DEFAULT_THEME;
}

export function cleanTheme(input) {
  const src = input ?? {};
  const colors = {};
  for (const key of COLOR_KEYS) {
    const value = String(src.colors?.[key] ?? '').trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(value)) throw new UserError(400, `${COLOR_NAMES[key]}: please use a colour like #C79A4B.`, { field: key });
    colors[key] = value;
  }
  if (!FONTS[src.fonts]) throw new UserError(400, 'Please choose one of the font pairings.', { field: 'fonts' });
  const effects = src.effects ?? {};
  if (!SPARKLES.includes(effects.sparkles)) throw new UserError(400, 'Please choose a sparkle setting.', { field: 'sparkles' });
  const brand = String(src.brand ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if ([...brand].length > BRAND_MAX) throw new UserError(400, `Please keep the company name to ${BRAND_MAX} characters.`, { field: 'brand' });
  return {
    colors, fonts: src.fonts, brand,
    effects: { scene: Boolean(effects.scene), float: Boolean(effects.float), glow: Boolean(effects.glow), sparkles: effects.sparkles },
  };
}

/** The preset these colours came from, if they still match one. */
export const presetOf = (colors) => Object.keys(PRESETS).find((k) => COLOR_KEYS.every((c) => PRESETS[k].colors[c] === colors[c])) ?? null;

/* ---------- Colour maths ---------- */

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
/** a moved towards b by t (0 to 1). */
export const mix = (a, b, t) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
export function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** The same hue and saturation at another lightness: darker gold for text on light pages, lighter on dark ones. */
function withLightness(hex, l) {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const L = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d) {
    s = L > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return toHex([channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((v) => v * 255));
}

/** Every colour the stylesheet uses, mixed from the six chosen ones. */
export function palette({ background, panel, text, highlight, accent, link }) {
  const dark = luminance(background) < 0.35;
  // The sunset: a pink between the links and the accent, for gradients and the 3D scene.
  const pink = mix(mix(link, accent, 0.5), '#FF6F9C', 0.25);
  return {
    ivory: background,
    paper: panel,
    ink: text,
    'ink-soft': mix(text, background, 0.3),
    lavender: highlight,
    'lavender-mid': mix(highlight, link, 0.22),
    violet: link,
    gold: accent,
    'gold-text': withLightness(accent, dark ? 0.74 : 0.33),
    line: mix(highlight, text, 0.07),
    'field-line': mix(highlight, link, 0.35),
    hover: mix(text, background, 0.15),
    'on-ink': background,
    notice: mix(panel, accent, 0.2),
    'notice-line': mix(panel, accent, 0.45),
    error: dark ? '#F08C98' : '#A3323F',
    // Buttons use the link colour, with whichever of background and text reads better on it.
    'on-violet': contrast(link, background) >= contrast(link, text) ? background : text,
    'violet-hover': mix(link, text, 0.22),
    pink,
    // The main buttons: a sunset gradient on dark themes; on light ones it stays dark enough for light text.
    'btn-grad': dark ? `linear-gradient(110deg, ${link}, ${pink} 55%, ${accent})` : `linear-gradient(110deg, ${link}, ${mix(link, pink, 0.45)})`,
    'bg-rgb': rgb(background).join(' '),
    'panel-rgb': rgb(panel).join(' '),
    'grad-end': mix(background, highlight, 0.5),
    glow: mix(highlight, link, 0.13),
    'shadow-rgb': dark ? '0 0 0' : rgb(text).join(' '),
    scheme: dark ? 'dark' : 'light',
  };
}

/** The stylesheet served at /theme.css: variables only; the layout lives in styles.css. */
export function themeCss(theme) {
  const p = palette(theme.colors);
  const f = FONTS[theme.fonts];
  const vars = Object.entries(p).filter(([k]) => k !== 'scheme').map(([k, v]) => `--${k}:${v}`);
  const stack = ({ family, sans }) => `"${family}",${sans ? 'system-ui,sans-serif' : '"Iowan Old Style",Georgia,serif'}`;
  const heading = f.heading ?? f.display;
  vars.push(
    `--display:${f.display.sans ? `"${f.display.family}",Impact,"Arial Narrow",sans-serif` : stack(f.display)}`,
    `--display-weight:${f.display.weight}`,
    `--display-case:${f.display.upper ? 'uppercase' : 'none'}`,
    `--heading:${stack(heading)}`,
    `--heading-weight:${heading.weight}`,
    `--script:${stack(f.script)}`,
    `--script-style:${f.script.style}`,
    `--script-weight:${f.script.weight}`,
    `--script-scale:${f.script.scale}`,
    `--body:"${f.body.family}",system-ui,sans-serif`,
  );
  return `:root{${vars.join(';')}}\nhtml{color-scheme:${p.scheme}}\n`;
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What the HTML page needs from the theme before any script runs. */
export function pageBits(theme) {
  const f = FONTS[theme.fonts];
  const e = theme.effects;
  const classes = [e.float && 'fx-float', e.glow && 'fx-glow'].filter(Boolean).join(' ');
  const brand = theme.brand ? escapeHtml(theme.brand) : '';
  return {
    themeColor: theme.colors.background,
    preload: `<link rel="preload" href="/fonts/${f.display.preload}" as="font" type="font/woff2" crossorigin>`,
    bodyAttrs: `${classes ? ` class="${classes}"` : ''} data-sparkles="${e.sparkles}" data-scene="${e.scene ? 'on' : 'off'}"`,
    brand: `<span class="org" id="org"${brand ? '' : ' hidden'}>${brand}</span>`,
  };
}

/** The fonts the card renderer uses for a pairing: [Pango face name, file, size factor]. */
export function cardFonts(key) {
  const f = (FONTS[key] ?? FONTS[DEFAULT_THEME.fonts]).card;
  const file = (name) => path.join(ROOT, 'assets', 'fonts', name);
  return {
    display: [f.display[0], file(f.display[1]), 1],
    script: [f.script[0], file(f.script[1]), f.script[2] ?? 1],
    // The small labels on every card: one clean sans, whatever the pairing.
    sans: ['Figtree SemiBold', file('Figtree[wght].ttf'), 1],
  };
}
