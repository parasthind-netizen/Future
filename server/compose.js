import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { cardFonts } from './theme.js';

// A4 landscape at 300 dpi. Every measurement below is in these pixels.
export const W = 3508;
export const H = 2480;
const BLEED = 36; // 3 mm
export const FOOTER = 'Small steps today. A beautiful year ahead.';

// Layers are temporary, so speed matters more than size.
const QUICK = { compressionLevel: 1 };

const escapeXml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Emoji fonts differ between servers, so emoji are left off the printed card. */
export function printable(text) {
  const plain = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u20E3]/gu, '').replace(/\s+/g, ' ').trim();
  return plain || text;
}

/** One line of real text. `spacing` is extra space between letters, as a share of the size. */
async function renderLine(text, { font, size, color, fonts, spacing = 0 }) {
  const [family, fontfile, scale] = fonts[font];
  const px = Math.round(size * scale);
  // Invisible bars give every line the same height, so baselines always match.
  const bar = '<span alpha="1">|</span>';
  const tracked = spacing ? ` letter_spacing="${Math.round(spacing * px * 1024)}"` : '';
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}" font_features="lnum=1"><span${tracked}>${bar}${escapeXml(text)}</span>${bar}</span>`,
      font: `${family} ${px}`,
      fontfile,
      rgba: true,
      dpi: 72,
    },
  }).png(QUICK).toBuffer({ resolveWithObject: true });
  return { input: data, w: info.width, h: info.height };
}

/** Splits on the space that leaves the two lines most even. */
function splitEvenly(text) {
  const words = text.split(' ');
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(...pair.map((p) => [...p].length));
    if (!best || longest < best.longest) best = { pair, longest };
  }
  return best?.pair;
}

/** The lines and size that fit `maxW`: one line, or two when one would have to shrink a lot. */
async function fitText(text, { maxW, lines = 1, ...opts }) {
  const fit = async (parts, size) => {
    const drawn = await Promise.all(parts.map((p) => renderLine(p, { ...opts, size })));
    const widest = Math.max(...drawn.map((d) => d.w));
    return Math.max(12, Math.floor(Math.min(size, (size * maxW) / widest)));
  };
  let parts = [text];
  let size = await fit(parts, opts.size);
  if (lines > 1 && size < opts.size * 0.82) {
    const pair = splitEvenly(text);
    const pairSize = pair ? await fit(pair, Math.round(opts.size * 0.84)) : 0;
    if (pairSize > size) {
      parts = pair;
      size = pairSize;
    }
  }
  const drawn = await Promise.all(parts.map((p) => renderLine(p, { ...opts, size })));
  return { drawn, step: size * 1.08 };
}

/** Real text, centred on (cx, cy), shrunk or wrapped so it never overflows. */
async function textLayers(text, { cx, cy, ...opts }) {
  const { drawn, step } = await fitText(text, opts);
  return drawn.map((d, i) => ({
    input: d.input,
    left: Math.round(cx - d.w / 2),
    top: Math.round(cy - d.h / 2 + (i - (drawn.length - 1) / 2) * step),
  }));
}

const svg = (w, h, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);

/** A picture cropped to fill its place, keeping the part that draws the eye. */
async function photo(buffer, w, h, radius) {
  const img = sharp(buffer).resize(w, h, { fit: 'cover', position: sharp.strategy.attention });
  if (!radius) return img.png(QUICK).toBuffer();
  const mask = svg(w, h, `<rect width="${w}" height="${h}" rx="${radius}" fill="#fff"/>`);
  return img.ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png(QUICK).toBuffer();
}

/** The outline of a strip of torn paper: rough along the edges, rougher at the torn ends. Same seed, same tear. */
function tornPath(w, h, seed, rough = 7) {
  let s = seed % 2147483646 + 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const step = 14;
  const pts = [];
  for (let x = 0; x < w; x += step) pts.push([x, rough * rnd()]);
  for (let y = 0; y < h; y += step / 2) pts.push([w - rough * 2.4 * rnd(), y]);
  for (let x = w; x > 0; x -= step) pts.push([x, h - rough * rnd()]);
  for (let y = h; y > 0; y -= step / 2) pts.push([rough * 2.4 * rnd(), y]);
  return `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`;
}

/** A piece of torn paper with a soft shadow, `pad` pixels bigger than w × h on every side. */
async function paper(w, h, fill, seed, pad = 40) {
  const path = tornPath(w, h, seed);
  const shadow = await sharp(svg(w + pad * 2, h + pad * 2, `<path transform="translate(${pad} ${pad + 10})" d="${path}" fill="#1B1022" opacity=".32"/>`))
    .blur(9).png(QUICK).toBuffer();
  const sheet = svg(w + pad * 2, h + pad * 2, `<defs><linearGradient id="p" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".05"/></linearGradient></defs>
    <path transform="translate(${pad} ${pad})" d="${path}" fill="${fill}"/><path transform="translate(${pad} ${pad})" d="${path}" fill="url(#p)"/>`);
  return sharp(shadow).composite([{ input: sheet }]).png(QUICK).toBuffer();
}

