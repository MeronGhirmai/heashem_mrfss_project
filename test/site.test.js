import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../app.js';

const PW = 'test-only-password';
async function start(opts = {}) {
  const sent = [];
  const app = createApp({
    dataDir: mkdtempSync(path.join(tmpdir(), 'bh-')), siteUrl: 'http://localhost', adminPassword: PW,
    mailer: async (m) => { sent.push(m); return opts.mailStatus || 'sent'; }, ...opts,
  });
  const server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://localhost:${server.address().port}`;
  const jar = {};
  const go = async (url, body, headers = {}) => {
    const r = await fetch(base + url, {
      method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body instanceof FormData ? body : body && new URLSearchParams(body),
    });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v; }
    return { status: r.status, to: r.headers.get('location'), html: await r.text() };
  };
  return { go, jar, sent, db: app.locals.db, stop: () => server.close() };
}
const details = { name: 'Test Person', phone: '0700000000', area: 'Kampala', address: 'Near the market', payment: 'mtn' };
const price = (db, slug, p, stock = null) => db.prepare('UPDATE variants SET price=?,stock=?,placeholder=0 WHERE product_id=(SELECT id FROM products WHERE slug=?)').run(p, stock, slug);
const vid = (db, slug) => db.prepare('SELECT v.id FROM variants v JOIN products p ON p.id=v.product_id WHERE p.slug=?').get(slug).id;

