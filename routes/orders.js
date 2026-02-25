const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function genOrderNumber() {
  const n = db.prepare('SELECT COUNT(*) as c FROM orders').get().c + 1;
  return 'ORD-' + Date.now().toString(36).toUpperCase() + '-' + n;
}

// عام: إنشاء طلب (من المتجر عند إتمام الطلب)
router.post('/', (req, res) => {
  const b = req.body || {};
  const items = b.items || [];
  const total = parseFloat(b.total) || 0;
  if (items.length === 0) {
    return res.status(400).json({ error: 'السلة فارغة' });
  }
  const orderNumber = genOrderNumber();
  db.prepare(
    `INSERT INTO orders (order_number, customer_name, customer_phone, customer_notes, items_json, total, status, source)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(orderNumber, b.customerName || b.customer_name || '', b.customerPhone || b.customer_phone || '', b.customerNotes || b.customer_notes || '', JSON.stringify(items), total, b.source || 'store');
  const row = db.prepare('SELECT * FROM orders WHERE id = last_insert_rowid()').get();
  res.status(201).json({ order: row, orderNumber });
});

// أدمن: قائمة الطلبات
router.get('/', authMiddleware, (req, res) => {
  const status = req.query.status;
  let sql = 'SELECT * FROM orders ORDER BY created_at DESC';
  const params = [];
  if (status) {
    sql = 'SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC';
    params.push(status);
  }
  const rows = db.prepare(sql).all(...params);
  const orders = rows.map(r => ({
    ...r,
    items: r.items_json ? JSON.parse(r.items_json) : [],
  }));
  res.json({ orders });
});

// أدمن: تفاصيل طلب
router.get('/:id', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'الطلب غير موجود' });
  res.json({ ...row, items: row.items_json ? JSON.parse(row.items_json) : [] });
});

// أدمن: تحديث حالة الطلب
router.patch('/:id', authMiddleware, (req, res) => {
  const { status } = req.body || {};
  const allowed = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
  if (!status || !allowed.includes(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة' });
  }
  const r = db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'الطلب غير موجود' });
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  res.json(row);
});

module.exports = router;