/**
 * The board: nine pictures of different sizes fitted edge to edge, like a
 * collage, with a torn-paper label in the middle. Each box is [left, top,
 * right, bottom] as shares of the card; `tag` is the corner the title sits in.
 * The label covers only the inner corners of the four middle pictures.
 */
const BOXES = [
  { box: [0, 0, 0.25, 0.56], tag: 'bl' },
  { box: [0.25, 0, 0.45, 0.5], tag: 'tl' },
  { box: [0.45, 0, 0.75, 0.5], tag: 'tl' },
  { box: [0.75, 0, 1, 0.36], tag: 'bl' },
  { box: [0, 0.56, 0.25, 1], tag: 'bl' },
  { box: [0.25, 0.5, 0.55, 1], tag: 'bl' },
  { box: [0.55, 0.5, 0.75, 1], tag: 'br' },
  { box: [0.75, 0.36, 1, 0.68], tag: 'bl' },
  { box: [0.75, 0.68, 1, 1], tag: 'bl' },
];
const LABEL = { w: 1460, h: 500 };

const GOLD = '<linearGradient id="gold" x2="1" y2="1"><stop stop-color="#F3DFA6"/><stop offset=".45" stop-color="#C79A4B"/><stop offset=".7" stop-color="#F0D898"/><stop offset="1" stop-color="#B58436"/></linearGradient>';

/** What each style changes: the paper behind, the gaps, rounded corners, and the colours of the label and tags. */
const STYLES = {
  minimal: {
    gap: 18, radius: 0, label: '#F2EADB', ink: '#2A2230', accent: '#8A6A35', tags: ['#F7F1E6'], tagInk: '#2A2230',
    background: (w, h) => svg(w, h, `<rect width="${w}" height="${h}" fill="#F3EEE6"/>`),
  },
  colourful: {
    gap: 22, radius: 16, label: '#FFF8EC', ink: '#4A2A63', accent: '#B23C6B', tags: ['#FFD8C4', '#FFE6A1', '#CBEBDD', '#DDD0F7', '#FFCADC'], tagInk: '#3E2452',
    background: (w, h) => svg(w, h, `<defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#FFE3CC"/><stop offset=".5" stop-color="#FFD9E4"/><stop offset="1" stop-color="#DCD2F8"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#a)"/>`),
  },
  dreamy: {
    gap: 30, radius: 28, label: '#FBF6FC', ink: '#4B3F66', accent: '#7E5F99', tags: ['#FBF6FC'], tagInk: '#4B3F66',
    background: (w, h) => svg(w, h, `<defs><linearGradient id="a" x2=".7" y2="1"><stop stop-color="#EFE7F8"/><stop offset=".5" stop-color="#F9E9E6"/><stop offset="1" stop-color="#DDD3F0"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#a)"/>`),
  },
  luxury: {
    gap: 20, radius: 0, frame: true, label: '#15101C', ink: '#EBCF8E', accent: '#D9B768', tags: ['#15101C'], tagInk: '#EBCF8E',
    background: (w, h) => svg(w, h, `<defs><radialGradient id="a" cy=".4" r=".9"><stop stop-color="#3A2748"/><stop offset="1" stop-color="#160E1F"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#a)"/>`),
  },
};

/** Where box i lands on a card of w × h whose content starts at `o` (the bleed), with even gaps all round. */
function place({ box }, s, o) {
  const g = s.gap;
  const [l, t, r, b] = box;
  const x = Math.round(o + g / 2 + l * (W - g) + g / 2);
  const y = Math.round(o + g / 2 + t * (H - g) + g / 2);
  return { x, y, w: Math.round(o + g / 2 + r * (W - g) - g / 2) - x, h: Math.round(o + g / 2 + b * (H - g) - g / 2) - y };
}