test('every public page loads, every internal link works, live mode shows no drafts', async () => {
  for (const previewDrafts of [false, true]) {
    const s = await start({ previewDrafts });
    const seen = new Set(); const queue = ['/'];
    while (queue.length) {
      const u = queue.pop(); if (seen.has(u)) continue; seen.add(u);
      const r = await s.go(u);
      assert.equal(r.status, 200, u);
      if (!previewDrafts && !u.startsWith('/img') && !u.startsWith('/css')) {
        assert.ok(!r.html.includes('class="draft"'), `draft badge on ${u}`);
        assert.ok(!r.html.includes('COFIA'), `COFIA named without approval on ${u}`);
      }
      assert.ok(!/undefined|lorem|TODO/i.test(r.html.replace(/<style[\s\S]*?<\/style>/g, '')) || /^\/(img|css|fonts)/.test(u), `leftover text on ${u}`);
      for (const m of r.html.matchAll(/(?:href|src)="(\/[^"#]*)/g)) queue.push(m[1].replace(/&amp;/g, '&'));
    }
    assert.ok(seen.size > 20);
    s.stop();
  }
});

test('order: price comes from the server, stock drops, emails go out, resubmit does not duplicate', async () => {
  const s = await start(); price(s.db, 'plain', 1000, 5); const id = vid(s.db, 'plain');
  await s.go('/cart/add', { variant: id, qty: 2, price: 1 });
  const cart = s.jar.cart;
  const key = (await s.go('/checkout')).html.match(/name="key" value="([^"]+)/)[1];
  const r = await s.go('/checkout', { ...details, email: 'buyer@example.com', key });
  assert.equal(r.status, 303); assert.match(r.to, /^\/order\//);
  assert.match((await s.go(r.to)).html, /UGX 2,000/);
  await new Promise((ok) => { setTimeout(ok, 50); });
  assert.equal(s.sent.length, 2);
  s.jar.cart = cart;
  assert.equal((await s.go('/checkout', { ...details, key })).to, r.to);
  assert.equal(s.db.prepare('SELECT count(*) n FROM orders').get().n, 1);
  assert.equal(s.db.prepare('SELECT stock FROM variants WHERE id=?').get(id).stock, 3);
  s.stop();
});

test('order survives an email failure', async () => {
  const s = await start({ mailStatus: 'failed' }); price(s.db, 'plain', 1000);
  await s.go('/cart/add', { variant: vid(s.db, 'plain') });
  assert.match((await s.go('/checkout', { ...details, key: 'a' })).to, /^\/order\//);
  await new Promise((ok) => { setTimeout(ok, 50); });
  assert.equal(s.db.prepare('SELECT email_status FROM orders').get().email_status, 'failed');
  s.stop();
});

test('cannot order: estimated price on the live site, too many, or the unconfirmed sesame jar', async () => {
  const s = await start();
  await s.go('/cart/add', { variant: vid(s.db, 'plain') });
  assert.match((await s.go('/cart')).html, /Nothing in here/);
  price(s.db, 'plain-sesame', 1000);
  await s.go('/cart/add', { variant: vid(s.db, 'plain-sesame') });
  assert.match((await s.go('/cart')).html, /Nothing in here/);
  price(s.db, 'plain', 1000, 1);
  await s.go('/cart/add', { variant: vid(s.db, 'plain'), qty: 3 });
  assert.equal((await s.go('/checkout', { ...details, key: 'b' })).to, '/cart');
  assert.equal(s.db.prepare('SELECT count(*) n FROM orders').get().n, 0);
  s.stop();
});

test('draft mode shows estimates and can order them; the live site hides them', async () => {
  const d = await start({ previewDrafts: true });
  assert.match((await d.go('/shop')).html, /UGX<\/small> 15,000/);
  await d.go('/cart/add', { variant: vid(d.db, 'plain') });
  assert.match((await d.go('/cart')).html, /UGX 15,000/);
  d.stop();
  const l = await start();
  assert.ok(!/UGX/.test((await l.go('/shop')).html));
  assert.equal((await l.go('/farmers')).to, '/work-with-us');
  l.stop();
});

test('bad checkout details are explained and input is escaped', async () => {
  const s = await start(); price(s.db, 'plain', 1000);
  await s.go('/cart/add', { variant: vid(s.db, 'plain') });
  const r = await s.go('/checkout', { name: '<script>x</script>', phone: '12', key: 'c' });
  assert.equal(r.status, 422); assert.match(r.html, /at least 9 digits/); assert.ok(!r.html.includes('<script>x'));
  s.stop();
});

test('each enquiry type goes to its own address', async () => {
  const s = await start();
  for (const t of ['customer', 'distributor', 'grant', 'farmer', 'training', 'other']) {
    s.db.prepare('UPDATE settings SET value=? WHERE key=?').run(`${t}@example.com`, `email_${t}`);
    assert.equal((await s.go('/contact', { type: t, name: 'Test', phone: '0700000000', message: 'Hello there' })).to, '/contact?sent=1');
    assert.equal(s.sent.at(-1).to, `${t}@example.com`);
  }
  assert.equal((await s.go('/contact', { type: 'grant', name: 'T', message: '' })).status, 422);
  s.stop();
});

test('admin is locked, and the client can edit products, recipes and settings', async () => {
  const s = await start();
  assert.equal((await s.go('/admin/products')).to, '/admin/login');
  assert.equal((await s.go('/admin/settings', { whatsapp: '1' })).to, '/admin/login');
  assert.equal((await s.go('/admin/login', { password: 'wrong' })).status, 401);
  assert.equal((await s.go('/admin/login', { password: PW }, { origin: 'http://evil.example' })).status, 403);
  assert.equal((await s.go('/admin/login', { password: PW })).to, '/admin');
  const id = vid(s.db, 'plain');
  const small = s.db.prepare("SELECT id FROM variants WHERE product_id=1 AND label='250 g'").get().id;
  const form = () => { const f = new FormData(); for (const [k, v] of Object.entries({ name: 'Plain', description: 'd', visible: 'on', orderable: 'on', [`label_${id}`]: '500 g', [`price_${id}`]: '12,500', [`stock_${id}`]: '', [`active_${id}`]: 'on', [`label_${small}`]: '250 g', [`price_${small}`]: '8000', [`stock_${small}`]: '', [`active_${small}`]: 'on' })) f.set(k, v); return f; };
  const good = form();
  good.set('photo', new Blob([await sharp({ create: { width: 2000, height: 50, channels: 3, background: 'red' } }).jpeg().toBuffer()]), 'a.jpg');
  assert.match((await s.go('/admin/products/1', good)).to, /saved=1/);
  assert.match((await s.go('/shop')).html, /UGX<\/small> 12,500/);
  assert.ok(!(await s.go('/shop')).html.includes('8,000'), 'an estimate nobody confirmed stays hidden');
  const tick = form(); tick.set(`confirmed_${small}`, 'on');
  assert.match((await s.go('/admin/products/1', tick)).to, /saved=1/);
  assert.match((await s.go('/shop')).html, /UGX<\/small> 8,000/);
  const photo = s.db.prepare('SELECT photo FROM products WHERE id=1').get().photo;
  assert.equal((await s.go(photo)).status, 200);
  const bad = form(); bad.set('photo', new Blob(['<svg onload=alert(1)>nope']), 'a.jpg');
  assert.equal((await s.go('/admin/products/1', bad)).status, 400);
  const word = form(); word.set(`price_${id}`, 'ten');
  assert.match((await s.go('/admin/products/1', word)).to, /error=1/);
  for (const u of ['/admin', '/admin/products', '/admin/products/5', '/admin/recipes', '/admin/recipes/1', '/admin/policies', '/admin/enquiries', '/admin/settings']) assert.equal((await s.go(u)).status, 200, u);
  // cancelling puts stock back once
  price(s.db, 'plain', 1000, 4); await s.go('/cart/add', { variant: id, qty: 3 }); await s.go('/checkout', { ...details, key: 'z' });
  assert.equal((await s.go('/admin/orders/1')).status, 200);
  await s.go('/admin/orders/1', { status: 'cancelled' }); await s.go('/admin/orders/1', { status: 'cancelled' });
  assert.equal(s.db.prepare('SELECT stock FROM variants WHERE id=?').get(id).stock, 4);
  s.stop();
});
