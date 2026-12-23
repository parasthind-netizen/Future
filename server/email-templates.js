// The emails the site sends, as templates an admin can edit, and the HTML "card" they are shown in.
import { UserError } from './errors.js';
import { mix } from './theme.js';

export const PLACEHOLDERS = {
  first_name: 'The person’s first name',
  full_name: 'Their full name',
  email: 'Their email address',
  site_name: 'The site name, such as My Vision 2027',
  year: 'The year',
  site_url: 'The site address',
  visions_url: 'The page where they write their visions',
  code: 'The six-digit sign-in code',
  card_url: 'The finished card',
  reason: 'Why the card could not be finished',
  visions_done: 'How many of the nine visions are written',
};
const COMMON = ['first_name', 'full_name', 'email', 'site_name', 'year', 'site_url', 'visions_url'];

export const TEMPLATES = {
  code: {
    name: 'Sign-in code', when: 'Sent every time someone signs in or registers. It cannot be turned off.', required: true,
    placeholders: [...COMMON, 'code'],
    subject: '{{code}} is your {{site_name}} code',
    message: 'Hi {{first_name}},\n\nHere is your sign-in code:\n\n{{code}}\n\nIt works for 10 minutes. If you didn’t ask for it, you can ignore this email.',
  },
  welcome: {
    name: 'Welcome', when: 'Sent once, when a new account is created.',
    placeholders: COMMON,
    subject: 'Welcome to {{site_name}}, {{first_name}}',
    message: 'Hi {{first_name}},\n\nYour account is ready. The next step is the heart of it: write your nine visions for {{year}}. A short title and a line about what you want is all each one needs, and your progress saves as you go.\n\nStart here: {{visions_url}}\n\nSmall steps today. A beautiful year ahead.',
  },
  card_ready: {
    name: 'Card ready', when: 'Sent when a vision card has finished, in case the person left the page while it was being made.',
    placeholders: [...COMMON, 'card_url'],
    subject: 'Your {{site_name}} card is ready',
    message: 'Hi {{first_name}},\n\nYour vision card for {{year}} is finished. Open it to download the PNG or the print-ready PDF, save it to your account, or share it with a private link.\n\nSee your card: {{card_url}}',
  },
  card_failed: {
    name: 'Card not finished', when: 'Sent when a card could not be finished, with the reason.',
    placeholders: [...COMMON, 'reason'],
    subject: 'Your {{site_name}} card needs another try',
    message: 'Hi {{first_name}},\n\nWe couldn’t finish your vision card this time. {{reason}}\n\nYour visions and any finished pictures are kept, so trying again only takes a moment: {{site_url}}/review',
  },
  reminder: {
    name: 'Reminder', when: 'Sent from the admin panel, to everyone who hasn’t finished a card this year.',
    placeholders: [...COMMON, 'visions_done'],
    subject: 'Your {{year}} vision card is waiting, {{first_name}}',
    message: 'Hi {{first_name}},\n\nYou’ve written {{visions_done}} of 9 visions for {{year}}. Finish the rest and your personalised vision card is only a minute away.\n\nContinue here: {{visions_url}}\n\nSmall steps today. A beautiful year ahead.',
  },
};

/** The plain email the "Quick connection check" sends. */
export const CHECK = {
  name: 'Quick connection check',
  subject: '{{site_name}} email check',
  message: 'Hello!\n\nIf you can read this, the email settings for {{site_name}} work.',
};

export const fill = (text, vars) => String(text).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key) => (key in vars ? String(vars[key]) : m));

/** Checks an edited template: tidy text, known placeholders, and the code template keeps its code. */
export function checkTemplate(key, body) {
  const t = TEMPLATES[key];
  if (!t) throw new UserError(404, 'There is no template with that name.');
  const subject = String(body?.subject ?? '').replace(/\s+/g, ' ').trim();
  if (!subject) throw new UserError(400, 'Please write a subject.', { field: 'subject' });
  if (subject.length > 150) throw new UserError(400, 'Please keep the subject to 150 characters.', { field: 'subject' });
  const message = String(body?.message ?? '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!message) throw new UserError(400, 'Please write the message.', { field: 'message' });
  if (message.length > 3000) throw new UserError(400, 'Please keep the message to 3000 characters.', { field: 'message' });
  const allowed = new Set(t.placeholders);
  for (const [field, text] of [['subject', subject], ['message', message]]) {
    for (const m of text.matchAll(/\{\{([^}]*)\}\}/g)) {
      const name = m[1].trim();
      if (!allowed.has(name)) {
        throw new UserError(400, `{{${name}}} isn’t a placeholder this template knows. You can use: ${t.placeholders.map((p) => `{{${p}}}`).join(' ')}`, { field });
      }
    }
  }
  if (key === 'code' && !/\{\{\s*code\s*\}\}/.test(`${subject}\n${message}`)) {
    throw new UserError(400, 'The sign-in code template must include {{code}}, or nobody can sign in.', { field: 'message' });
  }
  return { subject, message };
}

