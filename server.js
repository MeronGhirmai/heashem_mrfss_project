import { createApp } from './app.js';

const env = process.env;
const app = createApp({
  dataDir: env.DATA_DIR || './data',
  siteUrl: (env.SITE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  adminPassword: env.ADMIN_PASSWORD || '',
  trustProxy: env.TRUST_PROXY === '1',
  previewDrafts: env.PREVIEW_DRAFTS === '1',
  smtp: env.SMTP_HOST ? {
    host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.MAIL_FROM || env.SMTP_USER,
  } : null,
});
const port = Number(env.PORT || 3000);
app.listen(port, () => console.log(`Baruch Hashem website running on port ${port}`));
