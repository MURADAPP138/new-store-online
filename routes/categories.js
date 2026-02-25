const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// عام: قائمة الفئات (للفلتر في المتجر)
router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, name_ar ASC').all();
  res.json({ categories: rows });
});

// أدمن: إنشاء فئة
router.post('/', authMiddleware, (req, res) => {
  const b = req.body || {};
  const nameAr = b.name_ar || b.nameAr || '';
  const slug = b.slug || nameAr.replace(/\s+/g, '-').toLowerCase();
  db.prepare('INSERT INTO categories (name_ar, name_en, slug, sort_order) VALUES (?, ?, ?, ?)')
    .run(nameAr, b.name_en || b.nameEn || null, slug, parseInt(b.sort_order, 10) || 0);
  const row = db.prepare('SELECT * FROM categories WHERE id = last_insert_rowid()').get();
  res.status(201).json(row);
});

// أدمن: تحديث فئة
router.put('/:id', authMiddleware, (req, res) => {
  const b = req.body || {};
  const r = db.prepare('UPDATE categories SET name_ar=?, name_en=?, slug=?, sort_order=? WHERE id=?').run(
    b.name_ar !== undefined ? b.name_ar : null,
    b.name_en !== undefined ? b.name_en : null,
    b.slug !== undefined ? b.slug : null,
    b.sort_order !== undefined ? parseInt(b.sort_order, 10) : 0,
    req.params.id
  );
  if (r.changes === 0) return res.status(404).json({ error: 'الفئة غير موجودة' });
  res.json(db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id));
});

// أدمن: حذف فئة
router.delete('/:id', authMiddleware, (req, res) => {
  const r = db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'الفئة غير موجودة' });
  res.json({ success: true });
});

module.exports = router;
