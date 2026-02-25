const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const dataDir = path.join(__dirname, 'data');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}
const dbPath = path.join(dataDir, 'store.db');
const db = new Database(dbPath);

// إنشاء الجداول إن لم تكن موجودة
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT, description TEXT, price REAL, image TEXT,
    category TEXT, is_active INTEGER DEFAULT 1, created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image TEXT, link TEXT, title TEXT, sort_order INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE, password_hash TEXT, created_at TEXT
  );
`);

// إعداد افتراضي: عملة، عنوان الصفحة
const defaultSettings = [
  ['currency', 'ر.س'],
  ['store_name', 'متجر المكملات'],
  ['home_blocks', '[]'],
  ['category_display', '[]']
];
const stmt = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of defaultSettings) stmt.run(k, v);

// إضافة أعمدة ناقصة لجدول products إن وُجد (لتحديث قواعد قديمة)
const productColumns = [
  ['slug', 'TEXT'],
  ['brand', 'TEXT'],
  ['main_category', 'TEXT'],
  ['type', 'TEXT'],
  ['old_price', 'REAL'],
  ['url', 'TEXT'],
  ['quantity', 'INTEGER DEFAULT 0'],
  ['minimum_quantity', 'INTEGER DEFAULT 0'],
  ['barcode', 'TEXT'],
  ['item_no', 'TEXT'],
  ['global_type', 'TEXT'],
  ['description', 'TEXT'],
  ['is_featured', 'INTEGER DEFAULT 0'],
  ['updated_at', 'TEXT'],
];
productColumns.forEach(function (col) {
  try {
    db.exec('ALTER TABLE products ADD COLUMN ' + col[0] + ' ' + col[1]);
  } catch (e) { /* العمود موجود */ }
});

// أعمدة ناقصة لجدول banners
try { db.exec('ALTER TABLE banners ADD COLUMN is_active INTEGER DEFAULT 1'); } catch (e) {}
try { db.exec('ALTER TABLE banners ADD COLUMN is_main INTEGER DEFAULT 0'); } catch (e) {}

// جدول admins للدخول (إن لم يكن موجوداً من init-db)
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
} catch (e) {}

// إنشاء مستخدم أدمن افتراضي إن لم يوجد (admin / admin123)
try {
  const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get('admin');
  if (!existing) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('admin', hash);
  }
} catch (e) {}

module.exports = db;
