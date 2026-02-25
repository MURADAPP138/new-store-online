const express = require('express');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const xlsx = require('xlsx');
const db = require('../db');
const config = require('../config');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB

function isAdmin(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  try {
    jwt.verify(authHeader.slice(7), config.JWT_SECRET);
    return true;
  } catch (e) { return false; }
}

function slugify(name) {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u0600-\u06FF-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'p-' + Date.now();
}

function rowToProduct(row) {
  if (!row) return null;
  const quantity = row.quantity || 0;
  const minQty = row.minimum_quantity || 0;
  return {
    id: 'p-' + row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    mainCategory: row.main_category,
    category: row.main_category,
    type: row.type,
    price: parseFloat(row.price) || 0,
    oldPrice: row.old_price ? parseFloat(row.old_price) : null,
    image: row.image,
    url: row.url,
    quantity,
    minimumQuantity: minQty,
    barcode: row.barcode,
    itemNo: row.item_no,
    global: row.global_type || '',
    description: row.description,
    isFeatured: !!row.is_featured,
    isActive: !!row.is_active,
    outOfStock: quantity <= minQty || quantity <= 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// نموذج أعمدة الاستيراد (CSV) — قبل /:id
router.get('/import-template.csv', (req, res) => {
  const headers = 'اسم المنتج,سعر المنتج,البراند,اسم الفئه,نوع المنتج,المخزون,السعر قبل الخصم,لينك صور المنتجات,الباركود,نوع المنتج العالمي';
  const sample = 'فيتامين د٣,45,براند أ,فيتامينات,كبسولات,100,55,https://example.com/img.jpg,,Global';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename=import-template.csv');
  res.send('\uFEFF' + headers + '\n' + sample); // BOM for Excel UTF-8
});

// عام: قائمة المنتجات (للمتجر). مع توكن أدمن يُرجع الكل.
router.get('/', (req, res) => {
  const featuredOnly = req.query.featured === '1';
  const sql = isAdmin(req)
    ? 'SELECT * FROM products ORDER BY is_featured DESC, id DESC'
    : 'SELECT * FROM products WHERE is_active = 1 ORDER BY is_featured DESC, id DESC';
  const rows = db.prepare(sql).all();
  let products = rows.map(rowToProduct);
  if (featuredOnly) {
    const count = parseInt(req.query.count, 10) || 12;
    products = products.filter(p => p.isFeatured).slice(0, count);
    if (products.length === 0) products = rows.map(rowToProduct).slice(0, count);
  }
  res.json({ products });
});

// عام: منتج واحد بالـ id (p-1)
router.get('/:id', (req, res) => {
  const id = req.params.id;
  const numId = id.replace(/^p-/, '');
  const row = db.prepare('SELECT * FROM products WHERE id = ? OR slug = ?').get(numId, id);
  if (!row) return res.status(404).json({ error: 'المنتج غير موجود' });
  res.json(rowToProduct(row));
});

// أدمن: إنشاء منتج
router.post('/', authMiddleware, (req, res) => {
  const b = req.body || {};
  const slug = b.slug || slugify(b.name);
  const name = b.name || 'منتج بدون اسم';
  const price = parseFloat(b.price) || 0;
  db.prepare(
    `INSERT INTO products (slug, name, brand, main_category, type, price, old_price, image, url, quantity, minimum_quantity, barcode, item_no, global_type, description, is_featured, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    slug, name, b.brand || null, b.mainCategory || b.main_category || null, b.type || null,
    price, b.oldPrice != null ? parseFloat(b.oldPrice) : null, b.image || null, b.url || null,
    parseInt(b.quantity, 10) || 0, parseInt(b.minimumQuantity || b.minimum_quantity, 10) || 0,
    b.barcode || null, b.itemNo || b.item_no || null, b.global || b.global_type || null,
    b.description || null, b.isFeatured ? 1 : 0, b.isActive !== false ? 1 : 0
  );
  const row = db.prepare('SELECT * FROM products WHERE id = last_insert_rowid()').get();
  res.status(201).json(rowToProduct(row));
});

// أدمن: تحديث منتج
router.put('/:id', authMiddleware, (req, res) => {
  const id = req.params.id.replace(/^p-/, '');
  const b = req.body || {};
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'المنتج غير موجود' });
  const name = b.name !== undefined ? b.name : row.name;
  const slug = b.slug !== undefined ? b.slug : (row.slug || slugify(name));
  const price = b.price !== undefined ? parseFloat(b.price) : row.price;
  const oldPrice = b.oldPrice !== undefined ? (b.oldPrice == null ? null : parseFloat(b.oldPrice)) : row.old_price;
  db.prepare(
    `UPDATE products SET slug=?, name=?, brand=?, main_category=?, type=?, price=?, old_price=?, image=?, url=?, quantity=?, minimum_quantity=?, barcode=?, item_no=?, global_type=?, description=?, is_featured=?, is_active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
  ).run(
    slug, name, b.brand !== undefined ? b.brand : row.brand, b.mainCategory !== undefined ? b.mainCategory : row.main_category,
    b.type !== undefined ? b.type : row.type, price, oldPrice, b.image !== undefined ? b.image : row.image,
    b.url !== undefined ? b.url : row.url, b.quantity !== undefined ? parseInt(b.quantity, 10) : row.quantity,
    b.minimumQuantity !== undefined ? parseInt(b.minimumQuantity, 10) : row.minimum_quantity,
    b.barcode !== undefined ? b.barcode : row.barcode, b.itemNo !== undefined ? b.itemNo : row.item_no,
    b.global !== undefined ? b.global : row.global_type, b.description !== undefined ? b.description : row.description,
    b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : row.is_featured, b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
    id
  );
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json(rowToProduct(updated));
});

// أدمن: حذف كل المنتجات (مسار ثابت لتجنب التباس مع /:id)
router.delete('/delete-all', authMiddleware, (req, res) => {
  try {
    db.prepare('DELETE FROM stack_items').run();
    db.prepare('DELETE FROM offers').run();
    const r = db.prepare('DELETE FROM products').run();
    res.json({ success: true, deleted: r.changes });
  } catch (err) {
    res.status(500).json({ error: err.message || 'فشل حذف المنتجات' });
  }
});

// أدمن: حذف منتج
router.delete('/:id', authMiddleware, (req, res) => {
  const id = req.params.id.replace(/^p-/, '');
  const r = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (r.changes === 0) return res.status(404).json({ error: 'المنتج غير موجود' });
  res.json({ success: true });
});

// ——— استيراد من Excel/CSV ———
function normalizeHeader(h) {
  const t = (h || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const map = {
    'url': 'url', 'لينك المنتج': 'url',
    'price': 'price', 'سعر المنتج': 'price',
    'old price': 'oldPrice', 'السعر قبل الخصم': 'oldPrice',
    'quantity': 'quantity', 'المخزون': 'quantity',
    'minimum quantity': 'minQty', 'الحد الذي يغلق عنده المنتج': 'minQty',
    'barcode': 'barcode', 'الباركود': 'barcode',
    'item no': 'itemNo', 'الايتم نمبر': 'itemNo',
    'name': 'name', 'اسم المنتج': 'name',
    'brand': 'brand', 'البراند': 'brand',
    'main category': 'mainCategory', 'اسم الفئه': 'mainCategory',
    'type': 'type', 'نوع المنتج': 'type',
    'image': 'image', 'لينك صور المنتجات': 'image',
    'global': 'global', 'globality': 'global', 'نوع المنتج العالمي': 'global',
    'description': 'description', 'الوصف': 'description',
  };
  return map[t] || t;
}

function rowToProductFromSheet(row, headerKeys) {
  const obj = {};
  headerKeys.forEach((k, j) => { obj[k] = (row[j] !== undefined && row[j] !== null ? String(row[j]) : '').trim(); });
  const get = (k) => obj[k] || '';
  const num = (k, d) => { let v = get(k); v = parseFloat((v || '').replace(/,/g, '')); return isNaN(v) ? (d || 0) : v; };
  const name = get('name');
  if (!name) return null;
  const price = num('price', 0);
  const insert = db.prepare(
    `INSERT INTO products (slug, name, brand, main_category, type, price, old_price, image, url, quantity, minimum_quantity, barcode, item_no, global_type, description, is_featured, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`
  );
  const slug = slugify(name);
  const oldPrice = num('oldPrice', 0);
  insert.run(
    slug, name, get('brand') || null, get('mainCategory') || null, get('type') || null,
    price, oldPrice > 0 ? oldPrice : null, get('image') || null, get('url') || null,
    num('quantity', 0), num('minQty', 0), get('barcode') || null, get('itemNo') || null,
    (get('global') || '').trim() || null, get('description') || null
  );
  return true;
}

// أدمن: استيراد منتجات من ملف Excel أو CSV
router.post('/import', authMiddleware, upload.single('file'), (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: 'لم يُرفع أي ملف. اختر ملف Excel (.xlsx, .xls) أو CSV.' });
  }
  const buf = req.file.buffer;
  const name = (req.file.originalname || '').toLowerCase();
  let rows = [];

  if (name.endsWith('.csv')) {
    const text = buf.toString('utf8');
    const lines = text.split(/\r?\n/).filter(Boolean);
    const parseLine = (line) => {
      const out = []; let cell = ''; let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') inQuotes = !inQuotes;
        else if (inQuotes) cell += c;
        else if (c === ',' || c === '\t') { out.push(cell.trim()); cell = ''; }
        else cell += c;
      }
      out.push(cell.trim());
      return out;
    };
    rows = lines.map(parseLine);
  } else if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const wb = xlsx.read(buf, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return res.status(400).json({ error: 'الملف لا يحتوي على أي شيت.' });
    const sheet = wb.Sheets[firstSheet];
    rows = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  } else {
    return res.status(400).json({ error: 'نوع الملف غير مدعوم. استخدم .csv أو .xlsx أو .xls' });
  }

  if (rows.length < 2) {
    return res.status(400).json({ error: 'الملف فارغ أو يحتوي على صف العناوين فقط. أضف صفوف منتجات.' });
  }

  const headerRow = rows[0].map(c => (c !== undefined && c !== null ? String(c) : '').trim());
  const headerKeys = headerRow.map(normalizeHeader);
  let imported = 0;
  let skipped = 0;

  for (let i = 1; i < rows.length; i++) {
    const rawRow = rows[i];
    const row = headerKeys.map((_, j) => (rawRow[j] !== undefined && rawRow[j] !== null ? String(rawRow[j]) : '').trim());
    if (row.every(c => !c)) continue;
    try {
      if (rowToProductFromSheet(row, headerKeys)) imported++;
    } catch (e) {
      skipped++;
    }
  }

  res.json({ success: true, imported, skipped, message: 'تم استيراد ' + imported + ' منتج. تخطي: ' + skipped });
});

module.exports = router;
