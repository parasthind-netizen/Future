// The admin panel: people and the sign-up form, email settings and templates, the look of emails, reminders, and the site's theme.
import { $, $$, api, applyTheme, busy, clearErrors, confirmBox, draw, formError, html, previewTheme, state, toast } from './app.js';

const SECTIONS = [['/admin', 'Overview'], ['/admin/people', 'People'], ['/admin/email', 'Email & templates'], ['/admin/theme', 'Theme & effects']];

function shell(path, title, lead, content) {
  draw(`${title} · Admin`, html`
    <div class="admin">
      <nav class="admin-nav" aria-label="Admin sections">${SECTIONS.map(([href, label]) => html`<a href="${href}" ${href === path ? html`aria-current="page"` : ''}>${label}</a>`)}</nav>
      <div class="admin-main"><div class="intro"><h1>${title}</h1><p>${lead}</p></div>${content}</div>
    </div>`);
}
const denied = () => draw('Admins only', html`
  <div class="narrow intro"><h1>This page is for site admins</h1>
    <p>You’re signed in as ${state.me.user.email}, which isn’t an admin email.</p>
    <p><a class="btn" href="/admin/login?next=${encodeURIComponent(location.pathname)}">Sign in with an admin email</a></p>
    <p>If you look after this site, add the email you sign in with to ADMIN_EMAILS in the .env file and restart the site.</p>
    <p><a href="/">Go to the homepage</a></p></div>`);

/* ---------- Small building blocks ---------- */

const switchRow = (name, label, hint, on, disabled = false) => html`
  <label class="switch-row"><span><b>${label}</b>${hint && html`<small class="soft">${hint}</small>`}</span>
    <input type="checkbox" role="switch" class="switch" name="${name}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
const colorField = (name, label, value, hint) => html`
  <div class="field"><label for="${name}">${label}</label>
    <div class="color-row"><input type="color" id="${name}-pick" value="${value}" aria-label="${label}, colour picker"><input id="${name}" name="${name}" value="${value}" maxlength="7" spellcheck="false" autocomplete="off"></div>
    ${hint && html`<p class="soft small">${hint}</p>`}</div>`;
const option = (value, label, selected) => html`<option value="${value}" ${value === selected ? 'selected' : ''}>${label}</option>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const HEX = /^#[0-9A-F]{6}$/i;

/** Keeps each colour picker and its text box in step. */
function syncColors(form) {
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'color') form.elements[t.id.replace(/-pick$/, '')].value = t.value.toUpperCase();
    else if (t.closest('.color-row') && HEX.test(t.value.trim())) $(`#${t.name}-pick`, form).value = t.value.trim();
  });
}
function setColor(form, name, value) {
  form.elements[name].value = value;
  $(`#${name}-pick`, form).value = value;
}

function openPreview(title, params) {
  const box = $('#preview');
  const frame = $('#preview-frame');
  $('#preview-title').textContent = title;
  frame.src = `/api/admin/mail/preview?${new URLSearchParams(params)}`;
  box.showModal();
  box.addEventListener('close', () => { frame.src = 'about:blank'; }, { once: true });
}

/* ---------- Overview ---------- */

