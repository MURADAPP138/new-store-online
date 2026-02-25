const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// عام: قائمة البانرات للهوم (الرئيسي أولاً ثم الباقي)
router.get('/', (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM banners WHERE is_active = 1 ORDER BY COALESCE(is_main, 0) DESC, sort_order ASC, id ASC"
  ).all();
  const banners = rows.map(r => ({
    id: r.id,
    image: r.image,
    link: r.link || '#products',
    title: r.title,
    sortOrder: r.sort_order,
  }));
  res.json({ banners });
});

// أدمن: كل البانرات (مع is_main)
router.get('/all', authMiddleware, (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM banners ORDER BY COALESCE(is_main, 0) DESC, sort_order ASC, id ASC"
  ).all();
  res.json({ banners: rows });
});

// أدمن: إنشاء بانر (isMain = بانر رئيسي)
router.post('/', authMiddleware, (req, res) => {
  const b = req.body || {};
  const isMain = b.isMain === true || b.isMain === 1 ? 1 : 0;
  if (isMain === 1) db.prepare('UPDATE banners SET is_main = 0').run();
  db.prepare(
    'INSERT INTO banners (image, link, title, sort_order, is_active, is_main) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    b.image || '',
    b.link || '#products',
    b.title || null,
    parseInt(b.sortOrder, 10) || 0,
    b.isActive !== false ? 1 : 0,
    isMain
  );
  const row = db.prepare('SELECT * FROM banners WHERE id = last_insert_rowid()').get();
  res.status(201).json(row);
});

// أدمن: تحديث بانر
router.put('/:id', authMiddleware, (req, res) => {
  const id = req.params.id;
  const b = req.body || {};
  if (b.isMain === true || b.isMain === 1) db.prepare('UPDATE banners SET is_main = 0').run();
  const r = db.prepare(
    'UPDATE banners SET image=?, link=?, title=?, sort_order=?, is_active=?, is_main=? WHERE id=?'
  ).run(
    b.image !== undefined ? b.image : null,
    b.link !== undefined ? b.link : null,
    b.title !== undefined ? b.title : null,
    b.sortOrder !== undefined ? parseInt(b.sortOrder, 10) : 0,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : 1,
    b.isMain !== undefined ? (b.isMain ? 1 : 0) : 0,
    id
  );
  if (r.changes === 0) return res.status(404).json({ error: 'البانر غير موجود' });
  const row = db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
  res.json(row);
});

// أدمن: حذف بانر
router.delete('/:id', authMiddleware, (req, res) => {
  const r = db.prepare('DELETE FROM banners WHERE id = ?').run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'البانر غير موجود' });
  res.json({ success: true });
});

module.exports = router;
