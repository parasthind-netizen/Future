# My Vision 2027

A website where people register, write nine visions for the year, and receive a personalised AI vision board to download, print or share. The nine visions are the same for everyone: Career, Health, Money, Travel, Learning, Relationships, Personal Growth, Lifestyle and Passion. Each person writes what they want for each, and the AI pictures their own words. An admin panel on the site itself looks after registrations, email, notification templates and the theme.

The landing page carries the sign-in itself, over a slowly moving 3D sunset. Pages appear only once their pictures have loaded, so nobody sees an empty frame: on arrival a short loading screen (three turning cards and a progress bar) shows while the homepage's sample boards come in. The server draws those boards as soon as it starts, and again after a theme change, so the wait is short. After signing in, a welcome page shows where each person is and the next step. Every page turns in with a 3D movement. The nine small vision cards carry the visions' names and turn over as each one is written; each vision's page is headed with its name ("Vision Career"). The style cards turn over when chosen. The finished board is a collage in A4 landscape: nine pictures of different sizes fitted together, a torn-paper label in the middle with "My Vision 2027", the person's name and the line "Small steps today. A beautiful year ahead.", and each vision's name on a small paper tag.

Pictures come from OpenAI or Google Gemini (a key, about $0.10 a card, ready in about a minute), or from a **free, open-source AI model that runs on your own computer or server** (no key, no fees, but slower and simpler).

## Run it on your computer