async function overview({ current }) {
  if (!state.me.user.admin) return denied();
  const o = await api('/admin/overview');
  if (!current()) return;
  shell('/admin', 'Admin', `How My Vision ${o.year} is doing, and where to change things.`, html`
    <ul class="stats">
      <li><b>${o.people}</b><span>people registered</span></li>
      <li><b>${o.cards}</b><span>cards finished</span></li>
      <li><b>${o.cardsWeek}</b><span>cards this week</span></li>
      <li><b>${o.imagesToday} <small>of ${o.limits.site}</small></b><span>pictures made today</span></li>
    </ul>
    <section class="panel"><h2>Status</h2>
      <dl class="status-list">
        <div><dt>People</dt><dd>${plural(o.people, 'person has', 'people have')} registered. ${o.signup.gender ? 'Sign-up asks for gender, so pictures show someone like each person.' : 'Sign-up doesn’t ask for gender.'} <a href="/admin/people">Manage</a></dd></div>
        <div><dt>Pictures</dt><dd>${o.images.ready ? `Made by ${o.images.label}.` : 'No picture maker is set up: add a key to .env.'}${o.generating ? ` ${plural(o.generating, 'card is', 'cards are')} being made right now.` : ''}</dd></div>
        <div><dt>Email</dt><dd>${o.mail.ready ? `On, sent through ${o.mail.host}.` : o.mail.enabled ? 'On, but no SMTP host has been entered yet.' : 'Off. On this test site, sign-in codes are printed in the server console.'} <a href="/admin/email">Change</a></dd></div>
        <div><dt>Theme</dt><dd>${o.theme.preset}, ${o.theme.fonts}. <a href="/admin/theme">Change</a></dd></div>
        <div><dt>Reminders</dt><dd>${plural(o.unfinished, 'person hasn’t', 'people haven’t')} finished a card for ${o.year} yet. <a href="/admin/email">Send a reminder</a></dd></div>
        <div><dt>Year</dt><dd>${o.year}. To start a new year, change VISION_YEAR in .env and restart.</dd></div>
        <div><dt>Site address</dt><dd>${o.baseUrl}, the BASE_URL in .env. Email links point here.</dd></div>
      </dl>
    </section>`);
}

/* ---------- People ---------- */

const GENDER_NAMES = { female: 'Female', male: 'Male', none: 'Prefer not to say', '': 'Gender not given' };
const joined = (ms) => new Date(ms).toLocaleDateString(undefined, { dateStyle: 'medium' });

async function people({ current }) {
  if (!state.me.user.admin) return denied();
  const first = await api('/admin/people');
  if (!current()) return;
  shell('/admin/people', 'People', 'What the sign-up form asks, and everyone who has registered.', html`
    <form class="panel" id="signup" novalidate>
      <h2>Sign-up form</h2><p class="lead">Everyone gives their name and email. You can also ask for their gender, so the AI pictures someone like them.</p>
      ${switchRow('gender', 'Ask for gender', 'People choose Female, Male or Prefer not to say. Pictures of the person living each vision then show a woman or a man to match; “Prefer not to say” keeps them neutral. When off, nobody is asked and no picture assumes a gender.', first.signup.gender)}
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn">Save</button></div>
    </form>
    <section class="panel">
      <div class="panel-head"><h2>Registered people</h2><p class="soft" id="people-count" role="status"></p></div>
      <p class="lead">Removing a registration deletes that person’s visions, cards, pictures and share links, and signs them out. They can register again with the same email.</p>
      <div class="field narrow-field"><label for="find">Find someone</label><input id="find" type="search" placeholder="Email or name" autocomplete="off" spellcheck="false"></div>
      <ul class="people" id="people-list"></ul>
    </section>`);

  const signup = $('#signup');
  signup.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(signup);
    busy($('.actions .btn', signup), async () => {
      const { signup: saved } = await api('/admin/signup', { method: 'PUT', body: { gender: signup.elements.gender.checked } });
      state.me.askGender = saved.gender;
      toast(saved.gender ? 'Saved. Sign-up now asks for gender.' : 'Saved. Sign-up no longer asks for gender.');
    }, (err) => formError(signup, err));
  };

  const find = $('#find');
  const list = $('#people-list');
  let rows = [];
  const show = ({ people: found, total, matches }) => {
    rows = found;
    const more = (n) => (n > found.length ? `, ${found.length} shown` : '');
    $('#people-count').textContent = find.value.trim()
      ? (matches ? `${plural(matches, 'match', 'matches')}${more(matches)}` : 'No one matches')
      : (total ? `${total} registered${more(total)}` : 'No one yet');
    list.innerHTML = html`${found.map((p) => html`<li>
      <div class="who"><b>${p.name || 'No name yet'}${p.you ? html` <span class="tag">You</span>` : p.admin && html` <span class="tag">Admin</span>`}</b><span>${p.email}</span></div>
      <p class="facts soft small">${GENDER_NAMES[p.gender] ?? p.gender} · ${p.visions} of 9 visions · ${plural(p.cards, 'card', 'cards')}${p.making ? ', one being made' : ''} · joined ${joined(p.createdAt)}</p>
      ${!p.you && html`<button type="button" class="btn quiet compact" data-id="${p.id}" aria-label="Remove ${p.email}">Remove</button>`}</li>`)}`;
  };
  let asked = 0;
  const load = async () => {
    const mine = ++asked;
    const data = await api(`/admin/people?q=${encodeURIComponent(find.value.trim())}`);
    if (mine === asked && current()) show(data);
  };
  show(first);
  let timer;
  find.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => load().catch((err) => toast(err.message)), 250);
  };
  list.onclick = async (e) => {
    const button = e.target.closest('button[data-id]');
    const p = button && rows.find((r) => r.id === button.dataset.id);
    if (!p) return;
    if (!await confirmBox(`Remove ${p.email}?`, `${p.name || 'This person'}’s visions, cards, pictures and share links will be deleted for good, and they’ll be signed out. They can register again with the same email.`, 'Remove registration')) return;
    busy(button, async () => {
      await api(`/admin/people/${p.id}`, { method: 'DELETE' });
      toast(`${p.email} has been removed.`);
      await load();
    });
  };
}

