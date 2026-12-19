import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import path from 'node:path';
import { tx } from './db.js';
import { cookies, rateLimit, safeEqual, sessions, slugify, token } from './util.js';

const STATUSES = ['new', 'confirmed', 'sent', 'delivered', 'cancelled'];
const SETTINGS = ['tagline', 'whatsapp', 'phone', 'email', 'address', 'social_handle', 'facebook', 'instagram', 'tiktok', 'delivery_areas', 'credit_name', 'credit_link',
  'orders_email', 'email_customer', 'email_distributor', 'email_grant', 'email_farmer', 'email_training', 'email_other'];

export function adminRouter({ db, config, secure, secret }) {
  const r = express.Router();
  const sess = sessions(secret);
  const loginLimit = rateLimit(8, 15);
  const ready = config.adminPassword.length >= 12;
  const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
  const back = (res, url) => res.redirect(303, `${url}?saved=1`);
  // Empty means "not set". Anything else must be a whole number.
  const whole = (v) => {
    const t = String(v ?? '').replace(/[,\s]/g, '');
    if (t === '') return null;
    return /^\d{1,9}$/.test(t) ? Number(t) : NaN;
  };

  r.use((req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); next(); });
  r.get('/login', (req, res) => res.page('admin/login', { title: 'Log in', error: '', ready }));
  r.post('/login', (req, res) => {
    const allowed = loginLimit(req.ip);
    if (ready && allowed && safeEqual(req.body.password || '', config.adminPassword)) {
      res.cookie('admin', sess.create(), { httpOnly: true, sameSite: 'strict', secure, path: '/admin', maxAge: 12 * 3600e3 });
      return res.redirect(303, '/admin');
    }
    return res.page('admin/login', { title: 'Log in', ready, error: allowed ? 'That password is not right.' : 'Too many tries. Wait 15 minutes.' }, 401);
  });
  r.use((req, res, next) => (sess.valid(cookies(req).admin) ? next() : res.redirect(303, '/admin/login')));
  r.use((req, res, next) => {
    const page = res.page;
    res.page = (name, data, status) => page(name, { saved: req.query.saved === '1', ...data }, status);
    next();
  });
  r.post('/logout', (req, res) => { res.clearCookie('admin', { path: '/admin' }); res.redirect(303, '/admin/login'); });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 1 } }).single('photo');
  // Re-encoding proves the file is an image, shrinks phone photos and strips location data.
  const savePhoto = async (file) => {
    if (!file) return null;
    const name = `${token()}.webp`;
    try {
      await sharp(file.buffer).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 })
        .toFile(path.resolve(config.dataDir, 'uploads', name));
    } catch { throw Object.assign(new Error('Not an image'), { status: 400 }); }
    return `/uploads/${name}`;
  };
  const uniqueSlug = (table, text, fallback) => {
    let slug = slugify(text) || fallback;
    while (db.prepare(`SELECT 1 FROM ${table} WHERE slug=?`).get(slug)) slug += '-2';
    return slug;
  };
  const byId = (table, req) => db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(Number(req.params.id) || 0);

  // ---- orders ----
  r.get('/', (req, res) => res.page('admin/orders', { title: 'Orders', orders: db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 300').all() }));
  r.get('/orders/:id', (req, res, next) => {
    const o = byId('orders', req);
    if (!o) return next();
    return res.page('admin/order', { title: `Order ${o.id}`, o, STATUSES, items: db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id) });
  });
  r.post('/orders/:id', (req, res, next) => {
    const o = byId('orders', req);
    if (!o) return next();
    const status = o.status !== 'cancelled' && STATUSES.includes(req.body.status) ? req.body.status : o.status;
    const fee = whole(req.body.delivery_fee);
    tx(db, () => {
      db.prepare('UPDATE orders SET status=?, paid=?, delivery_fee=? WHERE id=?').run(status, req.body.paid ? 1 : 0, Number.isNaN(fee) ? o.delivery_fee : fee, o.id);
      if (status === 'cancelled' && o.status !== 'cancelled') {
        for (const i of db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)) {
          db.prepare('UPDATE variants SET stock=stock+? WHERE id=? AND stock IS NOT NULL').run(i.qty, i.variant_id);
        }
      }
    });
    return back(res, `/admin/orders/${o.id}`);
  });

  // ---- products ----
  const variantsOf = (id) => db.prepare('SELECT * FROM variants WHERE product_id=? ORDER BY id').all(id);
  r.get('/products', (req, res) => res.page('admin/products', { title: 'Products', rows: db.prepare('SELECT * FROM products ORDER BY sort,id').all().map((p) => ({ ...p, variants: variantsOf(p.id) })) }));
  r.post('/products', (req, res) => {
    const name = str(req.body.name, 80) || 'New product';
    const id = db.prepare("INSERT INTO products (slug,name,color,ink,visible,orderable,sort) VALUES (?,?,'#1d4a9e','#ffffff',0,1,99)").run(uniqueSlug('products', name, 'product'), name).lastInsertRowid;
    res.redirect(303, `/admin/products/${id}`);
  });
  r.get('/products/:id', (req, res, next) => {
    const p = byId('products', req);
    if (!p) return next();
    return res.page('admin/product', { title: p.name, p, error: req.query.error === '1', variants: variantsOf(p.id) });
  });
  r.post('/products/:id', upload, async (req, res, next) => {
    const p = byId('products', req);
    if (!p) return next();
    const b = req.body;
    const url = `/admin/products/${p.id}`;
    const rows = variantsOf(p.id).map((v) => ({ id: v.id, k: v.id, old: v }));
    if (str(b.label_new, 60)) rows.push({ id: null, k: 'new' });
    const vs = rows.map(({ id, k, old }) => ({ id, old, label: str(b[`label_${k}`], 60), price: whole(b[`price_${k}`]), stock: whole(b[`stock_${k}`]), active: b[`active_${k}`] ? 1 : 0 }));
    if (vs.some((v) => Number.isNaN(v.price) || Number.isNaN(v.stock) || !v.label)) return res.redirect(303, `${url}?error=1`);
    const photo = await savePhoto(req.file);
    tx(db, () => {
      db.prepare('UPDATE products SET name=?,description=?,best_for=?,best_for_approved=?,contents=?,allergy=?,visible=?,orderable=?,photo=? WHERE id=?')
        .run(str(b.name, 80) || p.name, str(b.description), str(b.best_for), b.best_for_approved ? 1 : 0, str(b.contents), str(b.allergy),
          b.visible ? 1 : 0, b.orderable ? 1 : 0, photo || (b.remove_photo ? '' : p.photo), p.id);
      for (const v of vs) {
        // A price someone typed in is a real one. An untouched estimate stays one until it is ticked.
        const placeholder = v.id && v.old.placeholder && v.old.price === v.price && !b[`confirmed_${v.id}`] ? 1 : 0;
        if (v.id) db.prepare('UPDATE variants SET label=?,price=?,stock=?,active=?,placeholder=? WHERE id=?').run(v.label, v.price, v.stock, v.active, placeholder, v.id);
        else db.prepare('INSERT INTO variants (label,price,stock,active,product_id) VALUES (?,?,?,1,?)').run(v.label, v.price, v.stock, p.id);
      }
    });
    return back(res, url);
  });

  // ---- recipes ----
  r.get('/recipes', (req, res) => res.page('admin/recipes', { title: 'Recipes', rows: db.prepare('SELECT * FROM recipes ORDER BY sort,id').all() }));
  r.post('/recipes', (req, res) => {
    const title = str(req.body.title, 100) || 'New recipe';
    const id = db.prepare('INSERT INTO recipes (slug,title,sort) VALUES (?,?,99)').run(uniqueSlug('recipes', title, 'recipe'), title).lastInsertRowid;
    res.redirect(303, `/admin/recipes/${id}`);
  });
  r.get('/recipes/:id', (req, res, next) => {
    const x = byId('recipes', req);
    if (!x) return next();
    return res.page('admin/recipe', { title: x.title, r: x, flavours: db.prepare('SELECT slug,name FROM products ORDER BY sort,id').all() });
  });
  r.post('/recipes/:id', upload, async (req, res, next) => {
    const x = byId('recipes', req);
    if (!x) return next();
    const b = req.body;
    if (b.delete === 'yes') { db.prepare('DELETE FROM recipes WHERE id=?').run(x.id); return back(res, '/admin/recipes'); }
    const photo = await savePhoto(req.file);
    db.prepare('UPDATE recipes SET title=?,intro=?,flavours=?,prep=?,servings=?,ingredients=?,steps=?,approved=?,photo=? WHERE id=?')
      .run(str(b.title, 100) || x.title, str(b.intro), [].concat(b.flavours || []).join(','), str(b.prep, 60), str(b.servings, 60),
        str(b.ingredients), str(b.steps), b.approved ? 1 : 0, photo || (b.remove_photo ? '' : x.photo), x.id);
    return back(res, `/admin/recipes/${x.id}`);
  });

  // ---- policies ----
  r.get('/policies', (req, res) => res.page('admin/policies', { title: 'Policies', rows: db.prepare('SELECT * FROM pages ORDER BY rowid').all() }));
  r.post('/policies/:slug', (req, res) => {
    db.prepare('UPDATE pages SET title=?,body=?,approved=? WHERE slug=?').run(str(req.body.title, 80) || 'Policy', str(req.body.body, 20000), req.body.approved ? 1 : 0, req.params.slug);
    back(res, '/admin/policies');
  });

  // ---- enquiries ----
  r.get('/enquiries', (req, res) => res.page('admin/enquiries', { title: 'Enquiries', rows: db.prepare('SELECT * FROM enquiries ORDER BY handled,id DESC LIMIT 300').all() }));
  r.post('/enquiries/:id', (req, res) => {
    db.prepare('UPDATE enquiries SET handled=1-handled WHERE id=?').run(Number(req.params.id) || 0);
    back(res, '/admin/enquiries');
  });

  // ---- settings ----
  r.get('/settings', (req, res) => res.page('admin/settings', { title: 'Settings', mailReady: !!config.smtp }));
  r.post('/settings', (req, res) => {
    const up = db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    tx(db, () => {
      for (const k of SETTINGS) {
        let v = str(req.body[k], 3000);
        if (['facebook', 'instagram', 'tiktok', 'credit_link'].includes(k) && !v.startsWith('https://')) v = '';
        up.run(k, v);
      }
      up.run('cofia_approved', req.body.cofia_approved ? '1' : '0');
    });
    back(res, '/admin/settings');
  });
  return r;
}