You need [Node.js 24](https://nodejs.org) or newer.

```
npm install
npm start
```

Before `npm start`, copy `.env.example` to `.env`, put your own email in `ADMIN_EMAILS`, and either paste an OpenAI or Gemini key into it, or run `npm run setup-local-ai` to install the free picture model (it needs Python 3.11–3.13 or [uv](https://docs.astral.sh/uv/) and downloads about 6 GB once). Then open http://localhost:3000.

Sign-in codes appear in the window where you ran `npm start` until email is set up. Set it up on the admin panel's **Email & templates** page (see below).

To try the site without any model at all, set `IMAGE_PROVIDER=test` in `.env`: cards then use plain placeholder pictures.

## The admin panel

The admin panel has its own sign-in page at `/admin/login`; opening `/admin` (or any admin page) while signed out goes there, and back to the page asked for afterwards. It emails a sign-in code only to the addresses in `ADMIN_EMAILS`, but answers every address the same way, so it never tells anyone who the admins are. Admins can also sign in on the homepage like everyone else; an **Admin** link then appears in the menu. Changes made in the panel are saved in the database and take effect at once; nothing needs a restart.

**Overview.** People registered, cards made, pictures used today against the daily caps, and whether pictures, email and the theme are set up.

**People.**

- *Sign-up form*: a switch to ask for gender when people register (on to begin with). The choices are Female, Male and Prefer not to say. The AI then shows a woman or a man to match whenever a picture shows the person living the vision, even only as a silhouette or a pair of hands. People the vision mentions, such as a father or a partner, appear as it describes them. "Prefer not to say" keeps pictures neutral, as does switching the question off; answers already given are kept and used again if it is switched back on. People can change their answer on the review page. Anyone without an answer, such as accounts made before the question existed, is asked on the style page before their first card. A new answer means nine new pictures on the next card.
- *Registered people*: everyone who has registered, newest first, with their gender, how many visions they have written and their finished cards. Find someone by part of their email or name. **Remove** deletes that registration with everything in it (visions, cards, pictures, share links) and signs the person out at once; they can register again with the same email. A registration can't be removed while its card is being made, and your own is removed from My cards instead.

**Email & templates.**

- *Email (SMTP)*: a switch to send email at all, the host, port, username, password (kept once saved; leave the box blank to keep it), SSL/TLS from the start for port 465 (off for 587), the "From" address, and how many emails a minute reminders go out at. Works with Microsoft 365, Google Workspace, Amazon SES, Resend, Postmark or any SMTP service. Verify your sending domain with the provider, or emails may land in spam.
- *Notification templates*: the subject and message of each email, with placeholders such as `{{first_name}}`, `{{code}}` or `{{card_url}}` that are filled in for each person (click one to add it). There are five: the sign-in code (always sent), a welcome when an account is created, "card ready" and "card not finished" when a card is made (people often leave the page while it is being made), and a reminder. Each notification can be turned off, and any template can be restored to its original wording. Saving refuses unknown placeholders and a code template without `{{code}}`.
- *Send a test email*: a quick connection check, or any template filled in with sample details, to any address. Errors from the mail service are shown as they are, so a wrong password or port is easy to spot. *Preview* shows the email as it will look.
- *Email look*: the card colour, the background around it, the accent used for the border and links, the text colour, the font (ones every mail app has, so Gmail and Outlook show them exactly) and a small ornament.
- *Reminders*: sends the Reminder template to everyone who has not finished a card this year, at the pace set above, and shows progress.

**Theme & effects.** The company name shown at the top of every page (Techsara to begin with; leave it empty to show only the site's name). Six presets: the dark Sunset Purple (the default), Ivory & Lavender, Blush & Rose, Sage & Cream, Sky & Slate and Midnight & Gold. Six colours that every other shade is mixed from, six font pairings, and the effects: the moving 3D sunset behind every page (brightest on the landing pages, dimmed behind forms), the fan of sample boards swaying in 3D, the glow behind it, and drifting gold sparkles with a density setting. People who ask their device for less motion see the sunset still and no sparkles. The admin page previews every choice live; visitors see it once it is saved. The fonts apply to the website and to every board made from then on; boards already made keep their look.

Font pairings: Anton & Figtree (the default: tall poster capitals with a clean sans; boards keep the elegant Playfair Display on their label), Playfair & DM Sans, Cinzel & Poppins, Lora & Nunito, Instrument Serif & Outfit, and the original Cormorant & Figtree. All are open-source fonts served from this site, so nothing is loaded from Google. Licences are in `assets/fonts/LICENSES.md`.

The 3D sunset is a small WebGL drawing made on the visitor's own device, at half resolution and fewer frames behind forms, and it pauses when the tab is hidden. Where WebGL is missing, the page shows a still sunset gradient instead.

Values in `.env` for email (`SMTP_HOST` and friends) are only the starting point: whatever is saved in the admin panel wins. On a live site, email cannot be turned off in the panel, because nobody could sign in. The SMTP password is stored in the database on the server, with the same care as `.env`: keep the data folder private and backed up.

## Setup

Deploy-time settings live in a file called `.env` (copy it from `.env.example`). Restart the site after changing it. Never share or commit this file: it holds your keys, which stay on the server and are never sent to visitors.

### 1. Pictures

**OpenAI or Google Gemini.** Put one key in `.env` and set `IMAGE_PROVIDER` to match, or leave it blank to use whichever key is present:

| Service | Where to get a key | Settings |
|---|---|---|
| OpenAI | https://platform.openai.com/api-keys | `OPENAI_API_KEY`, `OPENAI_IMAGE_MODEL` (default `gpt-image-2.5-flare`), `OPENAI_IMAGE_QUALITY` (default `medium`) |
| Google Gemini | https://aistudio.google.com/apikey | `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` |

Both need billing turned on. Measured in December 2026: OpenAI's `gpt-image-2.5-flare` at medium quality took about 16 seconds and 340 output tokens per picture, which at $30 per million tokens is about $0.01 per picture and $0.10 per card; three pictures are made at a time, so a card is ready in about a minute. The newer `gpt-image-2.6-flare` took 6 seconds but used three times as many tokens. Google listed about $0.034 per picture for the default Gemini model, roughly $0.30 per card. Check current prices before you launch. Edits and retries only remake the pictures that changed.

Two settings cap use: `USER_IMAGES_PER_DAY` (45, five full cards per person) and `SITE_IMAGES_PER_DAY` (900 for the whole site, about $10 a day at OpenAI's price). Also set a budget limit in your OpenAI or Google account.

**Free model (no key).** Run `npm run setup-local-ai`; with no key set, the site uses it automatically. What to expect:

- On an ordinary 8-core laptop processor without a graphics card, one picture takes roughly a minute, so a card takes about 10 minutes. The site tells people this and lets them leave the page; the card waits in My cards. An NVIDIA graphics card makes it many times faster.
- The server needs about 6 GB of memory free and 6 GB of disk for the model. Cheap 1–2 GB hosting plans can't run it.
- It understands English best. Visions written in other languages still get a picture, but a less accurate one.
- Pictures are 512 × 640 and enlarged for the card. They are simple watercolour illustrations with one subject each, not photographs. Online services are sharper.
- Model: [LCM Dreamshaper v7](https://huggingface.co/SimianLuo/LCM_Dreamshaper_v7), MIT licence, so commercial use is fine. It has a built-in safety filter; a vision it refuses three times is reported back to the person by name so they can reword it.

Switching between picture makers is safe at any time: pictures made by one are never mixed into a card made by another, so the first card after a switch is made from scratch.

**Styles.** People pick one of the four set styles, or “Your own style”: they describe the look they want in up to 160 characters (for example “soft pencil sketch” or “bright anime”) and choose which of the four card frames goes around the pictures. The description becomes the style instruction sent to the picture maker; the rest of the instruction (one clear subject, no text, no close-up faces) stays the same. A changed description remakes all nine pictures; a changed frame alone remakes none. The free local model reads only the first twelve words of the description.

### 2. Admins and email

`ADMIN_EMAILS` lists who may open the admin panel, by the email they sign in with (several, separated by commas). Email itself is easiest to set up on the admin panel's Email page; the `SMTP_*` lines in `.env` are only needed if you prefer to keep them there, and are the starting values.

### 3. The homepage sample

`npm run sample` makes the nine homepage sample pictures with whichever picture maker `.env` names (nine paid pictures with OpenAI or Gemini, free with the local model). Restart afterwards. Without it, the homepage shows drawn illustrations. If it stops partway, for example on a dropped connection, it prints the command that makes only the remaining pictures, such as `npm run sample -- 6 7 8 9`; the same form redraws any single picture you don't like.

## Changing the year

In `.env`, set `VISION_YEAR=2028` and restart. The site name, homepage, sample card, emails and new cards all change. People start the new year with nine empty visions, and cards from earlier years keep their own year.

## Put it online

Use any host that runs Node.js or Docker **and gives you a persistent disk**. The site runs as one copy on one server; serverless hosts such as Vercel or Netlify won't work, because accounts, images and the model are stored on disk.

With OpenAI or Gemini, a 1 GB plan is enough. For the free model, choose a plan with at least 8 GB of memory and 4 processor cores (about $20–40 a month from most providers).

1. Upload the project. Use the included `Dockerfile` (it also installs the free model's software), or run `npm ci --omit=dev` and `npm start` (plus `npm run setup-local-ai` for the free model).
2. Attach a persistent disk and point `DATA_DIR` at it (`/data` with the Dockerfile). With the free model, it downloads there on first start, which takes a few minutes.
3. Set `NODE_ENV=production`, `BASE_URL=https://your-address`, `TRUST_PROXY=1`, `ADMIN_EMAILS`, your picture key and the email settings (in `.env`, or carry over a data folder in which you saved them through the admin panel).
4. Open the site, create an account and make a card.

In production the site refuses to start, and says why, if HTTPS, email or a picture model is missing.

Back up the data folder regularly. It holds `vision.db` (accounts, visions and the admin panel's settings) and `files/` (private images). The `models/` folder inside it can be left out of backups; it is re-downloaded if missing.

If you don't use the Dockerfile, install the Noto fonts on the server so names in Hindi, Arabic, Chinese and other scripts appear correctly on cards.

## Automatic deployment

Every push to `main` goes live by itself (`.github/workflows/deploy.yml`):

1. GitHub Actions runs `npm test`. If a test fails, nothing is deployed.
2. It connects to the server over SSH with a key the server allows to run `deploy/deploy.sh` and nothing else, and passes it the commit.
3. On the server the script checks out that commit, installs packages when `package-lock.json` changed, updates the service when `deploy/future.service` changed, restarts the site and checks it answers. If the new version doesn't start, the site goes back to the previous one and the run shows as failed.

Progress and results are on the repository's **Actions** tab, where a run can also be started by hand (**Run workflow**). The repository secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` and `DEPLOY_TARGET` hold the deploy key, the server's host key and its address.

The server runs Amazon Linux 2023 and was prepared once with `deploy/setup.sh`. The site runs as the systemd service `future`:

- the code is in `~/future`, a git checkout that deploys overwrite, so don't edit files there;
- the data is in `~/future-data`;
- the settings are in `~/future/.env`, which stays on the server. After editing it, run `sudo systemctl restart future`.

Logs: `sudo journalctl -u future -f`. The site runs in development mode over plain HTTP until it has a domain name with HTTPS and email is set up. Then set `NODE_ENV=production` and `BASE_URL=https://…` in `~/future/.env` (see "Put it online").

## Privacy and security

- Sign-in uses a six-digit emailed code that expires after 10 minutes and allows five tries. There are no passwords to leak.
- Cards and images are stored outside the public folder and checked against the signed-in account on every request.
- Sharing is off until someone turns it on. A shared link shows the finished card only, and turning it off ends the link for good.
- With OpenAI or Gemini, the visions, any style description and, while the gender question is on, the words "a woman" or "a man" (never names or emails) are sent to that service to make the pictures; mention this in your privacy policy. With the free model, visions never leave your server.
- The admin panel is only reachable by the emails in `ADMIN_EMAILS`, over the same signed-in session as everything else; the SMTP password is never sent back to the browser.
- People can delete a card, or their account and everything in it, from My cards. An admin can remove anyone's registration from the People page.

## For developers

```
npm test              # API, admin panel, email through a stand-in mail server, both online services and the local model with stand-ins; no key or model needed
npm run test:browser  # full walkthrough in Chrome, desktop and phone sizes, including the admin panel
```

| Path | What it does |
|---|---|
| `server/config.js` | Deploy-time settings from `.env` and production checks |
| `server/settings.js` | Settings saved from the admin panel (email, templates, look, theme, sign-up) |
| `server/auth.js` | Codes, sessions |
| `server/people.js` | The gender question at sign-up and how it steers the pictures |
| `server/mail.js`, `server/email-templates.js` | Sending email, the templates and their HTML |
| `server/theme.js` | Presets, font pairings, the palette mixed from six colours, `/theme.css` |
| `server/admin.js` | The admin panel's API |
| `server/images.js` | Prompts and the picture makers |
| `server/local-ai.js`, `local-ai/worker.py` | The free model: a Python worker kept running beside the site |
| `server/cards.js` | Card creation, picture reuse, limits, notifications |
| `server/compose.js` | The collage board (A4 landscape), torn-paper label and tags, text layers, PNG and PDF |
| `public/` | The website itself, with no build step; `assets/admin.js` is the admin panel, `assets/scene.js` the 3D sunset |