/* ---------- The look of the emails ---------- */

export const LOOK_FONTS = {
  georgia: ['Georgia – classic serif', "Georgia, 'Times New Roman', serif"],
  palatino: ['Palatino – elegant serif', "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif"],
  segoe: ['Segoe UI – modern', "'Segoe UI', Roboto, Helvetica, Arial, sans-serif"],
  trebuchet: ['Trebuchet MS – friendly', "'Trebuchet MS', Helvetica, Arial, sans-serif"],
  verdana: ['Verdana – wide and clear', 'Verdana, Geneva, sans-serif'],
  arial: ['Arial – plain', 'Arial, Helvetica, sans-serif'],
};
export const DEFAULT_LOOK = { card: '#FFFDF9', background: '#FBF7EF', accent: '#C79A4B', text: '#3A2E4F', font: 'georgia', ornament: true };
const LOOK_NAMES = { card: 'Card colour', background: 'Background', accent: 'Accent', text: 'Text colour' };

export function cleanLook(input) {
  const src = input ?? {};
  const look = {};
  for (const key of ['card', 'background', 'accent', 'text']) {
    const value = String(src[key] ?? '').trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(value)) throw new UserError(400, `${LOOK_NAMES[key]}: please use a colour like #C79A4B.`, { field: key });
    look[key] = value;
  }
  if (!LOOK_FONTS[src.font]) throw new UserError(400, 'Please choose one of the fonts.', { field: 'font' });
  return { ...look, font: src.font, ornament: Boolean(src.ornament) };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

/** Text for one paragraph: escaped, line breaks kept, web addresses made into links. */
function inline(text, accent) {
  return text.split(URL_RE).map((part, i) => {
    if (i % 2 === 0) return esc(part).replace(/\n/g, '<br>');
    const [, url, tail] = part.match(/^(.*?)([.,;:!?)]*)$/);
    return `<a href="${esc(url)}" style="color:${accent};text-decoration:underline;">${esc(url)}</a>${esc(tail)}`;
  }).join('');
}

/**
 * The footer link's words: a domain name tells people where the link goes, but a bare IP address
 * (or localhost) only looks odd in an email, so then the link just says what it is.
 */
export function footerLinkText(siteUrl) {
  let host = '';
  try { host = new URL(siteUrl).hostname; } catch { /* not a full address: shown as it is */ }
  return /^[\d.]+$|^\[|^localhost$/i.test(host) ? 'Open the website' : String(siteUrl).replace(/^https?:\/\//, '');
}

/** Plain-text version, for mail apps that show no HTML. */
export const renderText = (message, vars) => `${fill(message, vars)}\n\n${vars.site_name} · ${vars.site_url}`;

/** The HTML email: a card on a soft background, built with tables so Outlook and Gmail agree. */
export function renderHtml({ subject, message }, vars, look) {
  const font = LOOK_FONTS[look.font]?.[1] ?? LOOK_FONTS.georgia[1];
  const muted = mix(look.text, look.background, 0.4);
  const paragraphs = fill(message, { ...vars, code: '{{code}}' }).split(/\n\s*\n/).map((p) => (
    p.trim() === '{{code}}'
      ? `<p style="margin:4px 0 22px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:36px;letter-spacing:8px;font-weight:bold;color:${look.text};">${esc(vars.code ?? '')}</p>`
      : `<p style="margin:0 0 16px;">${inline(p.replaceAll('{{code}}', String(vars.code ?? '')), look.accent)}</p>`
  ));
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(fill(subject, vars))}</title></head>
<body style="margin:0;padding:0;background:${look.background};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${look.background};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="background:${look.card};border:1px solid ${look.accent};border-radius:18px;padding:34px 34px 20px;font-family:${font};font-size:16px;line-height:1.6;color:${look.text};text-align:left;">
${look.ornament ? `<p style="margin:0 0 10px;text-align:center;color:${look.accent};font-size:13px;letter-spacing:6px;">&#10022; &#10022; &#10022;</p>` : ''}
<p style="margin:0;text-align:center;font-size:22px;color:${look.text};">${esc(vars.site_name)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:16px 0 24px;"><div style="border-top:1px solid ${look.accent};font-size:0;line-height:0;">&nbsp;</div></td></tr></table>
${paragraphs.join('\n')}
</td></tr>
<tr><td style="padding:18px 10px;text-align:center;font-family:${font};font-size:12px;color:${muted};">${esc(vars.site_name)} · <a href="${esc(vars.site_url)}" style="color:${muted};">${esc(footerLinkText(vars.site_url))}</a></td></tr>
</table></td></tr></table>
</body></html>`;
}
