# Baruch Hashem website

Website and shop for Baruch Hashem and Hashem's Peanut Butter. The brief is in [PROJECT_BRIEF.md](PROJECT_BRIEF.md). What we still need from the client is in [docs/OPEN_ITEMS.md](docs/OPEN_ITEMS.md).

## Run it

Needs Node 24 or newer.

1. `npm install`
2. Copy `.env.example` to `.env` and set `ADMIN_PASSWORD` (12 characters or more).
3. `npm run dev`, then open http://localhost:3000. Manage content at `/admin`.

`npm test` runs the tests.

## How it works

- `app.js` has the pages, cart, checkout and enquiry form. `lib/admin.js` has the admin area. `views/` has the HTML and `public/` the styles, scripts, fonts and images.
- Everything the client edits is in one SQLite database in `DATA_DIR`, next to uploaded photos. `lib/seed.js` fills it the first time only.
- `PREVIEW_DRAFTS=1` shows unapproved content with a Draft badge. **The live site must use `PREVIEW_DRAFTS=0`.**
- `public/js/site.js` runs the turning jars, the flavour showcase and the menu. The site still works without it.
- Prices marked as estimates show in preview only. The live site hides them until they are confirmed in `/admin`.
- Orders are saved before any email is sent, so a mail fault cannot lose an order.
- Payment is the fallback from the brief: the customer picks MTN, Airtel or pay on delivery, and the client arranges it after confirming. There is no online payment yet.

## Put it live

Use a host that runs Node or Docker **and has a persistent disk**. Hosts without one would lose orders. Serverless hosts such as Vercel or Netlify will not work.

1. Mount the disk and point `DATA_DIR` at it. The Dockerfile uses `/data`.
2. Set every value in `.env.example` in the host's settings. `SITE_URL` must be the real `https://` address. Never commit passwords.
3. Run one copy of the app only, because SQLite uses a single file.
4. Set up regular backups of the disk.
5. Enter prices, emails and approvals in `/admin`, then place a real test order.
