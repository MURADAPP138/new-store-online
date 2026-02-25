const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ?')
    .run(key, value, value);
}

// عام: جلب إعدادات المتجر للواجهة الأمامية
router.get('/public', (req, res) => {
  const img = getSetting('stacks_banner_image');
  const settings = {
    currency: getSetting('currency') || 'ر.س',
    whatsapp_number: getSetting('whatsapp_number') || '966550226408',
    store_name: getSetting('store_name') || 'متجر المكملات',
    featured_count: parseInt(getSetting('featured_count'), 10) || 12,
    stacksBanner: img ? { image: img, link: getSetting('stacks_banner_link') || '#', title: getSetting('stacks_banner_title') || '' } : null,
  };
  res.json(settings);
});

// أدمن: جلب كل الإعدادات
router.get('/', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  rows.forEach(r => { settings[r.key] = r.value; });
  res.json(settings);
});

// أدمن: تحديث إعدادات
router.put('/', authMiddleware, (req, res) => {
  const body = req.body || {};
  const allowed = ['currency', 'whatsapp_number', 'store_name', 'featured_count', 'stacks_banner_image', 'stacks_banner_link', 'stacks_banner_title', 'home_section_title', 'home_section_product_ids', 'home_blocks', 'category_display'];
  allowed.forEach(key => {
    if (body[key] !== undefined) setSetting(key, typeof body[key] === 'string' ? body[key] : JSON.stringify(body[key]));
  });
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  rows.forEach(r => { settings[r.key] = r.value; });
  res.json(settings);
});

module.exports = router;
