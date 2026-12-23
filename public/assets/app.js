import { scene } from './scene.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const main = $('#main');

// The nine visions are the same for everyone: Career, Health, Money, Travel, Learning, Relationships,
// Personal Growth, Lifestyle and Passion. Their names come from the server with the draft; each has an example here.
const EXAMPLES = [
  'Grow into a leadership role.',
  'Build a consistent fitness routine.',
  'Save for my dream home.',
  'Visit Japan.',
  'Learn a new language.',
  'Spend more quality time with family.',
  'Become more confident.',
  'Create a peaceful home.',
  'Start painting again.',
];
const STYLES = [
  ['minimal', 'Elegant and minimal', 'Calm and airy: soft neutrals, clean shapes, plenty of space.'],
  ['colourful', 'Colourful and inspiring', 'Bright and joyful: cheerful colours and bold, simple shapes.'],
  ['dreamy', 'Dreamy photo collage', 'Soft and gentle: pastel light, lilac, blush and peach.'],
  ['luxury', 'Luxury and gold', 'Rich and elegant: deep aubergine with warm gold.'],
];
// Sample boards are A4 landscape.
const SAMPLE = { width: 1400, height: 990 };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Starting points for a style in the person's own words.
const LOOK_EXAMPLES = ['Soft pencil sketch', 'Bright anime', 'Oil painting', 'Pixel art', 'Paper cut-out', 'Black ink on white'];
const LOOK_MAX = 160;
// Asked at sign-up while the admin panel has the question on: pictures of the person then show a woman or a man to match.
const GENDERS = [['female', 'Female'], ['male', 'Male'], ['none', 'Prefer not to say']];

const state = { me: null, draft: null, repaint: new Set() };

/* ---------- Helpers ---------- */

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
/** Tagged template: every value is escaped unless it is itself html`...`. */
function html(parts, ...values) {
  const show = (v) => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(show).join('') : v === false || v == null ? '' : esc(v));
  return new Html(parts.reduce((out, p, i) => out + show(values[i - 1]) + p));
}

async function api(path, { method = 'GET', body, keepalive } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      keepalive,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw Object.assign(new Error("We can't reach the site right now. Please check your connection and try again."), { offline: true });
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 401 && state.me?.user) {
    state.me.user = null;
    go(signInPath());
  }
  throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status, data });
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