/* ---------- Email & templates ---------- */

async function email({ current }) {
  if (!state.me.user.admin) return denied();
  const [mail, { templates }, lookData, reminders] = await Promise.all([api('/admin/mail'), api('/admin/templates'), api('/admin/look'), api('/admin/reminders')]);
  if (!current()) return;
  const { year, user } = state.me;
  const look = lookData.look;
  const edits = new Map(templates.map((t) => [t.key, { ...t }]));
  let key = 'code';

  shell('/admin/email', 'Email & templates', 'Sign-in codes, notifications and reminders: where they are sent from, what they say and how they look.', html`
    <div class="two">
      <form class="panel" id="smtp" novalidate>
        <h2>Email (SMTP)</h2><p class="lead">Works with Microsoft 365, Google Workspace, Amazon SES, Resend, Postmark or any SMTP service.</p>
        ${switchRow('enabled', 'Send emails', mail.production ? 'Sign-in codes and notifications.' : 'Sign-in codes and notifications. While off on this test site, codes are printed in the server console.', mail.enabled)}
        <div class="grid-2">
          <div class="field"><label for="host">SMTP host</label><input id="host" name="host" value="${mail.host}" placeholder="smtp.office365.com" autocomplete="off"></div>
          <div class="field"><label for="port">SMTP port</label><input id="port" name="port" inputmode="numeric" value="${mail.port}"></div>
          <div class="field"><label for="user">SMTP username</label><input id="user" name="user" value="${mail.user}" autocomplete="off"></div>
          <div class="field"><label for="pass">SMTP password / app password</label><input id="pass" name="pass" type="password" autocomplete="new-password" placeholder="${mail.hasPassword ? '•••••••• (saved – leave blank to keep)' : ''}"></div>
        </div>
        ${switchRow('secure', 'Use SSL/TLS from the start (port 465)', 'Leave off for port 587 (STARTTLS).', mail.secure)}
        <div class="field"><label for="from">“From” address</label><input id="from" name="from" value="${mail.from}" placeholder="My Vision <hello@yourdomain.com>"></div>
        <div class="field"><label for="perMinute">Emails per minute (reminders to many people)</label><input id="perMinute" name="perMinute" class="short" inputmode="numeric" value="${mail.perMinute}">
          <p class="soft small">Gmail and Microsoft 365 refuse big bursts, so reminders go out at this pace. 20 is safe; Microsoft 365 allows up to 30.</p></div>
        <p class="soft small">Links in emails point to <b>${mail.siteUrl}</b>, the BASE_URL in .env.</p>
        <p class="error" role="alert"></p>
        <div class="actions"><button class="btn">Save changes</button></div>
      </form>

      <form class="panel" id="tpl" novalidate>
        <div class="panel-head"><h2>Notification templates</h2><button type="button" class="btn quiet compact" id="reset-all">Restore all defaults</button></div>
        <p class="lead">Click a placeholder to add it to the message. Each one is filled in for the person the email goes to.</p>
        <div class="chips" id="placeholders"></div>
        <div class="field"><label for="tkey">Template</label><select id="tkey" name="key">${templates.map((t) => option(t.key, t.name, key))}</select></div>
        <p class="soft small" id="twhen"></p>
        <div class="field"><label for="subject">Subject</label><input id="subject" name="subject" maxlength="150"></div>
        <div class="field"><label for="message">Message</label><textarea id="message" name="message" maxlength="3000" rows="9"></textarea></div>
        <div id="tswitch"></div>
        <p class="error" role="alert"></p>
        <div class="actions"><button class="btn">Save template</button><button type="button" class="btn quiet" id="preview-tpl">Preview</button><button type="button" class="btn quiet" id="reset-one">Restore default</button></div>
      </form>
    </div>

    <div class="two">
      <form class="panel" id="test" novalidate>
        <h2>Send a test email</h2><p class="lead">Check the settings before anyone else does.</p>
        <div class="field"><label for="kind">What to send</label><select id="kind" name="kind">${option('check', 'Quick connection check', 'check')}${templates.map((t) => option(t.key, `${t.name} (with sample details)`, 'check'))}</select></div>
        <div class="field"><label for="to">Send to</label><input id="to" name="to" type="email" inputmode="email" value="${user.email}"></div>
        <p class="soft small" id="test-note">A short plain email that checks the SMTP settings work.</p>
        <p class="error" role="alert"></p>
        <div class="actions"><button class="btn">Send test</button><button type="button" class="btn quiet" id="preview-test">Preview</button></div>
      </form>

      <form class="panel" id="look" novalidate>
        <h2>Email look</h2><p class="lead">Every email is a card on a soft background. These colours and the font apply to all of them.</p>
        <div class="grid-2">
          ${colorField('card', 'Card colour', look.card)}
          ${colorField('background', 'Background around the card', look.background)}
          ${colorField('accent', 'Accent – border, lines, links', look.accent)}
          ${colorField('text', 'Text colour', look.text)}
        </div>
        <div class="field"><label for="font">Font</label><select id="font" name="font">${lookData.fonts.map((f) => option(f.key, f.name, look.font))}</select>
          <p class="soft small">These fonts are installed on almost every computer and phone, so Gmail and Outlook show them exactly.</p></div>
        ${switchRow('ornament', 'Three small stars above the title', '', look.ornament)}
        <p class="error" role="alert"></p>
        <div class="actions"><button class="btn">Save look</button><button type="button" class="btn quiet" id="preview-look">Preview the look</button></div>
      </form>
    </div>

    <section class="panel" id="reminders">
      <h2>Reminders</h2>
      <p class="lead" id="rem-lead"></p>
      <p class="status" id="rem-status" role="status"></p>
      <div class="actions"><button class="btn" id="send-reminders"></button></div>
    </section>`);

  /* SMTP */
  const smtp = $('#smtp');
  // Each common port has one right SSL/TLS setting, so typing the port sets it.
  smtp.elements.port.oninput = () => {
    const port = Number(smtp.elements.port.value);
    if (port === 465 || port === 587) smtp.elements.secure.checked = port === 465;
  };
  smtp.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(smtp);
    const f = smtp.elements;
    const body = { enabled: f.enabled.checked, host: f.host.value, port: Number(f.port.value), user: f.user.value, pass: f.pass.value, secure: f.secure.checked, from: f.from.value, perMinute: Number(f.perMinute.value) };
    busy($('button', smtp), async () => {
      const saved = await api('/admin/mail', { method: 'PUT', body });
      f.pass.value = '';
      f.pass.placeholder = saved.hasPassword ? '•••••••• (saved – leave blank to keep)' : '';
      state.me.setup && (state.me.setup.mail = saved.enabled && Boolean(saved.host));
      // Gmail sends from the signed-in account unless the address is one of its "Send mail as" aliases.
      const fromAddress = (saved.from.match(/<([^>]+)>/)?.[1] ?? saved.from).trim().toLowerCase();
      const gmail = /(^|\.)(gmail|googlemail)\.com$/i.test(saved.host);
      toast(gmail && saved.user && fromAddress !== saved.user.toLowerCase()
        ? `Saved. Note: Gmail sends from ${saved.user} unless the “From” address is set up in Gmail as an alias.`
        : saved.enabled && saved.host ? 'Email settings saved. Send yourself a test to be sure.' : 'Email settings saved.');
      refreshReminders();
    }, (err) => formError(smtp, err));
  };

  /* Templates */
  const tpl = $('#tpl');
  const lookForm = $('#look');
  const lookFromForm = () => {
    const f = lookForm.elements;
    return { card: f.card.value.trim(), background: f.background.value.trim(), accent: f.accent.value.trim(), text: f.text.value.trim(), font: f.font.value, ornament: f.ornament.checked };
  };
  const showTemplate = (k) => {
    key = k;
    const t = edits.get(k);
    tpl.elements.key.value = k;
    tpl.elements.subject.value = t.subject;
    tpl.elements.message.value = t.message;
    $('#twhen').textContent = t.when;
    $('#placeholders').innerHTML = html`${t.placeholders.map((p) => html`<button type="button" class="chip" title="${p.help}" data-token="${p.token}">${p.token}</button>`)}`;
    $('#tswitch').innerHTML = t.required
      ? html`<p class="soft small">Sign-in codes are always sent, because nobody can sign in without one.</p>`
      : switchRow('enabled', 'Send this email', '', t.enabled);
    $('#reset-one').disabled = t.isDefault && t.enabled;
    clearErrors(tpl);
  };
  const takeTemplates = (data) => {
    for (const t of data.templates) edits.set(t.key, { ...t });
    showTemplate(key);
  };
  showTemplate(key);
  tpl.elements.key.onchange = () => showTemplate(tpl.elements.key.value);
  tpl.oninput = (e) => {
    if (e.target.name === 'key') return;
    const t = edits.get(key);
    t.subject = tpl.elements.subject.value;
    t.message = tpl.elements.message.value;
    if (e.target.name === 'enabled') t.enabled = e.target.checked;
    $('#reset-one').disabled = false;
  };
  $('#placeholders').onclick = (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const box = tpl.elements.message;
    box.setRangeText(chip.dataset.token, box.selectionStart, box.selectionEnd, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
  };
  tpl.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(tpl);
    const t = edits.get(key);
    busy($('.actions .btn', tpl), async () => {
      takeTemplates(await api(`/admin/templates/${key}`, { method: 'PUT', body: { subject: t.subject, message: t.message, enabled: t.enabled } }));
      toast(`${t.name} template saved.`);
    }, (err) => formError(tpl, err));
  };
  $('#reset-one').onclick = (e) => busy(e.target, async () => {
    if (!await confirmBox('Restore this template?', `The ${edits.get(key).name} subject and message go back to the original wording.`, 'Restore')) return;
    takeTemplates(await api('/admin/templates/reset', { method: 'POST', body: { key } }));
    toast('Template restored.');
  });
  $('#reset-all').onclick = (e) => busy(e.target, async () => {
    if (!await confirmBox('Restore all templates?', 'Every subject and message goes back to the original wording, and every notification is turned on.', 'Restore all')) return;
    takeTemplates(await api('/admin/templates/reset', { method: 'POST', body: {} }));
    toast('All templates restored.');
  });
  $('#preview-tpl').onclick = () => {
    const t = edits.get(key);
    openPreview(`${t.name}: preview with sample details`, { template: key, subject: t.subject, message: t.message, look: JSON.stringify(lookFromForm()) });
  };

  /* Test email */
  const test = $('#test');
  const notes = { check: 'A short plain email that checks the SMTP settings work.' };
  test.elements.kind.onchange = () => {
    const k = test.elements.kind.value;
    $('#test-note').textContent = notes[k] || `The ${edits.get(k).name} email as it is now, filled in with sample details.`;
  };
  test.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(test);
    busy($('.actions .btn', test), async () => {
      const { message } = await api('/admin/mail/test', { method: 'POST', body: { kind: test.elements.kind.value, to: test.elements.to.value } });
      toast(message);
    }, (err) => formError(test, err));
  };
  $('#preview-test').onclick = () => {
    const k = test.elements.kind.value;
    const t = k === 'check' ? { subject: undefined, message: undefined } : edits.get(k);
    const params = { template: k, look: JSON.stringify(lookFromForm()) };
    if (t.subject !== undefined) Object.assign(params, { subject: t.subject, message: t.message });
    openPreview(k === 'check' ? 'Quick connection check: preview' : `${t.name}: preview with sample details`, params);
  };

  /* Look */
  syncColors(lookForm);
  lookForm.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(lookForm);
    busy($('.actions .btn', lookForm), async () => {
      const { look: saved } = await api('/admin/look', { method: 'PUT', body: lookFromForm() });
      for (const k of ['card', 'background', 'accent', 'text']) setColor(lookForm, k, saved[k]);
      toast('Email look saved.');
    }, (err) => formError(lookForm, err));
  };
  $('#preview-look').onclick = () => {
    const t = edits.get(key);
    openPreview('Email look: preview', { template: key, subject: t.subject, message: t.message, look: JSON.stringify(lookFromForm()) });
  };

  /* Reminders */
  const remButton = $('#send-reminders');
  const remStatus = $('#rem-status');
  let remTimer;
  const showReminders = (r) => {
    const perMinute = Number(smtp.elements.perMinute.value) || mail.perMinute;
    $('#rem-lead').textContent = `${r.pending} ${r.pending === 1 ? 'person hasn’t' : 'people haven’t'} finished a card for ${year}. Each gets the Reminder template, at ${perMinute} emails a minute.`;
    remStatus.textContent = r.running
      ? `Sending… ${r.sent + r.failed} of ${r.total} done.`
      : r.finishedAt ? `Last run: ${r.sent} sent${r.failed ? `, ${r.failed} failed (see the server log)` : ''}.` : '';
    remButton.textContent = r.running ? 'Sending…' : `Send reminders to ${r.pending} ${r.pending === 1 ? 'person' : 'people'}`;
    remButton.disabled = r.running || !r.pending;
    clearTimeout(remTimer);
    if (r.running) remTimer = setTimeout(refreshReminders, 2000);
  };
  async function refreshReminders() {
    if (!current()) return;
    try { showReminders(await api('/admin/reminders')); } catch { /* shown again on the next refresh */ }
  }
  showReminders(reminders);
  remButton.onclick = async () => {
    const r = await api('/admin/reminders');
    if (!await confirmBox('Send reminders?', `${r.pending} ${r.pending === 1 ? 'person gets' : 'people get'} the Reminder email now. This can’t be undone.`, 'Send reminders')) return;
    busy(remButton, async () => showReminders(await api('/admin/reminders', { method: 'POST' })), (err) => { remStatus.textContent = err.message; });
  };
}

