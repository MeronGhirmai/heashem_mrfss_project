import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PLACEHOLDERS, seed } from './seed.js';

export function openDb(dataDir) {
  mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'site.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '', best_for TEXT NOT NULL DEFAULT '', best_for_approved INTEGER NOT NULL DEFAULT 0,
      contents TEXT NOT NULL DEFAULT '', allergy TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, ink TEXT NOT NULL,
      photo TEXT NOT NULL DEFAULT '', orderable INTEGER NOT NULL DEFAULT 1, visible INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS variants (
      id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), label TEXT NOT NULL,
      price INTEGER, stock INTEGER, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS recipes (
      id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, intro TEXT NOT NULL DEFAULT '',
      flavours TEXT NOT NULL DEFAULT '', prep TEXT NOT NULL DEFAULT '', servings TEXT NOT NULL DEFAULT '',
      ingredients TEXT NOT NULL DEFAULT '', steps TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '',
      approved INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS pages (slug TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, submit_key TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL,
      name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', area TEXT NOT NULL, address TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL, subtotal INTEGER NOT NULL, delivery_fee INTEGER,
      status TEXT NOT NULL DEFAULT 'new', paid INTEGER NOT NULL DEFAULT 0, email_status TEXT NOT NULL DEFAULT 'pending');
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), variant_id INTEGER NOT NULL,
      name TEXT NOT NULL, label TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, organisation TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', message TEXT NOT NULL, handled INTEGER NOT NULL DEFAULT 0,
      email_status TEXT NOT NULL DEFAULT 'pending');
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  if (!db.prepare('SELECT 1 FROM products LIMIT 1').get()) tx(db, () => seed(db));
  migrate(db);
  migrate2(db);
  return db;
}

// Version 1: placeholder prices and sizes, what each flavour is made with, and the footer credit.
// Anything the client has already typed in is left alone.
function migrate(db) {
  if (db.prepare('PRAGMA user_version').get().user_version >= 1) return;
  tx(db, () => {
    db.exec('ALTER TABLE variants ADD COLUMN placeholder INTEGER NOT NULL DEFAULT 0');
    for (const [slug, { prices, contents }] of Object.entries(PLACEHOLDERS)) {
      const p = db.prepare('SELECT id, contents FROM products WHERE slug=?').get(slug);
      if (!p) continue;
      if (!p.contents) db.prepare('UPDATE products SET contents=? WHERE id=?').run(contents, p.id);
      const vs = db.prepare('SELECT * FROM variants WHERE product_id=?').all(p.id);
      if (vs.length !== 1 || vs[0].price !== null || vs[0].label !== '500 g') continue;
      db.prepare('UPDATE variants SET price=?, placeholder=1 WHERE id=?').run(prices['500 g'], vs[0].id);
      db.prepare("INSERT INTO variants (product_id,label,price,placeholder) VALUES (?,'250 g',?,1)").run(p.id, prices['250 g']);
    }
    const s = db.prepare('INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)');
    s.run('credit_name', 'Meron and Rahil, Maarifasasa');
    s.run('credit_link', 'https://github.com/MeronGhirmai');
    db.exec('PRAGMA user_version = 1');
  });
}

// Version 2: the estimates are the same for every flavour of the same size. Prices the client confirmed are left alone.
function migrate2(db) {
  if (db.prepare('PRAGMA user_version').get().user_version >= 2) return;
  tx(db, () => {
    db.exec("UPDATE variants SET price = CASE label WHEN '250 g' THEN 8000 ELSE 15000 END WHERE placeholder=1 AND label IN ('250 g','500 g')");
    db.exec('PRAGMA user_version = 2');
  });
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
