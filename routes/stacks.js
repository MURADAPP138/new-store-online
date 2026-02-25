const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function slugify(name) {
  return (name || '').trim().toLowerCase()
    .replace(/\s+/g, '-').replace(/[^\w\u0600-\u06FF-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'stack-' + Date.now();
}

function stackToJson(row, items = []) {
  if (!row) return null;
  return {
    id: 'stack-' + row.id,
    name: row.name,
    slug: row.slug,
    image: row.image,
    price: parseFloat(row.price) || 0,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: !!row.is_active,
    items,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getStackItems(stackId) {
  const rows = db.prepare(
    `SELECT si.quantity, p.id as product_id, p.name, p.price, p.image, p.brand
     FROM stack_items si
     JOIN products p ON p.id = si.product_id
     WHERE si.stack_id = ?
     ORDER BY si.id`
  ).all(stackId);
  return rows.map(r => ({
    productId: 'p-' + r.product_id,
    name: r.name,
    price: parseFloat(r.price) || 0,
    image: r.image,
    brand: r.brand,
    quantity: r.quantity || 1,
  }));
}

// اليوم بصيغة YYYY-MM-DD
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function getStacksBanner() {
  const get = (k) => {
    const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k);
    return r ? r.value : null;
  };
  const image = get('stacks_banner_image');
  if (!image) return null;
  return { image, link: get('stacks_banner_link') || '#', title: get('stacks_banner_title') || '' };
}

// عام: قائمة الستاكات النشطة (كل النشطة؛ يمكن فلترة حسب التاريخ في الواجهة)
router.get('/', (req, res) => {
  const today = req.query.today || todayStr();
  const onlyCurrent = req.query.only_current === '1' || req.query.only_current === 'true';
  let rows;
  if (onlyCurrent) {
    rows = db.prepare(
      `SELECT * FROM stacks WHERE is_active = 1 AND start_date <= ? AND end_date >= ? ORDER BY start_date DESC, id DESC`
    ).all(today, today);
  } else {
    rows = db.prepare(
      `SELECT * FROM stacks WHERE is_active = 1 ORDER BY start_date DESC, id DESC`
    ).all();
  }
  const list = rows.map(r => stackToJson(r, getStackItems(r.id)));
  const banner = getStacksBanner();
  res.json({ stacks: list, banner: banner });
});

// أدمن: كل الستاكات (قبل /:id)
router.get('/admin/all', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM stacks ORDER BY start_date DESC, id DESC').all();
  const list = rows.map(r => stackToJson(r, getStackItems(r.id)));
  res.json({ stacks: list });
});

// أدمن: ستاك واحد للتعديل
router.get('/admin/:id', authMiddleware, (req, res) => {
  const id = req.params.id.replace(/^stack-/, '');
  const row = db.prepare('SELECT * FROM stacks WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'الستاك غير موجود' });
  res.json(stackToJson(row, getStackItems(row.id)));
});

// عام: ستاك واحد بالمعرف
router.get('/:id', (req, res) => {
  const id = req.params.id.replace(/^stack-/, '');
  const row = db.prepare('SELECT * FROM stacks WHERE id = ? OR slug = ?').get(id, id);
  if (!row) return res.status(404).json({ error: 'الستاك غير موجود' });
  const items = getStackItems(row.id);
  res.json(stackToJson(row, items));
});

// أدمن: إنشاء ستاك
router.post('/', authMiddleware, (req, res) => {
  try {
    const b = req.body || {};
    const name = b.name || 'عرض ستاك';
    const slug = b.slug || slugify(name);
    const price = parseFloat(b.price) || 0;
    const startDate = b.startDate || b.start_date || todayStr();
    const endDate = b.endDate || b.end_date || startDate;
    db.prepare(
      `INSERT INTO stacks (name, slug, image, price, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(name, slug, b.image || null, price, startDate, endDate, b.isActive !== false ? 1 : 0);
    const row = db.prepare('SELECT * FROM stacks WHERE id = last_insert_rowid()').get();
    const stackId = row.id;
    const items = b.items || [];
    const insertItem = db.prepare('INSERT INTO stack_items (stack_id, product_id, quantity) VALUES (?, ?, ?)');
    items.forEach(it => {
      const pid = (it.productId || it.product_id || '').toString().replace(/^p-/, '');
      if (pid) insertItem.run(stackId, pid, parseInt(it.quantity, 10) || 1);
    });
    return res.status(201).json(stackToJson(row, getStackItems(stackId)));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في حفظ الستاك' });
  }
});

// أدمن: تحديث ستاك
router.put('/:id', authMiddleware, (req, res) => {
  try {
    const id = req.params.id.replace(/^stack-/, '');
    const b = req.body || {};
    const row = db.prepare('SELECT * FROM stacks WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'الستاك غير موجود' });
    const name = b.name !== undefined ? b.name : row.name;
    const slug = b.slug !== undefined ? b.slug : (row.slug || slugify(name));
    db.prepare(
      `UPDATE stacks SET name=?, slug=?, image=?, price=?, start_date=?, end_date=?, is_active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
    ).run(
      name, slug,
      b.image !== undefined ? b.image : row.image,
      b.price !== undefined ? parseFloat(b.price) : row.price,
      b.startDate !== undefined ? b.startDate : b.start_date !== undefined ? b.start_date : row.start_date,
      b.endDate !== undefined ? b.endDate : b.end_date !== undefined ? b.end_date : row.end_date,
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
      id
    );
    if (Array.isArray(b.items)) {
      db.prepare('DELETE FROM stack_items WHERE stack_id = ?').run(id);
      const insertItem = db.prepare('INSERT INTO stack_items (stack_id, product_id, quantity) VALUES (?, ?, ?)');
      b.items.forEach(it => {
        const pid = (it.productId || it.product_id || '').toString().replace(/^p-/, '');
        if (pid) insertItem.run(id, pid, parseInt(it.quantity, 10) || 1);
      });
    }
    const updated = db.prepare('SELECT * FROM stacks WHERE id = ?').get(id);
    return res.json(stackToJson(updated, getStackItems(id)));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في تحديث الستاك' });
  }
});

// أدمن: حذف ستاك
router.delete('/:id', authMiddleware, (req, res) => {
  const id = req.params.id.replace(/^stack-/, '');
  db.prepare('DELETE FROM stack_items WHERE stack_id = ?').run(id);
  const r = db.prepare('DELETE FROM stacks WHERE id = ?').run(id);
  if (r.changes === 0) return res.status(404).json({ error: 'الستاك غير موجود' });
  res.json({ success: true });
});

module.exports = router;
