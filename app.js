import express from 'express';
import compression from 'compression';
import ejs from 'ejs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './lib/db.js';
import { createMailer } from './lib/mail.js';
import { adminRouter } from './lib/admin.js';
import { cookies, escapeHtml, lines, money, rateLimit, richText, token } from './lib/util.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const MAX_QTY = 50;

const PAYMENT = {
  mtn: 'MTN Mobile Money', airtel: 'Airtel Money', delivery: 'Pay on delivery',
};
const ENQUIRY = {
  customer: 'A customer',
  distributor: 'A distributor or institutional buyer',
  grant: 'A grant maker or development partner',
  farmer: 'A farmer organisation',
  training: 'Asking about training or consultancy',
  other: 'Something else',
};
const CUTOUTS = ['plain', 'chunky', 'spicy', 'sesame-peanut', 'plain-sesame'];
// the lighter and darker stripe on each label: light for ingredient pills and the size switch, dark for buttons
const STRIPES = {
  plain: ['#9ab8ec', '#1e46a0'], chunky: ['#a9c2d4', '#1f4260'], 'sesame-peanut': ['#fcc98c', '#b85a10'],
  spicy: ['#f7a8be', '#b81c48'], 'plain-sesame': ['#d9a9b5', '#5e2233'],
};
const inkOn = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1b1512' : '#ffffff'; };
// Background colour for each inner page, taken from the jar labels
const TONES = { '/kitchen': '#b8470f', '/food-safety': '#b8470f', '/impact': '#1f4260', '/partnerships': '#732e40', '/work-with-us': '#732e40', '/training': '#1f4260' };

