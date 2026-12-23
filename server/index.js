import { checkProduction, config, imagesReady } from './config.js';

try {
  checkProduction();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
const { app } = await import('./app.js');
const { mailReady } = await import('./mail.js');
const { localInstalled, startLocal } = await import('./local-ai.js');
const { warmSamples } = await import('./sample.js');

if (config.production && !mailReady()) {
  console.error('Cannot start in production:\n - Email is not set up, so nobody could receive a sign-in code. Add SMTP_HOST and the other SMTP settings to .env, or save them in the admin panel of a copy running on your computer that uses the same data folder.');
  process.exit(1);
}

app.listen(config.port, (err) => {
  if (err) {
    console.error(`Could not start: ${err.message}`);
    process.exit(1);
  }
  console.log(`My Vision ${config.year} is running at http://localhost:${config.port}`);
  warmSamples(); // the homepage's sample boards, ready before anyone asks
  if (!mailReady()) console.log(' - Email is not set up: sign-in codes will be printed here. Set it up in the admin panel at /admin, or in .env.');
  if (!config.admins.length) console.log(' - No admin yet: add ADMIN_EMAILS=you@example.com to .env (and restart) to open the admin panel at /admin.');
  if (!imagesReady()) console.log(' - No picture maker yet: run "npm run setup-local-ai" for the free model, or add an API key. See README.md');
  if (config.images.provider === 'test') console.log(' - Using placeholder test images, not AI.');
  if (config.images.provider === 'openai') console.log(` - Pictures by OpenAI (${config.images.openai.model}, ${config.images.openai.quality} quality).`);
  if (config.images.provider === 'gemini') console.log(` - Pictures by Google Gemini (${config.images.gemini.model}).`);
  if (config.images.provider === 'local' && localInstalled()) {
    console.log(' - Loading the free AI model on this computer. The first time, it downloads about 6 GB.');
    startLocal().then(() => console.log(' - AI model ready.'), (err) => console.error(` - AI model failed: ${err.message}`));
  }
});
