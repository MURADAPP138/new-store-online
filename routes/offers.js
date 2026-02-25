const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function offerToJson(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    offerType: row.offer_type,
    productId: row.product_id ? 'p-' + row.product_id : null,
    giftProductId: row.gift_product_id ? 'p-' + row.gift_product_id : null,
    minOrderValue: row.min_order_value != null ? parseFloat(row.min_order_value) : null,
    getCount: row.get_count != null ? parseInt(row.get_count, 10) : null,
    labelAr: row.label_ar,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: !!row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// عام: قائمة العروض النشطة (للمتجر — يربط بالمنتجات لاحقاً)
router.get('/', (req, res) => {
  const today = req.query.today || todayStr();
  const rows = db.prepare(
    `SELECT * FROM offers WHERE is_active = 1 AND start_date <= ? AND end_date >= ? ORDER BY id DESC`
  ).all(today, today);
  const list = rows.map(r => {
    const o = offerToJson(r);
    let product = null;
    let giftProduct = null;
    if (r.product_id) {
      const p = db.prepare('SELECT id, name, price, image FROM products WHERE id = ?').get(r.product_id);
      if (p) product = { id: 'p-' + p.id, name: p.name, price: parseFloat(p.price) || 0, image: p.image };
    }
    if (r.gift_product_id) {
      const g = db.prepare('SELECT id, name, price, image FROM products WHERE id = ?').get(r.gift_product_id);
      if (g) giftProduct = { id: 'p-' + g.id, name: g.name, price: parseFloat(g.price) || 0, image: g.image };
    }
    return { ...o, product, giftProduct };
  });
  res.json({ offers: list });
});

// أدمن: كل العروض
router.get('/admin/all', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM offers ORDER BY start_date DESC, id DESC').all();
  res.json({ offers: rows.map(offerToJson) });
});

// أدمن: عرض واحد للتعديل
router.get('/admin/:id', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM offers WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'العرض غير موجود' });
  res.json(offerToJson(row));
});

// أدمن: إنشاء عرض
router.post('/', authMiddleware, (req, res) => {
  try {
    const b = req.body || {};
    const offerType = b.offerType || b.offer_type || 'bogo';
    const productId = b.productId != null ? String(b.productId).replace(/^p-/, '') : null;
    const giftProductId = b.giftProductId != null ? String(b.giftProductId).replace(/^p-/, '') : null;
    const startDate = b.startDate || b.start_date || todayStr();
    const endDate = b.endDate || b.end_date || startDate;
    const labelAr = b.labelAr || b.label_ar || '';
    const getCount = b.getCount != null ? parseInt(b.getCount, 10) : (offerType === 'buy1_get2' ? 2 : 1);
    const minOrderValue = b.minOrderValue != null ? parseFloat(b.minOrderValue) : null;
    db.prepare(
      `INSERT INTO offers (name, offer_type, product_id, gift_product_id, min_order_value, get_count, label_ar, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      b.name || 'عرض',
      offerType,
      productId || null,
      giftProductId || null,
      minOrderValue,
      offerType === 'bogo' || offerType === 'buy1_get2' ? getCount : null,
      labelAr,
      startDate,
      endDate,
      b.isActive !== false ? 1 : 0
    );
    const row = db.prepare('SELECT * FROM offers WHERE id = last_insert_rowid()').get();
    return res.status(201).json(offerToJson(row));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في حفظ العرض' });
  }
});

// أدمن: تحديث عرض
router.put('/:id', authMiddleware, (req, res) => {
  try {
    const id = req.params.id;
    const b = req.body || {};
    const row = db.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'العرض غير موجود' });
    const offerType = b.offerType !== undefined ? b.offerType : b.offer_type || row.offer_type;
    const productId = b.productId !== undefined ? (b.productId ? String(b.productId).replace(/^p-/, '') : null) : row.product_id;
    const giftProductId = b.giftProductId !== undefined ? (b.giftProductId ? String(b.giftProductId).replace(/^p-/, '') : null) : row.gift_product_id;
    const getCount = b.getCount !== undefined ? parseInt(b.getCount, 10) : row.get_count;
    const minOrderValue = b.minOrderValue !== undefined ? (b.minOrderValue ? parseFloat(b.minOrderValue) : null) : row.min_order_value;
    db.prepare(
      `UPDATE offers SET name=?, offer_type=?, product_id=?, gift_product_id=?, min_order_value=?, get_count=?, label_ar=?, start_date=?, end_date=?, is_active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
    ).run(
      b.name !== undefined ? b.name : row.name,
      offerType,
      productId,
      giftProductId,
      minOrderValue,
      (offerType === 'bogo' || offerType === 'buy1_get2') ? getCount : null,
      b.labelAr !== undefined ? b.labelAr : b.label_ar !== undefined ? b.label_ar : row.label_ar,
      b.startDate !== undefined ? b.startDate : b.start_date !== undefined ? b.start_date : row.start_date,
      b.endDate !== undefined ? b.endDate : b.end_date !== undefined ? b.end_date : row.end_date,
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
      id
    );
    const updated = db.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    return res.json(offerToJson(updated));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في التحديث' });
  }
});

// أدمن: حذف عرض
router.delete('/:id', authMiddleware, (req, res) => {
  const r = db.prepare('DELETE FROM offers WHERE id = ?').run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'العرض غير موجود' });
  res.json({ success: true });
});

module.exports = router;