/* ---------- Theme & effects ---------- */

async function theme({ current }) {
  if (!state.me.user.admin) return denied();
  const data = await api('/admin/theme');
  if (!current()) return;
  const { theme: saved, presets, fonts, colorKeys, defaults } = data;
  const { year } = state.me;
  const HINTS = {
    background: 'Behind everything.', panel: 'Forms, cards and dialogs.', text: 'Headings and body text.',
    highlight: 'Soft tints: finished visions, progress, hover.', accent: 'Step numbers, focus rings and the year in the logo.', link: 'Links, switches and chosen options.',
  };
  shell('/admin/theme', 'Theme & effects', 'Colours, fonts and movement for the whole site. This page previews your choices as you make them; visitors see them once you save.', html`
    <form novalidate>
      <section class="panel"><h2>Company name</h2><p class="lead">Shown at the top of every page, next to “My Vision ${year}”. Leave it empty to show only the site’s name.</p>
        <div class="field narrow-field"><label for="brand">Company name</label><input id="brand" name="brand" maxlength="40" autocomplete="organization" value="${saved.brand}"></div>
      </section>
      <section class="panel"><h2>Quick presets</h2><p class="lead">Start from one of these, then adjust any colour below.</p>
        <div class="presets">${presets.map((p) => html`<button type="button" class="preset" data-key="${p.key}"><span class="dots">${[p.colors.background, p.colors.text, p.colors.accent, p.colors.link].map((c) => html`<i data-color="${c}"></i>`)}</span>${p.name}</button>`)}</div>
      </section>
      <section class="panel"><h2>Colours</h2><p class="lead">Six colours; every other shade on the site is mixed from them.</p>
        <div class="grid-2">${colorKeys.map(({ key, name }) => colorField(key, name, saved.colors[key], HINTS[key]))}</div>
      </section>
      <section class="panel"><h2>Fonts</h2><p class="lead">Headings, the name line and the text, on the site and on every card made from now on.</p>
        <fieldset class="pairs"><legend class="sr">Font pairing</legend>${fonts.map((f) => html`
          <label class="pair pair-${f.key}"><input type="radio" name="fonts" value="${f.key}" ${saved.fonts === f.key ? 'checked' : ''}>
            <span class="pair-title">My Vision ${year}</span><span class="pair-script">Small steps today. A beautiful year ahead.</span>
            <span class="pair-body"><b>${f.name}</b>${f.note}</span></label>`)}</fieldset>
      </section>
      <section class="panel"><h2>Effects</h2>
        ${switchRow('scene', 'Moving 3D sunset', 'Silk folds, a low sun and drifting hills behind every page, brightest on the landing pages. People who ask their device for less motion see it still.', saved.effects.scene)}
        ${switchRow('float', 'Floating sample boards', 'The fan of sample boards on the landing page sways gently in 3D.', saved.effects.float)}
        ${switchRow('glow', 'Soft glow behind the sample boards', '', saved.effects.glow)}
        <div class="field"><label for="sparkle-level">Drifting sparkles</label>
          <select id="sparkle-level" name="sparkles">${[['off', 'Off'], ['few', 'A few'], ['gentle', 'Gentle'], ['lively', 'Lively']].map(([v, l]) => option(v, l, saved.effects.sparkles))}</select>
          <p class="soft small">Tiny gold lights rising slowly across every page. People who ask their device for less motion never see them.</p></div>
      </section>
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn">Save theme</button><button type="button" class="btn quiet" id="defaults">Back to the defaults</button></div>
    </form>`);
  $$('.dots i').forEach((i) => { i.style.background = i.dataset.color; });

  const form = $('.admin-main form');
  syncColors(form);
  const read = () => ({
    colors: Object.fromEntries(colorKeys.map(({ key }) => [key, form.elements[key].value.trim().toUpperCase()])),
    fonts: form.elements.fonts.value,
    brand: form.elements.brand.value,
    effects: { scene: form.elements.scene.checked, float: form.elements.float.checked, glow: form.elements.glow.checked, sparkles: form.elements.sparkles.value },
  });
  let timer;
  const preview = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const t = read();
      if (Object.values(t.colors).every((c) => HEX.test(c))) previewTheme(t);
    }, 120);
  };
  form.addEventListener('input', preview);
  form.addEventListener('change', preview);
  const fill = (colors, pairing, effects) => {
    for (const [k, v] of Object.entries(colors)) setColor(form, k, v);
    if (pairing) form.elements.fonts.value = pairing;
    if (effects) {
      form.elements.scene.checked = effects.scene;
      form.elements.float.checked = effects.float;
      form.elements.glow.checked = effects.glow;
      form.elements.sparkles.value = effects.sparkles;
    }
    preview();
  };
  $('.presets').onclick = (e) => {
    const b = e.target.closest('.preset');
    if (b) fill(presets.find((p) => p.key === b.dataset.key).colors);
  };
  $('#defaults').onclick = () => {
    form.elements.brand.value = defaults.brand;
    fill(defaults.colors, defaults.fonts, defaults.effects);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    busy($('.actions .btn', form), async () => {
      const { theme: t } = await api('/admin/theme', { method: 'PUT', body: read() });
      applyTheme(t);
      toast('Theme saved. Visitors see it on their next page load.');
    }, (err) => formError(form, err));
  };
}

export const pages = { overview, people, email, theme };
