# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

My Vision 2027 is a website for a company's employees:

1. They sign in with an emailed code.
2. They write a vision for each of nine fixed areas of life.
3. They pick a style.
4. They get an AI-made vision board: an A4 landscape collage as a PNG and a print-ready PDF, with a private share link.

The admin panel at `/admin` manages people, email and the theme.

It runs on Node 24, Express 5, SQLite through `node:sqlite`, sharp (with Pango text) and pdf-lib. There is no build step and no front-end framework: `public/` is served as is.

## Commands

```
npm start                    # http://localhost:3000, reads .env (copy .env.example)
npm run dev                  # restarts when server/ changes
npm test                     # all API tests (node:test); files run in parallel
node --test test/people.test.js                                      # one file
node --test --test-name-pattern="admin sign-in" test/people.test.js  # one test
node test/browser.js         # full walkthrough in installed Chrome; add --mobile for a 360 px phone
SHOTS=<folder> node test/browser.js   # also saves screenshots
npm run sample               # remake the homepage sample pictures with the configured AI provider
npm run setup-local-ai       # install the free local picture model (Python venv in local-ai/)
```

There is no linter or formatter.

How the tests work:

- Each test file starts the real app in-process, with its own temp `DATA_DIR` and `IMAGE_PROVIDER=test`, which makes placeholder pictures, so no key is needed (see `test/helpers.js`).
- While SMTP is not set, sign-in codes are printed to the console. The helpers capture them in `app.codes[email]`.
- `client().register(email, name, gender)` signs up.
- `test/browser.js` spawns `server/index.js` on port 4101, or 4102 with `--mobile`, so the desktop and mobile runs can go in parallel.

## Architecture

### Server (`server/`)

**Boot and pages**
- `index.js` runs the production checks, starts listening, then pre-renders the homepage samples (`warmSamples()`).
- `app.js` holds the Express app: a strict helmet CSP and the JSON API under `/api`. It also serves `/theme.css`, `/sample-<style>.webp`, and one HTML page for every other route. That page is `public/index.html`, with its `{{…}}` placeholders filled from the theme.

**Settings**
- `config.js` reads deploy-time settings from `.env`.
- Settings changed in the admin panel live in the `settings` table, one JSON row per group: mail, templates, look, theme, signup (`settings.js`). They override `.env` and apply without a restart.
- `db.js` holds the schema. New columns are added with `addColumn()`, so older databases upgrade on start.

**Sign-in**
- `auth.js` handles emailed six-digit codes and cookie sessions, in three modes: `register`, `signin` and `admin`.
- Its answers never reveal who is registered. In `admin` mode, codes go only to `ADMIN_EMAILS`, but every address gets the same answer.

**Visions and boards**
- `visions.js` defines `VISION_NAMES`, the nine fixed visions: Career, Health, Money, Travel, Learning, Relationships, Personal Growth, Lifestyle and Passion. The server always sets the titles; clients send only `detail`. The names head each vision page, label the small cards, and are the board's tags.
- `cards.js` builds cards in the background. Pictures ("tiles") are reused per user by a key made of the title, detail, style, provider, custom look and gender (`tileKeys`), so anything that changes a prompt must also change that key. Daily picture limits come from `image_usage`, and a unique index allows one running card per user.
- `images.js` holds the prompts:
  - `buildPrompt` is for OpenAI and Gemini.
  - `buildLocalPrompt` is for the local model, which reads only 77 tokens, so it gets short prompts.
- `images.js` also holds the providers (openai, gemini, local, test), with retries for busy errors.
- `compose.js` draws the board: a 3508×2480 collage with a torn-paper label and tags, saved as a PNG, a webp preview, and a PDF with bleed. `sample.js` renders the homepage samples through the same composer, cached per style and font pairing.
- `people.js` holds the optional gender question, switched on or off in the admin panel. `pictureGender()` steers prompts to show a woman or a man; "Prefer not to say" keeps them neutral.

**Admin, email and theme**
- `admin.js` is the admin API: people, the sign-up switch, removing a registration, SMTP, templates, the email look, reminders and the theme.
- `mail.js` and `email-templates.js` send email and hold the templates.
- `theme.js` holds the presets, font pairings, and a palette mixed from six colours.

### Client (`public/assets/`)

- `app.js` holds the router (the `routes` table) and every page.
  - Pages are built with the `html` tagged template, which escapes every value unless the value is itself `html`.
  - `admin.js` holds the admin pages; it is loaded only when needed and imports its helpers from `app.js`.
  - `scene.js` draws the WebGL 3D sunset background.
- `draw()` renders a page hidden, and `reveal()` shows it once every `<img>` in it has decoded and the fonts are in. A loader shows meanwhile, and after 15 s the page shows anyway. Nobody should see an empty picture frame, so don't add `loading="lazy"` to images on pages.

## Deployment

A push to `main` goes live within minutes, and a failing test blocks the deploy:

1. `.github/workflows/deploy.yml` runs `npm test` on GitHub Actions.
2. It then connects to the AWS server over SSH. The address is in the `DEPLOY_TARGET` secret, and the key may run only `deploy/deploy.sh`.
3. That script checks out the commit and runs `npm ci --omit=dev` if the lock file changed.
4. It re-installs `deploy/future.service` if that file changed, restarts the `future` systemd service, and rolls back if `/healthz` doesn't answer.

On the server:

- The code is in `~/future`, a git checkout that deploys overwrite with `checkout --force`.
- Data is in `~/future-data`.
- Settings are in `~/future/.env`, which exists only on the server. Changing them needs a restart.
- Logs: `sudo journalctl -u future`.

`deploy/setup.sh` prepares a fresh Amazon Linux 2023 server.

## Constraints and gotchas

- **CSP:** `script-src 'self'` and `style-src 'self'` mean no inline scripts, no `<style>` blocks and no `style=` attributes. Setting styles from JS through the CSSOM (`el.style.x = …`) is allowed.
- **Restarts:** `public/index.html` is read once when the server starts, so restart after editing it. Everything else in `public/` is served from disk.
- **Theme:** `/theme.css` serves only CSS variables built by `theme.js`. `styles.css` repeats the default values as a fallback.
- **Fonts:** board fonts are TTFs in `assets/fonts`, used by sharp/Pango. Web fonts are woff2 files in `public/fonts`. Licences are in `assets/fonts/LICENSES.md`.
- **Production:** with `NODE_ENV=production`, the server refuses to start without an https `BASE_URL`, a picture provider, and working email.
- **Year:** `VISION_YEAR` changes the year everywhere. Drafts are kept per year.
- **Secrets:** `.env` (API keys) and `data/` (database, private images) are gitignored, and the GitHub repo is public.
- **Email:**
  - SMTP is set in the admin panel (Email & templates). Each site has its own database, so the local site and the server are set up separately.
  - Port 587 needs "Use SSL/TLS from the start" off (STARTTLS); port 465 needs it on. Saving refuses the mismatch, and `explainMailError()` in `mail.js` puts common SMTP errors into plain words.
  - Gmail and Google Workspace need an app password and send from the signed-in account.
- **Pictures:** keep them simple: one clear subject, no clutter. The prompts in `images.js` enforce this.
- **This file:** keep it up to date in the same change whenever the code changes.