export function createApp(config) {
  const db = openDb(config.dataDir);
  const mail = config.mailer || createMailer(config.smtp);
  const app = express();
  app.locals.db = db;
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  const secure = config.siteUrl.startsWith('https://');
  const drafts = !!config.previewDrafts;

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    if (secure) res.set('Strict-Transport-Security', 'max-age=15552000');
    next();
  });
  app.use(compression());
  app.use(express.static(path.join(root, 'public'), { maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0 }));
  app.use('/uploads', express.static(path.resolve(config.dataDir, 'uploads'), { maxAge: '30d' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  // Reject form posts that come from another website
  app.use((req, res, next) => {
    req.body ??= {};
    if (req.method === 'POST' && req.headers.origin) {
      let host = '';
      try { host = new URL(req.headers.origin).host; } catch { /* "null" origin */ }
      if (host !== req.headers.host && host !== new URL(config.siteUrl).host) return res.status(403).send('Request blocked');
    }
    return next();
  });

  // ---- data ----
  const settings = () => Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map((r) => [r.key, r.value]));
  const image = (p) => {
    if (p.photo) return { src: p.photo, small: p.photo, cut: false };
    if (CUTOUTS.includes(p.slug)) return { src: `/img/${p.slug}-720.webp`, small: `/img/${p.slug}-360.webp`, open: `/img/${p.slug}-open-720.webp`, openSmall: `/img/${p.slug}-open-360.webp`, cut: true };
    return null;
  };
  const decorate = (p) => {
    const variants = db.prepare('SELECT * FROM variants WHERE product_id=? AND active=1 ORDER BY price IS NULL, price, id').all(p.id)
      .map((v) => (v.placeholder && !drafts ? { ...v, price: null } : v)) // unconfirmed prices never reach the live site
      .map((v) => ({ ...v, canBuy: !!p.orderable && v.price > 0 && (v.stock === null || v.stock > 0) }));
    const priced = variants.filter((v) => v.price > 0);
    const canBuy = variants.some((v) => v.canBuy);
    return {
      ...p, variants, canBuy, img: image(p), scene: !p.photo && CUTOUTS.includes(p.slug) ? `/img/scene-${p.slug}.webp` : null,
      tones: ((l, d) => `--c2:${l};--i2:${inkOn(l)};--c3:${d};--i3:${inkOn(d)}`)(...(STRIPES[p.slug] || [p.color, p.color])),
      made: p.contents.split(',').map((x) => x.trim()).filter(Boolean),
      from: priced.length ? Math.min(...priced.map((v) => v.price)) : null,
      multi: priced.length > 1,
      soldOut: !!p.orderable && priced.length > 0 && !canBuy,
      bestFor: p.best_for && (p.best_for_approved || drafts) ? p.best_for : '',
    };
  };
  const products = () => db.prepare('SELECT * FROM products WHERE visible=1 ORDER BY sort,id').all().map(decorate);
  const recipes = () => db.prepare(`SELECT * FROM recipes ${drafts ? '' : 'WHERE approved=1'} ORDER BY sort,id`).all();
  const policies = () => db.prepare(`SELECT slug,title FROM pages ${drafts ? '' : 'WHERE approved=1'} ORDER BY rowid`).all();
  const deliveryAreas = (s) => lines(s.delivery_areas).map((l) => {
    const [name, fee] = l.split('|').map((x) => x.trim());
    return { name, fee: /^\d+$/.test(fee || '') ? Number(fee) : null };
  });

  // The cart cookie holds only ids and quantities. Prices always come from the database.
  const readCart = (req) => {
    let raw = {};
    try { raw = JSON.parse(cookies(req).cart || '{}'); } catch { /* bad cookie: empty cart */ }
    const items = [];
    for (const [id, q] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 40)) {
      const qty = Math.min(MAX_QTY, Math.floor(Number(q)));
      if (!(qty > 0)) continue;
      const v = db.prepare(`SELECT v.*, p.name, p.slug, p.color, p.ink, p.allergy, p.photo FROM variants v JOIN products p ON p.id=v.product_id
        WHERE v.id=? AND v.active=1 AND p.visible=1 AND p.orderable=1 AND v.price>0 AND (v.placeholder=0 OR ?)`).get(Number(id) || 0, drafts ? 1 : 0);
      if (v) items.push({ ...v, img: image(v), qty, short: v.stock !== null && v.stock < qty, total: v.price * qty });
    }
    return { items, count: items.reduce((a, i) => a + i.qty, 0), subtotal: items.reduce((a, i) => a + i.total, 0) };
  };
  const writeCart = (res, map) => res.cookie('cart', JSON.stringify(map), { httpOnly: true, sameSite: 'lax', secure, maxAge: 14 * 864e5 });

  // ---- rendering ----
  const view = (name, data) => ejs.renderFile(path.join(root, 'views', `${name}.ejs`), data, { cache: process.env.NODE_ENV === 'production' });
  app.use((req, res, next) => {
    res.page = async (name, data = {}, status = 200) => {
      const s = settings();
      const wa = s.whatsapp.replace(/\D/g, '');
      const base = {
        s, wa, drafts, money, lines, richText, PAYMENT, ENQUIRY,
        path: req.path, siteUrl: config.siteUrl, cart: readCart(req), policies: policies(), areas: deliveryAreas(s),
        cofia: s.cofia_approved === '1' || drafts, cofiaDraft: s.cofia_approved !== '1',
        waLink: (text) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`,
        desc: '', title: '', calm: false, tone: TONES[`/${req.path.split('/')[1]}`] || '#1d4a9e', ...data,
      };
      const body = await view(name, base);
      const html = await view(name.startsWith('admin/') ? 'admin/layout' : 'layout', { ...base, body });
      res.status(status).type('html').send(html);
    };
    next();
  });

  // ---- public pages ----
  app.get('/', (req, res) => res.page('home', {
    products: products(), recipes: recipes().slice(0, 3), title: 'Hashem’s Peanut Butter from Baruch Hashem, Uganda',
    desc: 'Ugandan peanut butter in five flavours, made from locally grown peanuts. Order online from Baruch Hashem.',
  }));
  app.get('/shop', (req, res) => res.page('shop', { products: products(), title: 'Shop', desc: 'Order Hashem’s Peanut Butter online: Plain, Chunky, Sesame Peanut and Spicy.' }));
  app.get('/shop/:slug', (req, res, next) => {
    const all = products();
    const p = all.find((x) => x.slug === req.params.slug);
    if (!p) return next();
    return res.page('product', {
      p, others: all.filter((x) => x.id !== p.id),
      recipes: recipes().filter((r) => r.flavours.split(',').includes(p.slug)), title: p.name, desc: p.description,
    });
  });
  app.get('/kitchen', (req, res) => res.page('kitchen', { recipes: recipes(), products: products(), title: 'Hashem’s Kitchen', desc: 'Everyday ways to enjoy peanut butter, the way Uganda already eats peanuts.' }));
  app.get('/kitchen/:slug', (req, res, next) => {
    const r = recipes().find((x) => x.slug === req.params.slug);
    if (!r) return next();
    const f = r.flavours.split(',');
    return res.page('recipe', { r, uses: products().filter((p) => f.includes(p.slug)), title: r.title, desc: r.intro });
  });
  for (const [name, title, desc, calm] of [
    ['about', 'About us', 'Baruch Hashem is a Ugandan-owned peanut value-addition company, established in 2022.', false],
    ['food-safety', 'Food safety and nutrition', 'Why it matters how peanuts are grown, stored and processed, and what to ask about the food you buy.', false],
    ['impact', 'Our impact', 'What Baruch Hashem is doing now, and what it plans to do next.', true],
    ['work-with-us', 'Work with us', 'For farmer groups, shops, schools and organisations that want to work with Baruch Hashem.', true],
    ['training', 'Training and consultancy', 'Practical training in peanut processing, food safety, product development and business planning.', true],
    ['partnerships', 'Partnerships', 'The kinds of collaboration Baruch Hashem is open to.', true],
  ]) app.get(`/${name}`, (req, res) => res.page(name, { title, desc, calm }));
  app.get('/farmers', (req, res) => res.redirect(301, '/work-with-us'));
  app.get('/policies/:slug', (req, res, next) => {
    const p = db.prepare('SELECT * FROM pages WHERE slug=?').get(req.params.slug);
    if (!p || !(p.approved || drafts)) return next();
    return res.page('policy', { p, title: p.title });
  });

  // ---- cart ----
  const cartMap = (req) => Object.fromEntries(readCart(req).items.map((i) => [i.id, i.qty]));
  app.get('/cart', (req, res) => res.page('cart', { title: 'Your cart' }));
  app.post('/cart/add', (req, res) => {
    const map = cartMap(req);
    const id = Number(req.body.variant) || 0;
    const qty = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(req.body.qty)) || 1));
    map[id] = Math.min(MAX_QTY, (map[id] || 0) + qty);
    writeCart(res, map);
    res.redirect(303, '/cart');
  });
  app.post('/cart/update', (req, res) => {
    const map = cartMap(req);
    const id = Number(req.body.variant) || 0;
    const qty = Math.min(MAX_QTY, Math.floor(Number(req.body.qty)) || 0);
    if (qty > 0 && map[id]) map[id] = qty; else delete map[id];
    writeCart(res, map);
    res.redirect(303, '/cart');
  });

  // ---- checkout ----
  const orderLimit = rateLimit(10, 60);
  const enquiryLimit = rateLimit(8, 60);
  const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
  const oneLine = (v, max) => clean(v, max).replace(/\s+/g, ' ');
  const isEmail = (v) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
  const isPhone = (v) => { const n = v.replace(/\D/g, '').length; return /^\+?[\d\s()-]+$/.test(v) && n >= 9 && n <= 15; };

  app.get('/checkout', (req, res) => {
    const cart = readCart(req);
    if (!cart.items.length || cart.items.some((i) => i.short)) return res.redirect('/cart');
    return res.page('checkout', { title: 'Checkout', f: {}, errors: {}, key: token() });
  });
  app.post('/checkout', async (req, res) => {
    const b = req.body;
    const s = settings();
    const key = clean(b.key, 60) || token();
    const done = db.prepare('SELECT token FROM orders WHERE submit_key=?').get(key);
    if (done) return res.redirect(303, `/order/${done.token}`); // the same form sent twice
    const cart = readCart(req);
    if (!cart.items.length) return res.redirect(303, '/cart');
    const f = {
      name: oneLine(b.name, 100), phone: oneLine(b.phone, 30), email: oneLine(b.email, 150), area: oneLine(b.area, 100),
      address: clean(b.address, 400), notes: clean(b.notes, 500), payment: String(b.payment || ''),
    };
    const errors = {};
    if (f.name.length < 2) errors.name = 'Enter your name.';
    if (!isPhone(f.phone)) errors.phone = 'Enter a phone number we can call, with at least 9 digits.';
    if (f.email && !isEmail(f.email)) errors.email = 'Check this email address, or leave it empty.';
    if (f.area.length < 2) errors.area = 'Tell us which area to deliver to.';
    if (f.address.length < 4) errors.address = 'Enter an address or a nearby landmark.';
    if (!Object.hasOwn(PAYMENT, f.payment)) errors.payment = 'Choose how you would like to pay.';
    if (!Object.keys(errors).length && !orderLimit(req.ip)) errors.form = 'Too many orders from this connection. Please wait a while, or order on WhatsApp.';
    if (Object.keys(errors).length) return res.page('checkout', { title: 'Checkout', f, errors, key }, 422);

    const fee = deliveryAreas(s).find((a) => a.name.toLowerCase() === f.area.toLowerCase())?.fee ?? null;
    const tok = token();
    let id;
    try {
      id = tx(db, () => {
        for (const i of cart.items) {
          const r = db.prepare('UPDATE variants SET stock = stock - ? WHERE id=? AND stock IS NOT NULL AND stock >= ?').run(i.qty, i.id, i.qty);
          if (!r.changes && i.stock !== null) throw new Error('stock');
        }
        const row = db.prepare(`INSERT INTO orders (token,submit_key,created_at,name,phone,email,area,address,notes,payment,subtotal,delivery_fee)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(tok, key, new Date().toISOString(), f.name, f.phone, f.email, f.area, f.address, f.notes, f.payment, cart.subtotal, fee);
        const oid = Number(row.lastInsertRowid);
        const ins = db.prepare('INSERT INTO order_items (order_id,variant_id,name,label,price,qty) VALUES (?,?,?,?,?,?)');
        for (const i of cart.items) ins.run(oid, i.id, i.name, i.label, i.price, i.qty);
        return oid;
      });
    } catch (err) {
      if (err.message !== 'stock') throw err;
      return res.redirect(303, '/cart');
    }
    res.clearCookie('cart');
    res.redirect(303, `/order/${tok}`);

    // The order is saved and the customer has their answer. Emails follow.
    const list = cart.items.map((i) => `${i.qty} x ${i.name} ${i.label}: ${money(i.total)}`).join('\n');
    const total = `${list}\n\nProducts: ${money(cart.subtotal)}\nDelivery: ${fee === null ? 'to be agreed' : money(fee)}`;
    const st = await mail({
      to: s.orders_email || s.email, replyTo: f.email, subject: `New order ${id} from ${f.name}`,
      text: `${total}\n\nPayment: ${PAYMENT[f.payment]}\n\n${f.name}\n${f.phone}\n${f.email}\n${f.area}\n${f.address}\n\nNotes: ${f.notes || 'none'}\n\nManage this order: ${config.siteUrl}/admin/orders/${id}`,
    });
    db.prepare('UPDATE orders SET email_status=? WHERE id=?').run(st, id);
    if (f.email) {
      await mail({
        to: f.email, replyTo: s.orders_email || s.email, subject: `We have your order (${id})`,
        text: `Hello ${f.name},\n\nThank you for ordering Hashem’s Peanut Butter.\n\n${total}\n\nWe will contact you on ${f.phone} to confirm your order, delivery and payment (${PAYMENT[f.payment]}). Please do not pay until we have confirmed.\n\nYour order: ${config.siteUrl}/order/${tok}\n\nBaruch Hashem`,
      });
    }
    return undefined;
  });
  app.get('/order/:token', (req, res, next) => {
    const o = db.prepare('SELECT * FROM orders WHERE token=?').get(req.params.token);
    if (!o) return next();
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'same-origin' });
    return res.page('order', { o, items: db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id), title: 'Order received' });
  });

  // ---- enquiries ----
  const contactPage = { title: 'Contact and partner with us', desc: 'Talk to Baruch Hashem about orders, distribution, partnerships, farming or training.' };
  app.get('/contact', (req, res) => {
    const type = String(req.query.type || '');
    return res.page('contact', { ...contactPage, f: { type: Object.hasOwn(ENQUIRY, type) ? type : '' }, errors: {}, sent: req.query.sent === '1' });
  });
  app.post('/contact', async (req, res) => {
    const b = req.body;
    if (b.website) return res.redirect(303, '/contact?sent=1'); // hidden field that only bots fill in
    const f = {
      type: String(b.type || ''), name: oneLine(b.name, 100), organisation: oneLine(b.organisation, 150),
      phone: oneLine(b.phone, 30), email: oneLine(b.email, 150), message: clean(b.message, 4000),
    };
    const errors = {};
    if (!Object.hasOwn(ENQUIRY, f.type)) errors.type = 'Choose the option that fits you best.';
    if (f.name.length < 2) errors.name = 'Enter your name.';
    if (f.email && !isEmail(f.email)) errors.email = 'Check this email address.';
    if (f.phone && !isPhone(f.phone)) errors.phone = 'Check this phone number.';
    if (!f.email && !f.phone) errors.phone = 'Enter a phone number or an email so we can reply.';
    if (f.message.length < 5) errors.message = 'Write a short message.';
    if (!Object.keys(errors).length && !enquiryLimit(req.ip)) errors.form = 'Too many messages from this connection. Please wait a while, or use WhatsApp.';
    if (Object.keys(errors).length) return res.page('contact', { ...contactPage, f, errors, sent: false }, 422);
    const id = db.prepare('INSERT INTO enquiries (created_at,type,name,organisation,phone,email,message) VALUES (?,?,?,?,?,?,?)')
      .run(new Date().toISOString(), f.type, f.name, f.organisation, f.phone, f.email, f.message).lastInsertRowid;
    res.redirect(303, '/contact?sent=1');
    const s = settings();
    const st = await mail({
      to: s[`email_${f.type}`] || s.email, replyTo: f.email, subject: `Website enquiry: ${ENQUIRY[f.type]}`,
      text: `From: ${f.name}\nOrganisation: ${f.organisation || '-'}\nPhone: ${f.phone || '-'}\nEmail: ${f.email || '-'}\n\n${f.message}`,
    });
    db.prepare('UPDATE enquiries SET email_status=? WHERE id=?').run(st, id);
    return undefined;
  });

  // ---- admin, robots, errors ----
  app.use('/admin', adminRouter({ db, config, secure, secret: randomBytes(32) }));
  app.get('/robots.txt', (req, res) => res.type('text').send(drafts ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nDisallow: /admin\nDisallow: /order\nSitemap: ${config.siteUrl}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => {
    const urls = ['/', '/shop', '/kitchen', '/about', '/food-safety', '/impact', '/work-with-us', '/training', '/partnerships', '/contact',
      ...products().map((p) => `/shop/${p.slug}`), ...recipes().map((r) => `/kitchen/${r.slug}`)];
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${escapeHtml(config.siteUrl + u)}</loc></url>`).join('')}</urlset>`);
  });
  app.get('/healthz', (req, res) => res.send('ok'));
  app.use((req, res) => res.page('message', { title: 'Page not found', text: 'That page does not exist, or it has moved.' }, 404));
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : err.name === 'MulterError' ? 400 : 500;
    if (status === 500) console.error(err);
    if (res.headersSent || !res.page) return next(err);
    return res.page('message', { title: 'Something went wrong', text: status === 400 ? 'We could not use that. If you uploaded a photo, check that it is an image under 12 MB, then go back and try again.' : 'Please go back and try again. If it keeps happening, contact us on WhatsApp.' }, status).catch(next);
  });
  return app;
}