/** A small torn-paper tag with the title in spaced capitals, tipped a little, in one corner of its picture. */
async function tag(title, cell, corner, i, s, fonts) {
  const inset = 34;
  const padX = 30;
  const padY = 18;
  const { drawn, step } = await fitText(title.toUpperCase(), {
    maxW: Math.min(cell.w - inset * 2 - padX * 2, 980), lines: 2, font: 'sans', size: 40, spacing: 0.16, color: s.tagInk, fonts,
  });
  const textW = Math.max(...drawn.map((d) => d.w));
  const textH = drawn[0].h + step * (drawn.length - 1);
  const w = Math.round(textW + padX * 2);
  const h = Math.round(textH + padY * 2);
  const pad = 30;
  const sheet = await sharp(await paper(w, h, s.tags[i % s.tags.length], 7919 * (i + 3), pad)).composite(drawn.map((d, n) => ({
    input: d.input, left: Math.round(pad + (w - d.w) / 2), top: Math.round(pad + padY + n * step),
  }))).png(QUICK).toBuffer();
  const angle = [-1.4, 1.1, -0.8, 1.3, -1.2, 0.9, -1, 1.2, -0.7][i];
  const { data, info } = await sharp(sheet).rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png(QUICK).toBuffer({ resolveWithObject: true });
  const cx = corner.endsWith('l') ? cell.x + inset + w / 2 : cell.x + cell.w - inset - w / 2;
  const cy = corner.startsWith('t') ? cell.y + inset + h / 2 : cell.y + cell.h - inset - h / 2;
  return { input: data, left: Math.round(cx - info.width / 2), top: Math.round(cy - info.height / 2) };
}

async function tile(img, title, i, s, o, fonts) {
  const cell = place(BOXES[i], s, o);
  const layers = [];
  if (s.frame) {
    layers.push({ input: svg(cell.w + 10, cell.h + 10, `<defs>${GOLD}</defs><rect width="${cell.w + 10}" height="${cell.h + 10}" fill="url(#gold)"/>`), left: cell.x - 5, top: cell.y - 5 });
  }
  layers.push({ input: await photo(img, cell.w, cell.h, s.radius), left: cell.x, top: cell.y });
  layers.push(await tag(title, cell, BOXES[i].tag, i, s, fonts));
  return layers;
}

/** The label in the middle: "My Vision 2027", the person's name, and the footer line, on torn paper. */
async function label({ name, year }, s, o, fonts) {
  const pad = 44;
  const left = Math.round(o + (W - LABEL.w) / 2);
  const top = Math.round(o + (H - LABEL.h) / 2);
  const cx = o + W / 2;
  const words = await Promise.all([
    textLayers(`MY VISION ${year}`, { cx, cy: top + 175, maxW: LABEL.w - 170, font: 'display', size: 150, spacing: 0.03, color: s.ink, fonts }),
    textLayers(printable(name).toUpperCase(), { cx, cy: top + 312, maxW: LABEL.w - 220, font: 'sans', size: 50, spacing: 0.34, color: s.ink, fonts }),
    textLayers(FOOTER, { cx, cy: top + 402, maxW: LABEL.w - 220, font: 'script', size: 50, color: s.accent, fonts }),
  ]);
  const rule = svg(240, 6, `<rect width="240" height="3" y="1.5" fill="${s.accent}" opacity=".7"/>`);
  return [
    { input: await paper(LABEL.w, LABEL.h, s.label, 104729, pad), left: left - pad, top: top - pad },
    { input: rule, left: Math.round(cx - 120), top: top + 255 },
    ...words.flat(),
  ];
}

async function render(card, bleed = 0) {
  const s = STYLES[card.style];
  const fonts = cardFonts(card.fonts);
  const w = W + bleed * 2;
  const h = H + bleed * 2;
  const cells = await Promise.all(card.tiles.map((img, i) => tile(img, printable(card.titles[i]), i, s, bleed, fonts)));
  return sharp(s.background(w, h))
    .composite([...cells.flat(), ...(await label(card, s, bleed, fonts))])
    .flatten({ background: '#F3EEE6' })
    .withMetadata({ density: 300 });
}

/** card = { name, year, style, titles[9], tiles[9] (image buffers), fonts (a pairing from theme.js) } */
export async function composePng(card) {
  if (card.tiles.length !== 9 || card.titles.length !== 9) throw new Error('A card needs nine tiles');
  return (await render(card)).png({ compressionLevel: 7 }).toBuffer();
}

export const toPreview = (png) => sharp(png).resize(1754, 1754, { fit: 'inside' }).webp({ quality: 88 }).toBuffer();

/** A4 trim with 3 mm bleed on every side, 300 dpi. */
export async function composePdf(card) {
  const jpeg = await (await render(card, BLEED)).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer();
  const pt = (px) => (px * 72) / 300;
  const doc = await PDFDocument.create();
  doc.setTitle(`My Vision ${card.year}`);
  const page = doc.addPage([pt(W + BLEED * 2), pt(H + BLEED * 2)]);
  const { width, height } = page.getSize();
  page.drawImage(await doc.embedJpg(jpeg), { x: 0, y: 0, width, height });
  page.setBleedBox(0, 0, width, height);
  page.setTrimBox(pt(BLEED), pt(BLEED), pt(W), pt(H));
  return Buffer.from(await doc.save());
}
