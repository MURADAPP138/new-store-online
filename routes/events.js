const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function slugify(name) {
  return (name || '').trim().toLowerCase()
    .replace(/\s+/g, '-').replace(/[^\w\u0600-\u06FF-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'event-' + Date.now();
}

function eventToJson(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: !!row.is_active,
    heroImage: row.hero_image,
    heroTitle: row.hero_title,
    heroSubtitle: row.hero_subtitle,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// عام: قائمة الإيفنتات النشطة
router.get('/', (req, res) => {
  const rows = db.prepare(
    `SELECT * FROM events WHERE is_active = 1 ORDER BY start_date DESC, id DESC`
  ).all();
  res.json({ events: rows.map(eventToJson) });
});

// عام: إيفنت واحد بالـ slug (للعرض في المتجر)
router.get('/by-slug/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM events WHERE slug = ? AND is_active = 1').get(req.params.slug);
  if (!row) return res.status(404).json({ error: 'الإيفنت غير موجود' });
  const event = eventToJson(row);
  const banners = db.prepare('SELECT id, image, link, title, sort_order FROM event_banners WHERE event_id = ? ORDER BY sort_order, id').all(row.id);
  const sectionProducts = db.prepare('SELECT id, section_title, product_ids, sort_order FROM event_section_products WHERE event_id = ? ORDER BY sort_order, id').all(row.id);
  const sectionStacks = db.prepare('SELECT id, section_title, stack_ids, sort_order FROM event_section_stacks WHERE event_id = ? ORDER BY sort_order, id').all(row.id);
  const productIds = [];
  sectionProducts.forEach(sp => {
    try {
      const ids = JSON.parse(sp.product_ids || '[]');
      ids.forEach(id => productIds.push(id));
    } catch (e) {}
  });
  const stackIds = [];
  sectionStacks.forEach(ss => {
    try {
      const ids = JSON.parse(ss.stack_ids || '[]');
      ids.forEach(id => stackIds.push(id));
    } catch (e) {}
  });
  let products = [];
  let stacks = [];
  if (productIds.length) {
    const pidList = [...new Set(productIds.map(id => String(id).replace(/^p-/, '')))].filter(Boolean);
    if (pidList.length) {
      const placeholders = pidList.map(() => '?').join(',');
      const rows = db.prepare(`SELECT * FROM products WHERE id IN (${placeholders}) AND is_active = 1`).all(...pidList);
    const orderMap = {};
      pidList.forEach((id, i) => { orderMap[id] = i; });
      products = rows
        .map(r => ({
          id: 'p-' + r.id,
          name: r.name,
          price: parseFloat(r.price) || 0,
          oldPrice: r.old_price ? parseFloat(r.old_price) : null,
          image: r.image,
          brand: r.brand,
          mainCategory: r.main_category,
          type: r.type,
          quantity: r.quantity || 0,
          minimumQuantity: r.minimum_quantity || 0,
          outOfStock: (r.quantity || 0) <= (r.minimum_quantity || 0),
          global: r.global_type || '',
        }))
        .sort((a, b) => (orderMap[a.id.replace(/^p-/, '')] ?? 999) - (orderMap[b.id.replace(/^p-/, '')] ?? 999));
    }
  }
  if (stackIds.length) {
    const sidList = stackIds.map(id => String(id).replace(/^stack-/, ''));
    const stackRows = db.prepare(`SELECT * FROM stacks WHERE id IN (${sidList.map(() => '?').join(',')}) AND is_active = 1`).all(...sidList);
    const getStackItems = (stackId) => {
      const items = db.prepare(
        `SELECT si.quantity, p.id as product_id, p.name, p.price, p.image, p.brand FROM stack_items si JOIN products p ON p.id = si.product_id WHERE si.stack_id = ? ORDER BY si.id`
      ).all(stackId);
      return items.map(i => ({ productId: 'p-' + i.product_id, name: i.name, price: parseFloat(i.price) || 0, image: i.image, brand: i.brand, quantity: i.quantity || 1 }));
    };
    stacks = stackRows.map(r => ({
      id: 'stack-' + r.id,
      name: r.name,
      slug: r.slug,
      image: r.image,
      price: parseFloat(r.price) || 0,
      startDate: r.start_date,
      endDate: r.end_date,
      items: getStackItems(r.id),
    }));
  }
  const productSections = sectionProducts.map(sp => ({
    id: sp.id,
    title: sp.section_title || 'منتجات',
    productIds: (() => { try { return JSON.parse(sp.product_ids || '[]'); } catch (e) { return []; } })(),
    products: (() => {
      const ids = (() => { try { return JSON.parse(sp.product_ids || '[]'); } catch (e) { return []; } })();
      return ids.map(id => {
        const sid = String(id).replace(/^p-/, '');
        return products.find(p => p.id === id || p.id === 'p-' + id || p.id.replace(/^p-/, '') === sid);
      }).filter(Boolean);
    })(),
  }));
  const stackSections = sectionStacks.map(ss => ({
    id: ss.id,
    title: ss.section_title || 'عروض ستاك',
    stackIds: (() => { try { return JSON.parse(ss.stack_ids || '[]'); } catch (e) { return []; } })(),
    stacks: (() => {
      const ids = (() => { try { return JSON.parse(ss.stack_ids || '[]'); } catch (e) { return []; } })();
      return ids.map(id => {
        const sid = String(id).replace(/^stack-/, '');
        return stacks.find(s => s.id === id || s.id === 'stack-' + id || s.id.replace(/^stack-/, '') === sid);
      }).filter(Boolean);
    })(),
  }));
  res.json({
    event: event,
    banners: banners.map(b => ({ id: b.id, image: b.image, link: b.link || '#', title: b.title })),
    productSections: productSections,
    stackSections: stackSections,
  });
});

// أدمن: كل الإيفنتات
router.get('/admin/all', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM events ORDER BY start_date DESC, id DESC').all();
  res.json({ events: rows.map(eventToJson) });
});

