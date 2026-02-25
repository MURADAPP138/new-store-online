const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'store.db');
const schemaPath = path.join(__dirname, 'schema.sql');

const db = new Database(dbPath);
const schema = fs.readFileSync(schemaPath, 'utf8');
db.exec(schema);

// إنشاء أدمن افتراضي: admin / admin123
const defaultPassword = 'admin123';
const hash = bcrypt.hashSync(defaultPassword, 10);
const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get('admin');
if (!existing) {
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('admin', hash);
}

console.log('تم تهيئة قاعدة البيانات. الدخول: admin / admin123');
db.close();