function confirmBox(title, text, action) {
  const box = $('#confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-yes').textContent = action;
  box.returnValue = '';
  box.showModal();
  return new Promise((resolve) => box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
}

/** Runs an action with the button disabled, and shows any error. */
async function busy(button, work, onError = (err) => toast(err.message)) {
  if (button.disabled) return;
  button.disabled = true;
  try { await work(); } catch (err) { onError(err); } finally { button.disabled = false; }
}

/* ---------- Draft, saved as you type ---------- */

const isDone = (v) => Boolean(v.detail.trim());
const doneCount = () => state.draft.visions.filter(isDone).length;
let dirty = false;
let saveTimer;
let saving = null;

async function loadDraft() {
  if (!state.draft) state.draft = await api('/draft');
}
function showStatus(text) {
  const el = $('#save-status');
  if (el) el.textContent = text;
}
function touchDraft() {
  dirty = true;
  showStatus('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveDraft().catch(() => {}), 700);
}
async function saveDraft() {
  clearTimeout(saveTimer);
  if (saving) await saving.catch(() => {});
  if (!dirty || !state.draft) return;
  dirty = false;
  saving = api('/draft', { method: 'PUT', body: state.draft });
  try {
    await saving;
    if (!dirty) showStatus('All changes saved');
  } catch (err) {
    dirty = true;
    showStatus(err.offline ? 'Not saved yet. We’ll keep trying.' : err.message);
    if (err.offline || err.status >= 500) saveTimer = setTimeout(() => saveDraft().catch(() => {}), 5000);
    throw err;
  } finally {
    saving = null;
  }
}
addEventListener('pagehide', () => {
  if (dirty && state.draft) api('/draft', { method: 'PUT', body: state.draft, keepalive: true }).catch(() => {});
});

/* ---------- Router ---------- */

// The admin panel is its own module, loaded only when an admin opens it.
const adminPage = (name) => async (ctx) => (await import('./admin.js')).pages[name](ctx);
const routes = [
  [/^\/$/, home],
  [/^\/start$/, home],
  [/^\/visions$/, visions, true],
  [/^\/review$/, review, true],
  [/^\/style$/, chooseStyle, true],
  [/^\/making\/([\w-]+)$/, making, true],
  [/^\/card\/([\w-]+)$/, result, true],
  [/^\/cards$/, myCards, true],
  [/^\/s\/([\w-]+)$/, shared],
  [/^\/admin\/login$/, adminLogin],
  [/^\/admin$/, adminPage('overview'), true],
  [/^\/admin\/people$/, adminPage('people'), true],
  [/^\/admin\/email$/, adminPage('email'), true],
  [/^\/admin\/theme$/, adminPage('theme'), true],
];
let visit = 0;

/** Where a signed-out visitor is sent: admin pages to the admin sign-in (and back afterwards), the rest to the landing page's. */
const signInPath = () => (location.pathname.startsWith('/admin') ? `/admin/login?next=${encodeURIComponent(location.pathname)}` : '/start?in');

function go(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  return route();
}

async function route() {
  const mine = ++visit;
  const current = () => mine === visit;
  try {
    state.me ??= await api('/me');
    state.lastEmail ??= state.me.user?.email;
    if (!current()) return;
    drawNav();
    const match = routes.map(([re, fn, secure]) => ({ m: location.pathname.match(re), fn, secure })).find((r) => r.m);
    if (!match) return draw('Page not found', html`<div class="narrow intro"><h1>We couldn’t find that page</h1><p><a href="/">Go to the homepage</a></p></div>`);
    if (match.secure && !state.me.user) return go(signInPath(), true);
    await match.fn({ current, id: match.m[1] });
  } catch (err) {
    if (!current() || err.status === 401) return;
    draw('Something went wrong', html`<div class="narrow"><div class="intro"><h1>That didn’t load</h1><p>${err.message}</p></div><button class="btn" id="again">Try again</button></div>`);
    $('#again').onclick = route;
  }
}

let drawn = 0;
function draw(title, content, { home = false } = {}) {
  const site = `My Vision ${state.me?.year ?? ''}`.trim();
  document.title = title ? `${title} | ${site}` : site;
  endPreview();
  document.body.classList.toggle('at-home', home);
  main.classList.add('waiting');
  main.classList.remove('turn');
  main.innerHTML = content;
  scrollTo(0, 0);
  reveal(++drawn);
}

/* ---------- Pictures first: a page appears once its pictures are in, so nobody sees an empty frame ---------- */

const PICTURE_WAIT = 15_000; // after this the page shows anyway, ready or not
const loader = (() => {
  const el = $('#loader');
  const bar = el && $('.loader-bar span', el);
  return {
    show: () => el?.classList.remove('gone'),
    hide: () => el?.classList.add('gone'),
    progress: (share) => { if (bar) bar.style.transform = `scaleX(${Math.max(0.08, share)})`; },
  };
})();

/** Shows the page drawn as number `mine` once its pictures are loaded and decoded and its fonts are in. */
async function reveal(mine) {
  const waits = [...$$('img', main).map((img) => img.decode()), document.fonts.ready];
  let done = 0;
  loader.progress(0);
  // The loader is already up when the site first opens; later it only comes up for a wait long enough to notice.
  const slow = setTimeout(() => { if (mine === drawn) loader.show(); }, 250);
  const tick = () => { if (mine === drawn) loader.progress(++done / waits.length); };
  await Promise.race([
    Promise.all(waits.map((w) => w.catch(() => {}).finally(tick))),
    new Promise((r) => setTimeout(r, PICTURE_WAIT)),
  ]);
  clearTimeout(slow);
  if (mine !== drawn) return; // another page took its place
  loader.hide();
  main.classList.remove('waiting');
  if (!reduced.matches) { void main.offsetWidth; main.classList.add('turn'); }
  const h1 = $('h1', main);
  if (h1 && visit > 1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}

function drawNav() {
  const { user } = state.me;
  $('#nav').innerHTML = user
    ? html`<a href="/visions">Visions</a><a href="/cards">Cards</a>${user.admin && html`<a href="/admin">Admin</a>`}<button class="link" id="signout">Sign out</button>`
    : html`<a href="/start?in">Sign in</a>`;
  const out = $('#signout');
  if (out) out.onclick = () => busy(out, async () => {
    await saveDraft();
    await api('/auth/signout', { method: 'POST' });
    Object.assign(state, { draft: null, lastEmail: null });
    state.me.user = null;
    go('/');
  });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.hasAttribute('download') || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
addEventListener('popstate', route);

/* ---------- Pages ---------- */

/** The gender question, as a row of pills. */
const genderField = (chosen = '') => html`
  <fieldset class="choice" aria-describedby="gender-hint"><legend>Gender</legend>
    <div class="pills">${GENDERS.map(([value, label]) => html`<label><input type="radio" name="gender" value="${value}" ${chosen === value ? 'checked' : ''}><span>${label}</span></label>`)}</div>
    <p class="hint" id="gender-hint">Helps the AI show someone like you in your pictures. We use it for nothing else.</p>
  </fieldset>`;
const GENDER_MISSING = 'Please choose Female, Male or Prefer not to say.';

/** Three sample boards fanned out in 3D. */
const deck = () => html`<div class="deck" aria-hidden="true"><div class="deck-inner">${['dreamy', 'minimal', 'luxury'].map((id) => html`<img src="/sample-${id}.webp" width="${SAMPLE.width}" height="${SAMPLE.height}" alt="">`)}</div></div>`;

/** Turns an element over like a card: it swings in from the side it is heading to. */
function flipIn(el, dir = 1) {
  if (reduced.matches || !el.animate) return;
  el.animate([
    { transform: `perspective(1600px) rotateY(${dir * 80}deg)`, opacity: 0.2 },
    { transform: 'perspective(1600px) rotateY(0deg)', opacity: 1 },
  ], { duration: 620, easing: 'cubic-bezier(.2,.75,.25,1)' });
}

function home(ctx) {
  if (location.pathname === '/start' && state.me.user) return go('/', true);
  return state.me.user ? welcome(ctx) : landing();
}

/** Signed out: the big title, a fan of sample boards, and the sign-in right there. */
function landing() {
  const { year } = state.me;
  draw('', html`
    <section class="stage">
      <div class="stage-copy">
        <p class="eyebrow">A guided vision board experience</p>
        <h1 class="mega">Design your <span class="sun">${year}</span> vision</h1>
        <p class="lede">Write your nine biggest dreams for ${year}. AI pictures each one and puts them together into a vision board you can keep, print and share.</p>
      </div>
      <div class="stage-side"><div class="auth glass" id="auth"></div></div>
      <div class="stage-art">${deck()}</div>
    </section>
    <section class="band">
      <h2>How it works</h2>
      <ol class="steps">
        <li class="glass"><span class="step-no">01</span><h3>Share nine visions</h3><p class="soft">One for each part of life, from career and health to travel and passion. Write a line about what you want; your progress saves as you go.</p></li>
        <li class="glass"><span class="step-no">02</span><h3>Choose a style</h3><p class="soft">From quiet and minimal to rich and golden, or describe a look of your own.</p></li>
        <li class="glass"><span class="step-no">03</span><h3>Keep your board</h3><p class="soft">Download it, print it, or share it with a private link. It stays private unless you share it.</p></li>
      </ol>
    </section>
    <section class="band">
      <h2>Four styles, or one of your own</h2>
      <p class="band-note soft">Every board is a collage of your nine pictures. Prefer another look? Choose “Your own style” and describe it, from pencil sketch to anime.</p>
      <ul class="gallery">${STYLES.map(([id, label]) => html`<li><img src="/sample-${id}.webp" width="${SAMPLE.width}" height="${SAMPLE.height}" alt="A sample vision board in the ${label.toLowerCase()} style"><span>${label}</span></li>`)}</ul>
    </section>`, { home: true });
  authPanel($('#auth'), location.search === '?in' ? 'signin' : 'register', false);
}

/** The sign-in card. It turns over between creating an account, signing in, and the emailed code. */
function authPanel(box, mode, turn = true) {
  const signingIn = mode === 'signin';
  box.innerHTML = html`
    <h2>${signingIn ? 'Welcome back' : 'Create your account'}</h2>
    <p class="soft">${signingIn ? 'Enter your email and we’ll send you a sign-in code.' : 'We’ll email you a code to confirm it’s you. No password needed.'}</p>
    <form novalidate>
      ${!signingIn && html`<div class="field"><label for="name">Your name</label><input id="name" name="name" autocomplete="name" maxlength="40"></div>`}
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email"></div>
      ${!signingIn && state.me.askGender && genderField()}
      <p class="error" role="alert"></p>
      <button class="btn glow full">Email me a code</button>
    </form>
    <p class="switch-mode soft">${signingIn ? html`New here? <a href="/start" data-mode="register">Create an account</a>` : html`Already have an account? <a href="/start?in" data-mode="signin">Sign in</a>`}</p>`;
  if (turn) flipIn(box, signingIn ? 1 : -1);
  const form = $('form', box);
  form.onsubmit = (e) => {
    e.preventDefault();
    const body = { email: form.email.value, name: $('#name', box)?.value, gender: form.elements.gender?.value, mode: signingIn ? 'signin' : 'register' };
    clearErrors(form);
    busy($('button', form), async () => codePanel(box, await api('/auth/start', { method: 'POST', body }), body, { back: () => authPanel(box, body.mode) }), (err) => formError(form, err));
  };
  box.onclick = (e) => {
    const a = e.target.closest('a[data-mode]');
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, '', a.getAttribute('href'));
    authPanel(box, a.dataset.mode);
    $('input', box).focus();
  };
}

/** The emailed code. `back` returns to the email form; once signed in, the person goes to `next`. */
function codePanel(box, { challenge, email }, request, { back, next = '/' }) {
  // The admin sign-in never says whether an address is an admin's.
  const admin = request.mode === 'admin';
  box.innerHTML = html`
    <h2>Check your email</h2>
    <p class="soft">${admin ? `If ${email} is an admin email, we’ve sent it a 6-digit code.` : `We sent a 6-digit code to ${email}.`} It works for 10 minutes.</p>
    ${state.me.setup && !state.me.setup.mail && html`<p class="notice">Email isn’t set up on this site yet, so the code is printed in the server’s console window.</p>`}
    <form novalidate>
      <div class="field code"><label for="code">Your code</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></div>
      <p class="error" role="alert"></p>
      <button class="btn glow full">Continue</button>
    </form>
    <p class="switch-mode soft small">Nothing there? Check your spam folder, or <button class="link strong" id="resend">send a new code</button>. Wrong address? <button class="link strong" id="other">Use another email</button>.</p>`;
  flipIn(box);
  const form = $('form', box);
  form.code.focus();
  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    busy($('button', form), async () => {
      const { user } = await api('/auth/verify', { method: 'POST', body: { challenge, code: form.code.value } });
      // Unsaved typing is only kept if the same person signs back in.
      if (state.lastEmail !== user.email) { state.draft = null; dirty = false; }
      state.lastEmail = user.email;
      state.me.user = user;
      await go(next, true);
      if (dirty) saveDraft().catch(() => {});
    }, (err) => formError(form, err));
  };
  $('#resend', box).onclick = (e) => busy(e.target, async () => {
    codePanel(box, await api('/auth/start', { method: 'POST', body: request }), request, { back, next });
    toast(admin ? 'If that email is an admin’s, a new code is on its way.' : 'A new code is on its way.');
  });
  $('#other', box).onclick = back;
}

/* ---------- The admin panel's own sign-in ---------- */

const LOCK = html`<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.6"/><path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9"/><path d="M12 14.6v2.2"/></svg>`;

/** An admin page named in ?next, or the overview. */
function adminNext() {
  const next = new URLSearchParams(location.search).get('next') ?? '';
  return /^\/admin(\/[a-z-]+)?$/.test(next) && next !== '/admin/login' ? next : '/admin';
}

/** Codes go only to the emails in ADMIN_EMAILS; after the code, straight into the admin panel. */
function adminLogin() {
  const next = adminNext();
  if (state.me.user?.admin) return go(next, true);
  draw('Admin sign in', html`<section class="admin-login"><div class="auth glass" id="auth"></div></section>`, { home: true });
  adminForm($('#auth'), next, false);
}

function adminForm(box, next, turn = true) {
  const { user, year } = state.me;
  box.innerHTML = html`
    <div class="admin-head"><span class="badge">${LOCK}</span><p class="eyebrow">Admin panel</p></div>
    <h1>Admin sign in</h1>
    <p class="soft">For the people who look after My Vision ${year}. Enter your admin email and we’ll email you a sign-in code.</p>
    ${user && html`<p class="notice">You’re signed in as ${user.email}, which isn’t an admin email. Signing in here switches to your admin account.</p>`}
    <form novalidate>
      <div class="field"><label for="email">Admin email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email"></div>
      <p class="error" role="alert"></p>
      <button class="btn glow full">Email me a code</button>
    </form>
    <p class="switch-mode soft">Not an admin? <a href="/">Go to My Vision ${year}</a></p>`;
  if (turn) flipIn(box, -1);
  const form = $('form', box);
  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    const body = { email: form.email.value, mode: 'admin' };
    busy($('button', form), async () => codePanel(box, await api('/auth/start', { method: 'POST', body }), body, { back: () => adminForm(box, next), next }), (err) => formError(form, err));
  };
}

/** Signed in: where you are with your board, and the one next step. */
async function welcome({ current }) {
  await loadDraft();
  const { cards } = await api('/cards');
  if (!current()) return;
  const { year, user } = state.me;
  const done = doneCount();
  const ready = cards.find((c) => c.status === 'ready' && c.year === year);
  const making = cards.find((c) => c.status === 'generating');
  const style = STYLES.find(([id]) => id === state.draft.style)?.[1] ?? (state.draft.style === 'custom' ? 'Your own style' : '');
  const [label, href] = making ? ['See my board being made', `/making/${making.id}`]
    : done < 9 ? [done ? 'Continue my visions' : 'Start my nine visions', '/visions']
      : ready ? ['See my vision board', `/card/${ready.id}`] : ['Choose my style', '/style'];
  const first = user.name.split(' ')[0];
  draw('Welcome', html`
    <section class="stage welcome">
      <div class="stage-copy">
        <p class="eyebrow">Welcome${first ? `, ${first}` : ''}</p>
        <h1 class="mega">Design your <span class="sun">${year}</span> vision</h1>
        <p class="lede">A guided vision board experience. Nine visions, one style, and a board made just for you.</p>
        <div class="actions"><a class="btn glow" href="${href}">${label}</a>${cards.length > 0 && html`<a class="btn quiet" href="/cards">My cards</a>`}</div>
      </div>
      <div class="stage-art">${ready
        ? html`<a class="my-card" href="/card/${ready.id}"><img src="/api/cards/${ready.id}/preview.webp" alt="Your vision board for ${year}"></a>`
        : deck()}</div>
    </section>
    <ol class="journey">
      <li class="glass ${done === 9 ? 'done' : ''}"><span class="step-no">01</span><h3>Write nine visions</h3>
        <p class="soft" id="journey-progress">${done} of 9 visions completed</p>
        <div class="meter"><progress max="9" value="${done}" aria-labelledby="journey-progress"></progress></div>
        <a class="link strong" href="/visions">${done === 9 ? 'Read them again' : done ? 'Continue' : 'Start writing'}</a></li>
      <li class="glass ${ready ? 'done' : ''}"><span class="step-no">02</span><h3>Choose your style</h3>
        <p class="soft">${style && (ready || making) ? `Chosen: ${style}` : 'Four looks to choose from, or describe your own.'}</p>
        ${done === 9 && html`<a class="link strong" href="/style">${ready ? 'Try another style' : 'Choose a style'}</a>`}</li>
      <li class="glass ${ready ? 'done' : ''}"><span class="step-no">03</span><h3>Your vision board</h3>
        <p class="soft">${ready ? 'Ready to download, print and share.' : making ? 'Being made right now.' : 'Made as soon as your nine visions and style are in.'}</p>
        ${ready && html`<a class="link strong" href="/card/${ready.id}">Open my board</a>`}</li>
    </ol>`, { home: true });
}

function clearErrors(form) {
  $('.error', form).textContent = '';
  $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
}
function formError(form, err) {
  $('.error', form).textContent = err.message;
  const found = err.data?.field && form.elements[err.data.field];
  // A row of radio buttons is marked as a whole, its first button takes the focus, and choosing one clears the error.
  const group = found instanceof RadioNodeList;
  const input = group ? found[0] : found;
  if (!input) return;
  if (group) input.closest('fieldset').addEventListener('change', () => clearErrors(form), { once: true });
  (group ? input.closest('fieldset') : input).setAttribute('aria-invalid', 'true');
  input.focus();
}

async function visions({ current }) {
  await loadDraft();
  if (!current()) return;
  const asked = Number(new URLSearchParams(location.search).get('n'));
  const firstOpen = state.draft.visions.findIndex((v) => !isDone(v));
  let at = asked >= 1 && asked <= 9 ? asked - 1 : Math.max(0, firstOpen);

  draw('Your nine visions', html`
    <div class="editor">
      <div>
        <p class="progress-text" id="progress-text" aria-live="polite"></p>
        <div class="meter"><progress max="9" value="0" aria-labelledby="progress-text"></progress></div>
        <ol class="map" aria-label="Your nine visions">${state.draft.visions.map((_, i) => html`<li><button type="button" data-i="${i}"></button></li>`)}</ol>
        <p class="status" id="save-status" role="status"></p>
      </div>
      <form class="vision-form panel" novalidate></form>
    </div>`);
  const form = $('.vision-form');

  const drawMap = () => {
    const n = doneCount();
    $('#progress-text').textContent = `${n} of 9 visions completed`;
    $('.meter progress').value = n;
    $$('.map button').forEach((b, i) => {
      const v = state.draft.visions[i];
      const done = isDone(v);
      b.classList.toggle('done', done);
      if (i === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.setAttribute('aria-label', `${v.title}, ${done ? 'written' : 'not written yet'}`);
      b.innerHTML = html`<span class="face front">${v.title}</span><span class="face back">${v.title}<b aria-hidden="true">✓</b></span>`;
    });
  };

  const show = (i, focus = true) => {
    const turned = form.children.length > 0 && i !== at;
    const dir = i > at ? 1 : -1;
    at = i;
    const v = state.draft.visions[i];
    history.replaceState(null, '', `/visions?n=${i + 1}`);
    form.innerHTML = html`
      <h1>Vision <span class="sun">${v.title}</span></h1>
      <div class="field"><label for="detail">What do you want to achieve? <span class="count" id="detail-count"></span></label>
        <textarea id="detail" name="detail" maxlength="300" placeholder="For example: ${EXAMPLES[i]}">${v.detail}</textarea></div>
      <p class="soft small intro">The example is only an idea: write what matters to you. Specific details, such as a place or an activity, make a better picture.</p>
      <p class="error" role="alert"></p>
      <div class="actions between"><button type="button" class="btn quiet" id="back" ${i === 0 ? 'disabled' : ''}>Back</button>
        <button class="btn">${i === 8 || doneCount() === 9 ? 'Review my visions' : 'Next vision'}</button></div>`;
    const counts = () => {
      $('#detail-count').textContent = `${form.elements.detail.value.length}/300`;
    };
    counts();
    form.oninput = () => {
      v.detail = form.elements.detail.value;
      counts();
      drawMap();
      touchDraft();
    };
    $('#back').onclick = () => show(i - 1);
    drawMap();
    if (turned) flipIn(form, dir);
    if (focus) form.elements.detail.focus({ preventScroll: true });
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    if (!form.elements.detail.value.trim()) {
      return formError(form, { message: `Please write a line about your ${state.draft.visions[at].title} vision.`, data: { field: 'detail' } });
    }
    if (at < 8 && doneCount() < 9) {
      // Go forward to the next unfinished one, or on to the next in order.
      const next = state.draft.visions.findIndex((v, i) => i > at && !isDone(v));
      show(next > 0 ? next : at + 1);
      return;
    }
    go('/review');
  };
  $('.map').onclick = (e) => { const b = e.target.closest('button'); if (b) show(Number(b.dataset.i)); };
  show(at, false);
  if (!dirty) showStatus(doneCount() ? 'All changes saved' : '');
}

async function review({ current }) {
  await loadDraft();
  const { cards } = await api('/cards');
  if (!current()) return;
  const hasCard = cards.some((c) => c.status === 'ready' && c.year === state.me.year);
  const done = doneCount();
  const { user, askGender } = state.me;
  draw('Review your visions', html`
    <div class="intro"><h1>${done === 9 ? 'Your nine visions' : 'Nearly there'}</h1>
      <p>${done === 9 ? 'Read through them once more. Each one becomes a picture on your board, with its name on a small tag.' : `${done} of 9 visions completed. Finish the rest to create your card.`}</p></div>
    <form novalidate>
      <div class="details">
        <div class="field"><label for="name">Name on your card</label><input id="name" name="name" maxlength="40" autocomplete="name" value="${user.name}"></div>
        ${askGender && genderField(user.gender)}
      </div>
      ${hasCard && html`<p class="soft small intro">Pictures stay the same unless you change a vision${askGender ? ', the style or your gender' : ' or the style'}. Tick “New picture” to have one made again.</p>`}
      <ol class="review">${state.draft.visions.map((v, i) => html`
        <li class="${isDone(v) ? '' : 'missing'}"><h3>${v.title}</h3><p>${v.detail || 'Still to be written.'}</p>
          <a class="link strong" href="/visions?n=${i + 1}" aria-label="${isDone(v) ? 'Edit' : 'Write'} your ${v.title} vision">${isDone(v) ? 'Edit' : 'Write this one'}</a>
          ${hasCard && isDone(v) && html`<label class="check"><input type="checkbox" name="repaint" value="${i}" ${state.repaint.has(i) ? 'checked' : ''}>New picture</label>`}</li>`)}</ol>
      <p class="error" role="alert"></p>
      <button class="btn full-mobile">${done === 9 ? 'Choose a style' : 'Finish my visions'}</button>
    </form>`);
  const form = $('form', main);
  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    busy($('button', form), async () => {
      const body = { name: form.elements.name.value };
      if (form.elements.gender) {
        body.gender = form.elements.gender.value;
        if (!body.gender) throw Object.assign(new Error(GENDER_MISSING), { data: { field: 'gender' } });
      }
      if (body.name !== state.me.user.name || (body.gender && body.gender !== state.me.user.gender)) {
        state.me.user = (await api('/me', { method: 'PATCH', body })).user;
      }
      await saveDraft();
      go(doneCount() === 9 ? '/style' : '/visions');
    }, (err) => formError(form, err));
  };
  form.onchange = (e) => {
    if (e.target.name === 'repaint') state.repaint[e.target.checked ? 'add' : 'delete'](Number(e.target.value));
  };
}

async function chooseStyle({ current }) {
  await loadDraft();
  if (!current()) return;
  if (doneCount() < 9) return go('/review', true);
  const { setup, testImages } = state.me;
  const d = state.draft;
  draw('Choose a style', html`
    <div class="intro"><h1>Choose your style</h1><p>The style shapes the pictures as well as the card. Pick one of ours, or describe your own.</p></div>
    ${setup && !setup.images && html`<p class="notice">No AI image key is set up on this test site yet, so cards can’t be created. The README explains how to add one.</p>`}
    ${testImages && html`<p class="notice">Test mode: cards use plain placeholder pictures, not AI.</p>`}
    ${state.me.slow && html`<p class="notice">Pictures are made by a free AI model on this site’s own computer, so a card takes several minutes. You can leave the page while it works.</p>`}
    <form novalidate>
      <fieldset class="styles"><legend class="sr">Card style</legend>${[...STYLES, ['custom', 'Your own style', 'Your words decide the look of every picture.']].map(([id, label, note]) => html`
        <label class="style-card"><span class="flipper">
          <span class="face front">${id === 'custom'
            ? html`<span class="custom-art" aria-hidden="true"><b>✎</b>Any look you can put into words: pencil sketch, anime, oil painting, pixel art…</span>`
            : html`<img src="/sample-${id}.webp" width="${SAMPLE.width}" height="${SAMPLE.height}" alt="">`}
            <span class="style-name"><input type="radio" name="style" value="${id}" ${d.style === id ? 'checked' : ''}>${label}</span></span>
          <span class="face back" aria-hidden="true"><b>Chosen</b><span>${note}</span></span>
        </span></label>`)}
      </fieldset>
      <div class="panel custom" id="custom" ${d.style === 'custom' ? '' : 'hidden'}>
        <div class="field"><label for="look">Describe the look you want <span class="count" id="look-count"></span></label>
          <textarea id="look" name="look" maxlength="${LOOK_MAX}" placeholder="For example: soft pencil sketch with a touch of watercolour">${d.look}</textarea></div>
        <div class="chips">${LOOK_EXAMPLES.map((t) => html`<button type="button" class="chip">${t}</button>`)}</div>
        <fieldset class="frames"><legend>Card frame</legend>${STYLES.map(([id, label]) => html`
          <label><img src="/sample-${id}.webp" width="${SAMPLE.width}" height="${SAMPLE.height}" alt=""><input type="radio" name="frame" value="${id}" ${d.frame === id ? 'checked' : ''}><span>${label.split(' ')[0]}</span></label>`)}</fieldset>
        <p class="soft small">Your pictures follow the description. The frame is the card around them.</p>
      </div>
      ${state.me.askGender && !state.me.user.gender && html`<div class="panel ask">${genderField()}</div>`}
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn full-mobile">Generate My Vision Card</button><a class="btn quiet full-mobile" href="/review">Back to review</a></div>
    </form>`);
  const form = $('form', main);
  const look = form.elements.look;
  const count = () => { $('#look-count').textContent = `${look.value.length}/${LOOK_MAX}`; };
  count();
  form.onchange = (e) => {
    if (e.target.name === 'gender') return; // saved with the card, not the draft
    if (e.target.name === 'style' && !reduced.matches) {
      e.target.closest('.style-card').querySelector('.flipper').animate([
        { transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)', offset: 0.4 }, { transform: 'rotateY(180deg)', offset: 0.62 }, { transform: 'rotateY(360deg)' },
      ], { duration: 1500, easing: 'cubic-bezier(.45,.05,.25,1)' });
    }
    d.style = form.elements.style.value;
    d.frame = form.elements.frame.value;
    $('#custom').hidden = d.style !== 'custom';
    if (e.target.name === 'style' && d.style === 'custom') look.focus();
    touchDraft();
  };
  look.oninput = () => {
    d.look = look.value;
    count();
    if ($('.error', form).textContent) clearErrors(form);
    touchDraft();
  };
  $('.chips').onclick = (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    look.value = chip.textContent;
    look.oninput();
    look.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    clearErrors(form);
    if (d.style === 'custom' && d.look.trim().length < 3) {
      return formError(form, { message: 'Please describe the look you want for your pictures, in a few words.', data: { field: 'look' } });
    }
    // Asked here only when the account has no answer yet (made before the question, or by signing in with a new email).
    const gender = form.elements.gender?.value;
    if (gender === '') return formError(form, { message: GENDER_MISSING, data: { field: 'gender' } });
    busy($('.actions .btn', form), async () => {
      if (gender) state.me.user = (await api('/me', { method: 'PATCH', body: { gender } })).user;
      await generate();
    }, (err) => formError(form, err));
  };
}

async function generate() {
  await saveDraft();
  try {
    const { id } = await api('/cards', { method: 'POST', body: { fresh: [...state.repaint] } });
    state.repaint.clear();
    await go(`/making/${id}`);
  } catch (err) {
    if (!err.data?.running) throw err;
    const running = (await api('/cards')).cards.find((c) => c.status === 'generating');
    if (!running) throw err;
    await go(`/making/${running.id}`);
  }
}

async function making({ id, current }) {
  let card = await api(`/cards/${id}`);
  if (!current()) return;
  draw('Making your card', html`
    <div class="making">
      <div class="cells" aria-hidden="true">${EXAMPLES.map(() => html`<i></i>`)}<b>MY VISION ${card.year}</b></div>
      <div class="intro"><h1>Your dreams are taking shape…</h1><p id="note" role="status"></p></div>
      <p class="soft small">This can take a few minutes. You can leave this page; your card will be waiting in My cards.</p>
    </div>`);
  let shown = null;
  while (current()) {
    if (card.status === 'ready') return go(`/card/${id}`, true);
    if (card.status === 'failed') return failed(card);
    if (card.done !== shown) {
      shown = card.done;
      $$('.cells i').forEach((el, i) => el.classList.toggle('done', i < card.done));
      $('#note').textContent = card.done === 9 ? 'All nine pictures are ready. Putting your card together…' : `${card.done} of 9 pictures ready`;
    }
    await new Promise((r) => setTimeout(r, 1500));
    if (!current()) return;
    // A dropped connection shouldn't end the wait; the card is still being made.
    try { card = await api(`/cards/${id}`); } catch (err) { if (!err.offline && err.status < 500) throw err; }
  }
}

function failed(card) {
  draw('Your card isn’t finished', html`
    <div class="making"><div class="intro"><h1>Your card isn’t finished yet</h1><p role="alert">${card.error}</p></div>
      <p class="soft">${card.done} of 9 pictures are ready and won’t need to be made again.</p>
      <p class="error" role="alert"></p>
      <div class="actions"><button class="btn" id="retry">Try again</button><a class="btn quiet" href="/review">Edit my visions</a><a class="btn quiet" href="/style">Change the style</a></div></div>`);
  $('#retry').onclick = (e) => busy(e.target, async () => { await loadDraft(); await generate(); }, (err) => { $('.making .error').textContent = err.message; });
}

async function result({ id, current }) {
  let card = await api(`/cards/${id}`);
  if (!current()) return;
  if (card.status !== 'ready') return go(`/making/${id}`, true);
  draw('Your vision card', html`
    <div class="result">
      <img class="art" src="/api/cards/${id}/preview.webp" alt="My Vision ${card.year} for ${card.name}. Nine pictures: ${card.titles.join(', ')}.">
      <div class="side">
        <div><h1>Here’s your ${card.year}, ${card.name}</h1></div>
        <div class="stack">
          <a class="btn" download href="/api/cards/${id}/card.png">Download PNG</a>
          <a class="btn quiet" download href="/api/cards/${id}/card.pdf">Download print-ready PDF</a>
          <p class="soft small">Both are A4 at 300 dpi. The PDF adds a 3 mm bleed for print shops; at home, choose “Fit to page”.</p>
        </div>
        <div class="group" id="save"></div>
        <div class="group" id="share"></div>
        <div class="group"><h3>Want to change something?</h3><p class="soft small">Edit your visions, ask for a new picture, or try another style.</p><a class="btn quiet" href="/review">Edit and regenerate</a></div>
        <div class="group"><button class="link" id="delete">Delete this card</button></div>
      </div>
    </div>`);

  const drawState = () => {
    $('#save').innerHTML = card.saved
      ? html`<h3>Saved to your account</h3><p class="soft small">Find it any time in <a href="/cards">My cards</a>.</p>`
      : html`<h3>Keep this card</h3><p class="soft small">It isn’t saved yet, so your next card will replace it.</p><button class="btn quiet">Save to my account</button>`;
    const save = $('#save button');
    if (save) save.onclick = () => busy(save, async () => { card = await api(`/cards/${id}/save`, { method: 'POST' }); drawState(); toast('Saved to My cards.'); });

    $('#share').innerHTML = card.shareUrl
      ? html`<h3>Sharing is on</h3><p class="soft small">Anyone with this link can see the card, including your name and nine titles.</p>
          <div class="copy"><input readonly aria-label="Share link" value="${card.shareUrl}"><button class="btn" id="copy">Copy</button></div><button class="link strong" id="unshare">Turn off this link</button>`
      : html`<h3>Only you can see this card</h3><p class="soft small">You can create a link for people you choose. It shows the finished card, never your descriptions or email.${!card.saved && ' This also saves the card.'}</p><button class="btn quiet" id="make-link">Create a share link</button>`;
    const setShare = (enabled, message) => async () => {
      card = await api(`/cards/${id}/share`, { method: 'PUT', body: { enabled } });
      drawState();
      toast(message);
    };
    const on = $('#make-link');
    const off = $('#unshare');
    const copy = $('#copy');
    if (on) on.onclick = () => busy(on, setShare(true, 'Your share link is ready.'));
    if (off) off.onclick = () => busy(off, setShare(false, 'The link no longer works.'));
    if (copy) copy.onclick = async () => {
      const input = $('.copy input');
      input.select();
      try { await navigator.clipboard.writeText(input.value); toast('Link copied.'); } catch { toast('Press Ctrl+C or ⌘C to copy the selected link.'); }
    };
  };
  drawState();

  const del = $('#delete');
  del.onclick = async () => {
    if (!await confirmBox('Delete this card?', 'The card and any share link will be gone for good. Your visions stay saved.', 'Delete card')) return;
    busy(del, async () => { await api(`/cards/${id}`, { method: 'DELETE' }); toast('Card deleted.'); go('/cards', true); });
  };
}

async function myCards({ current }) {
  const { cards } = await api('/cards');
  if (!current()) return;
  const label = { generating: 'Being made', failed: 'Not finished' };
  draw('My cards', html`
    <div class="intro"><h1>My cards</h1>${!cards.length && html`<p>Your finished cards will appear here.</p>`}</div>
    ${cards.length ? html`<ul class="cards">${cards.map((c) => html`<li><a href="/${c.status === 'ready' ? 'card' : 'making'}/${c.id}">
      ${c.status === 'ready' ? html`<img src="/api/cards/${c.id}/preview.webp" alt="">` : html`<div class="blank">${label[c.status]}</div>`}
      <h3>My Vision ${c.year}</h3><p class="soft small">${new Date(c.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}${c.status === 'ready' && (c.shareUrl ? ', shared by link' : c.saved ? ', private' : ', not saved yet')}</p></a></li>`)}</ul>`
      : html`<p class="intro"><a class="btn" href="/visions">Create My Vision Card</a></p>`}
    <section class="group"><h3>Your account</h3><p class="soft small">Signed in as ${state.me.user.email}</p><button class="link strong" id="delete-account">Delete my account</button></section>`);
  const del = $('#delete-account');
  del.onclick = async () => {
    if (!await confirmBox('Delete your account?', 'Your visions, cards, pictures and share links will be removed for good.', 'Delete everything')) return;
    busy(del, async () => {
      clearTimeout(saveTimer);
      dirty = false;
      await api('/me', { method: 'DELETE' });
      Object.assign(state, { draft: null, lastEmail: null });
      state.me.user = null;
      toast('Your account has been deleted.');
      go('/', true);
    });
  };
}

async function shared({ id, current }) {
  let card;
  try { card = await api(`/shared/${id}`); } catch (err) {
    if (err.status !== 404) throw err;
    if (current()) draw('Card not available', html`<div class="narrow intro"><h1>This card isn’t available</h1><p>${err.message}</p><p><a href="/">Create a card of your own</a></p></div>`);
    return;
  }
  if (!current()) return;
  draw(`${card.name}’s vision card`, html`
    <div class="shared"><h1>${card.name}’s vision for ${card.year}</h1>
      <img class="art" src="/api/shared/${id}/preview.webp" alt="My Vision ${card.year} for ${card.name}. Nine pictures: ${card.titles.join(', ')}.">
      <a class="btn" href="/">Create a card of your own</a></div>`);
}

/* ---------- Theme: the saved look arrives with the page; the admin panel can preview another ---------- */

// What the page came with; a preview changes it and endPreview() puts it back.
const live = { className: document.body.className, sparkles: document.body.dataset.sparkles || 'off', scene: document.body.dataset.scene || 'off' };
let previewing = false;

function setEffects({ float, glow, sparkles: density, scene: on }) {
  document.body.classList.toggle('fx-float', Boolean(float));
  document.body.classList.toggle('fx-glow', Boolean(glow));
  document.body.dataset.sparkles = density;
  document.body.dataset.scene = on ? 'on' : 'off';
  sparkles.update();
  scene.update();
}

/** Shows an unsaved theme on this page only, by loading it as a second stylesheet. */
function previewTheme(theme) {
  let link = $('#theme-preview');
  if (!link) {
    link = document.createElement('link');
    link.id = 'theme-preview';
    link.rel = 'stylesheet';
    document.head.append(link);
  }
  link.onload = () => { sparkles.update(); scene.update(); }; // both take their colours from the stylesheet
  link.href = `/theme.css?preview=${encodeURIComponent(JSON.stringify(theme))}`;
  previewing = true;
  setEffects(theme.effects);
}

function endPreview() {
  if (!previewing) return;
  previewing = false;
  $('#theme-preview')?.remove();
  document.body.className = live.className;
  document.body.dataset.sparkles = live.sparkles;
  document.body.dataset.scene = live.scene;
  sparkles.update();
  scene.update();
}

/** After the admin saves: this page switches to the new theme for good. */
function applyTheme(theme) {
  previewing = false;
  $('#theme-preview')?.remove();
  const css = $('#theme-css');
  css.onload = () => { sparkles.update(); scene.update(); };
  css.href = `/theme.css?v=${Date.now()}`;
  $('meta[name="theme-color"]').content = theme.colors.background;
  const org = $('#org');
  org.textContent = theme.brand;
  org.hidden = !theme.brand;
  setEffects(theme.effects);
  live.className = document.body.className;
  live.sparkles = theme.effects.sparkles;
  live.scene = theme.effects.scene ? 'on' : 'off';
}

/* ---------- Drifting sparkles ---------- */

const sparkles = (() => {
  const COUNT = { few: 12, gentle: 26, lively: 52 };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas = null;
  let ctx = null;
  let dots = [];
  let raf = 0;
  let last = 0;
  let color = '#C79A4B';
  const dot = (fromBottom) => ({
    x: Math.random() * innerWidth, y: fromBottom ? innerHeight + 10 : Math.random() * innerHeight,
    r: 0.8 + Math.random() * 1.6, v: 7 + Math.random() * 9, sway: Math.random() * Math.PI * 2, swing: 6 + Math.random() * 10,
    twinkle: 1 + Math.random() * 1.6, phase: Math.random() * Math.PI * 2,
  });
  function size() {
    const s = devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * s);
    canvas.height = Math.round(innerHeight * s);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = color;
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      d.y -= d.v * dt;
      d.sway += dt * 0.6;
      if (d.y < -10) dots[i] = dot(true);
      const x = d.x + Math.sin(d.sway) * d.swing;
      const a = 0.22 + 0.5 * (0.5 + 0.5 * Math.sin((now / 1000) * d.twinkle + d.phase));
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = a * 0.22;
      ctx.beginPath(); ctx.arc(x, d.y, d.r * 3.2, 0, Math.PI * 2); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  function update() {
    const density = document.body.dataset.sparkles || 'off';
    const on = COUNT[density] && !reduced.matches && !document.hidden;
    cancelAnimationFrame(raf);
    raf = 0;
    if (!on) {
      canvas?.remove();
      canvas = null;
      dots = [];
      return;
    }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'sparkles';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.prepend(canvas);
      ctx = canvas.getContext('2d');
      addEventListener('resize', size);
    }
    color = getComputedStyle(document.documentElement).getPropertyValue('--gold').trim() || color;
    size();
    const area = Math.min(1.6, Math.max(0.5, (innerWidth * innerHeight) / (1280 * 800)));
    dots = Array.from({ length: Math.round(COUNT[density] * area) }, () => dot(false));
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  return { update };
})();

scene.update();
sparkles.update();
route();

export { $, $$, api, applyTheme, busy, clearErrors, confirmBox, draw, formError, go, html, previewTheme, state, toast };