// أدمن: إيفنت واحد للتعديل (مع البانرات والأقسام)
router.get('/admin/:id', authMiddleware, (req, res) => {
  const id = req.params.id;
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'الإيفنت غير موجود' });
  const event = eventToJson(row);
  const banners = db.prepare('SELECT id, image, link, title, sort_order FROM event_banners WHERE event_id = ? ORDER BY sort_order, id').all(id);
  const sectionProducts = db.prepare('SELECT id, section_title, product_ids, sort_order FROM event_section_products WHERE event_id = ? ORDER BY sort_order, id').all(id);
  const sectionStacks = db.prepare('SELECT id, section_title, stack_ids, sort_order FROM event_section_stacks WHERE event_id = ? ORDER BY sort_order, id').all(id);
  res.json({
    event,
    banners,
    sectionProducts: sectionProducts.map(sp => ({ ...sp, product_ids: (() => { try { return JSON.parse(sp.product_ids || '[]'); } catch (e) { return []; } })() })),
    sectionStacks: sectionStacks.map(ss => ({ ...ss, stack_ids: (() => { try { return JSON.parse(ss.stack_ids || '[]'); } catch (e) { return []; } })() })),
  });
});

// أدمن: إنشاء إيفنت
router.post('/', authMiddleware, (req, res) => {
  try {
    const b = req.body || {};
    const name = b.name || 'إيفنت';
    const slug = b.slug || slugify(name);
    const startDate = b.startDate || b.start_date || new Date().toISOString().slice(0, 10);
    const endDate = b.endDate || b.end_date || startDate;
    db.prepare(
      `INSERT INTO events (name, slug, start_date, end_date, is_active, hero_image, hero_title, hero_subtitle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      name, slug, startDate, endDate, b.isActive !== false ? 1 : 0,
      b.heroImage || b.hero_image || null, b.heroTitle || b.hero_title || null, b.heroSubtitle || b.hero_subtitle || null
    );
    const row = db.prepare('SELECT * FROM events WHERE id = last_insert_rowid()').get();
    return res.status(201).json(eventToJson(row));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في حفظ الإيفنت' });
  }
});

// أدمن: تحديث إيفنت
router.put('/:id', authMiddleware, (req, res) => {
  try {
    const id = req.params.id;
    const b = req.body || {};
    const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'الإيفنت غير موجود' });
    const name = b.name !== undefined ? b.name : row.name;
    const slug = b.slug !== undefined ? b.slug : (row.slug || slugify(name));
    db.prepare(
      `UPDATE events SET name=?, slug=?, start_date=?, end_date=?, is_active=?, hero_image=?, hero_title=?, hero_subtitle=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
    ).run(
      name, slug,
      b.startDate !== undefined ? b.startDate : b.start_date !== undefined ? b.start_date : row.start_date,
      b.endDate !== undefined ? b.endDate : b.end_date !== undefined ? b.end_date : row.end_date,
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
      b.heroImage !== undefined ? b.heroImage : b.hero_image !== undefined ? b.hero_image : row.hero_image,
      b.heroTitle !== undefined ? b.heroTitle : b.hero_title !== undefined ? b.hero_title : row.hero_title,
      b.heroSubtitle !== undefined ? b.heroSubtitle : b.hero_subtitle !== undefined ? b.hero_subtitle : row.hero_subtitle,
      id
    );
    const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    return res.json(eventToJson(updated));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطأ في التحديث' });
  }
});

// أدمن: حذف إيفنت
router.delete('/:id', authMiddleware, (req, res) => {
  const id = req.params.id;
  db.prepare('DELETE FROM event_banners WHERE event_id = ?').run(id);
  db.prepare('DELETE FROM event_section_products WHERE event_id = ?').run(id);
  db.prepare('DELETE FROM event_section_stacks WHERE event_id = ?').run(id);
  const r = db.prepare('DELETE FROM events WHERE id = ?').run(id);
  if (r.changes === 0) return res.status(404).json({ error: 'الإيفنت غير موجود' });
  res.json({ success: true });
});

