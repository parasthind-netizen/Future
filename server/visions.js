import { UserError } from './errors.js';

export const COUNT = 9;
/** The nine visions, the same for everyone: each person writes what they want for each. They are also the titles on the board. */
export const VISION_NAMES = ['Career', 'Health', 'Money', 'Travel', 'Learning', 'Relationships', 'Personal Growth', 'Lifestyle', 'Passion'];
export const DETAIL_MAX = 300;
export const LOOK_MAX = 160;
export const STYLES = ['minimal', 'colourful', 'dreamy', 'luxury'];
/** The four set styles, plus one the person describes in their own words. */
export const ALL_STYLES = [...STYLES, 'custom'];

const clean = (v) => (typeof v === 'string' ? v : '').normalize('NFC')
  .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Accepts unfinished drafts, but always returns exactly nine tidy entries, titled with the nine names whatever was sent. */
export function cleanDraft(input) {
  if (!Array.isArray(input) || input.length !== COUNT) throw new UserError(400, 'A vision card needs exactly nine visions.');
  return input.map((v, i) => {
    const entry = { title: VISION_NAMES[i], detail: clean(v?.detail) };
    if ([...entry.detail].length > DETAIL_MAX) throw new UserError(400, `${VISION_NAMES[i]}: please keep it to ${DETAIL_MAX} characters.`, { vision: i });
    return entry;
  });
}

/** A saved draft, titled with the nine names (drafts saved before the names were fixed had titles of their own). */
export const withNames = (visions) => VISION_NAMES.map((title, i) => ({ title, detail: visions[i]?.detail ?? '' }));

/** The look the person described for the custom style. Blank is fine while the draft is unfinished. */
export function cleanLook(input) {
  const look = clean(input);
  if ([...look].length > LOOK_MAX) throw new UserError(400, `Please keep the style description to ${LOOK_MAX} characters.`, { field: 'look' });
  return look;
}

export function requireLook(style, look) {
  if (style === 'custom' && [...look].length < 3) {
    throw new UserError(400, 'Please describe the look you want for your pictures, in a few words.', { field: 'look' });
  }
}

export function requireComplete(visions) {
  const i = visions.findIndex((v) => !v.detail);
  if (i >= 0) throw new UserError(400, `Please write your ${VISION_NAMES[i]} vision first.`, { vision: i });
}

export const emptyDraft = () => VISION_NAMES.map((title) => ({ title, detail: '' }));