// أدمن: إضافة/تحديث/حذف بانرات الإيفنت
router.get('/admin/:id/banners', authMiddleware, (req, res) => {
  const list = db.prepare('SELECT * FROM event_banners WHERE event_id = ? ORDER BY sort_order, id').all(req.params.id);
  res.json({ banners: list });
});
router.post('/admin/:id/banners', authMiddleware, (req, res) => {
  const eventId = req.params.id;
  const b = req.body || {};
  db.prepare('INSERT INTO event_banners (event_id, image, link, title, sort_order) VALUES (?, ?, ?, ?, ?)')
    .run(eventId, b.image || '', b.link || '#', b.title || '', parseInt(b.sort_order, 10) || 0);
  const row = db.prepare('SELECT * FROM event_banners WHERE id = last_insert_rowid()').get();
  res.status(201).json(row);
});
router.put('/admin/:id/banners/:bid', authMiddleware, (req, res) => {
  const b = req.body || {};
  db.prepare('UPDATE event_banners SET image=?, link=?, title=?, sort_order=? WHERE id=? AND event_id=?')
    .run(b.image || '', b.link || '#', b.title || '', parseInt(b.sort_order, 10) || 0, req.params.bid, req.params.id);
  const row = db.prepare('SELECT * FROM event_banners WHERE id = ?').get(req.params.bid);
  res.json(row || {});
});
router.delete('/admin/:id/banners/:bid', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM event_banners WHERE id = ? AND event_id = ?').run(req.params.bid, req.params.id);
  res.json({ success: true });
});

// أدمن: أقسام المنتجات
router.post('/admin/:id/section-products', authMiddleware, (req, res) => {
  const eventId = req.params.id;
  const b = req.body || {};
  const productIds = Array.isArray(b.product_ids) ? b.product_ids : (b.productIds || []);
  const title = b.section_title || b.title || 'منتجات';
  db.prepare('INSERT INTO event_section_products (event_id, section_title, product_ids, sort_order) VALUES (?, ?, ?, ?)')
    .run(eventId, title, JSON.stringify(productIds), parseInt(b.sort_order, 10) || 0);
  const row = db.prepare('SELECT * FROM event_section_products WHERE id = last_insert_rowid()').get();
  res.status(201).json(row);
});
router.put('/admin/:id/section-products/:sid', authMiddleware, (req, res) => {
  const b = req.body || {};
  const productIds = Array.isArray(b.product_ids) ? b.product_ids : (b.productIds || []);
  const title = b.section_title !== undefined ? b.section_title : (b.title || '');
  db.prepare('UPDATE event_section_products SET section_title=?, product_ids=?, sort_order=? WHERE id=? AND event_id=?')
    .run(title, JSON.stringify(productIds), parseInt(b.sort_order, 10) || 0, req.params.sid, req.params.id);
  res.json({ success: true });
});
router.delete('/admin/:id/section-products/:sid', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM event_section_products WHERE id = ? AND event_id = ?').run(req.params.sid, req.params.id);
  res.json({ success: true });
});

// أدمن: أقسام الستاك
router.post('/admin/:id/section-stacks', authMiddleware, (req, res) => {
  const eventId = req.params.id;
  const b = req.body || {};
  const stackIds = Array.isArray(b.stack_ids) ? b.stack_ids : (b.stackIds || []);
  const title = b.section_title || b.title || 'عروض ستاك';
  db.prepare('INSERT INTO event_section_stacks (event_id, section_title, stack_ids, sort_order) VALUES (?, ?, ?, ?)')
    .run(eventId, title, JSON.stringify(stackIds), parseInt(b.sort_order, 10) || 0);
  const row = db.prepare('SELECT * FROM event_section_stacks WHERE id = last_insert_rowid()').get();
  res.status(201).json(row);
});
router.put('/admin/:id/section-stacks/:sid', authMiddleware, (req, res) => {
  const b = req.body || {};
  const stackIds = Array.isArray(b.stack_ids) ? b.stack_ids : (b.stackIds || []);
  const title = b.section_title !== undefined ? b.section_title : (b.title || '');
  db.prepare('UPDATE event_section_stacks SET section_title=?, stack_ids=?, sort_order=? WHERE id=? AND event_id=?')
    .run(title, JSON.stringify(stackIds), parseInt(b.sort_order, 10) || 0, req.params.sid, req.params.id);
  res.json({ success: true });
});
router.delete('/admin/:id/section-stacks/:sid', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM event_section_stacks WHERE id = ? AND event_id = ?').run(req.params.sid, req.params.id);
  res.json({ success: true });
});

module.exports = router;
