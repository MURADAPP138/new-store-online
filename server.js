const express = require('express');
const path = require('path');
const cors = require('cors');
const config = require('./config');

const authRoutes = require('./routes/auth');
const settingsRoutes = require('./routes/settings');
const productsRoutes = require('./routes/products');
const bannersRoutes = require('./routes/banners');
const ordersRoutes = require('./routes/orders');
const categoriesRoutes = require('./routes/categories');
const stacksRoutes = require('./routes/stacks');
const eventsRoutes = require('./routes/events');
const offersRoutes = require('./routes/offers');
const uploadRoutes = require('./routes/upload');
const db = require('./db');

// التأكد من وجود جداول الستاك والإيفنتات والعروض (للمشاريع التي لم تُشغّل فيها init-db بعد التحديث)
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT UNIQUE,
      image TEXT,
      price REAL NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS stack_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stack_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER DEFAULT 1,
      FOREIGN KEY (stack_id) REFERENCES stacks(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      hero_image TEXT,
      hero_title TEXT,
      hero_subtitle TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS event_banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      image TEXT,
      link TEXT DEFAULT '#',
      title TEXT,
      sort_order INTEGER DEFAULT 0,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS event_section_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      section_title TEXT,
      product_ids TEXT,
      sort_order INTEGER DEFAULT 0,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS event_section_stacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      section_title TEXT,
      stack_ids TEXT,
      sort_order INTEGER DEFAULT 0,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      offer_type TEXT NOT NULL,
      product_id INTEGER,
      gift_product_id INTEGER,
      min_order_value REAL,
      get_count INTEGER,
      label_ar TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id),
      FOREIGN KEY (gift_product_id) REFERENCES products(id)
    );
  `);
  try { db.exec('ALTER TABLE banners ADD COLUMN is_main INTEGER DEFAULT 0'); } catch (e) { /* العمود موجود */ }
} catch (e) { /* جداول موجودة أو خطأ في الصياغة */ }

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ملفات ثابتة للواجهة الأمامية (المتجر) — إن لم يكن المجلد موجوداً يُخدم المتجر من الجذر فقط
var publicDir = path.join(__dirname, 'public');
try { require('fs').mkdirSync(publicDir, { recursive: true }); } catch (e) {}
app.use(express.static(publicDir));

// توافق مع المتجر القديم: endpoint واحد يرجع products مثل Apps Script
app.get('/api/store', (req, res) => {
  const rows = db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY is_featured DESC, id DESC').all();
  const getSetting = (k) => {
    const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k);
    return r ? r.value : null;
  };
  const products = rows.map(r => {
    const qty = r.quantity || 0, minQty = r.minimum_quantity || 0;
    return {
      id: 'p-' + r.id,
      name: r.name,
      price: parseFloat(r.price) || 0,
      oldPrice: r.old_price ? parseFloat(r.old_price) : null,
      image: r.image,
      url: r.url,
      brand: r.brand,
      mainCategory: r.main_category,
      type: r.type,
      quantity: qty,
      minimumQuantity: minQty,
      barcode: r.barcode,
      itemNo: r.item_no,
      global: r.global_type || '',
      outOfStock: qty <= minQty || qty <= 0,
      isFeatured: !!r.is_featured,
    };
  });
  const banners = db.prepare("SELECT image, link, title FROM banners WHERE is_active = 1 ORDER BY COALESCE(is_main, 0) DESC, sort_order ASC, id ASC").all();
  const today = new Date().toISOString().slice(0, 10);
  const offerRows = db.prepare('SELECT * FROM offers WHERE is_active = 1 AND start_date <= ? AND end_date >= ?').all(today, today);
  const offersByProduct = {};
  const orderValueOffers = [];
  offerRows.forEach(o => {
    let giftProductName = null;
    let giftProduct = null;
    if (o.gift_product_id) {
      const gp = db.prepare('SELECT id, name, image, price FROM products WHERE id = ?').get(o.gift_product_id);
      if (gp) {
        giftProductName = gp.name;
        giftProduct = {
          id: 'p-' + gp.id,
          name: gp.name,
          image: gp.image,
          price: 0,
        };
      }
    }
    const offer = {
      id: o.id,
      offerType: o.offer_type,
      productId: o.product_id ? 'p-' + o.product_id : null,
      giftProductId: o.gift_product_id ? 'p-' + o.gift_product_id : null,
      giftProductName: giftProductName,
      giftProduct: giftProduct,
      minOrderValue: o.min_order_value != null ? parseFloat(o.min_order_value) : null,
      getCount: o.get_count != null ? parseInt(o.get_count, 10) : null,
      labelAr: o.label_ar,
    };
    if (o.product_id) {
      const k = 'p-' + o.product_id;
      if (!offersByProduct[k]) offersByProduct[k] = [];
      offersByProduct[k].push(offer);
    } else if (o.offer_type === 'gift_on_value') orderValueOffers.push(offer);
  });
  const productIdNum = (pid) => (pid || '').toString().replace(/^p-/, '');
  const stackItems = db.prepare('SELECT stack_id, product_id FROM stack_items').all();
  const stacksByProductId = {};
  stackItems.forEach(si => {
    const key = 'p-' + si.product_id;
    if (!stacksByProductId[key]) stacksByProductId[key] = [];
    stacksByProductId[key].push(si.stack_id);
  });
  const activeStacks = db.prepare(
    'SELECT id, name, slug, image FROM stacks WHERE is_active = 1 AND start_date <= ? AND end_date >= ?'
  ).all(today, today);
  const stackMap = {};
  activeStacks.forEach(s => { stackMap[s.id] = { id: s.id, name: s.name, slug: s.slug, image: s.image }; });
  const productsWithOffers = products.map(p => {
    const productOffers = offersByProduct[p.id] || [];
    const valueOffersForProduct = orderValueOffers.filter(o =>
      o.minOrderValue != null && (p.price >= o.minOrderValue) && o.giftProduct
    );
    const stackIds = stacksByProductId[p.id] || [];
    const stacks = stackIds
      .filter(sid => stackMap[sid])
      .map(sid => stackMap[sid]);
    return {
      ...p,
      offers: [...productOffers, ...valueOffersForProduct],
      stacks: stacks,
    };
  });
  const mapRowToProduct = (r) => {
    const qty = r.quantity || 0, minQty = r.minimum_quantity || 0;
    const p = {
      id: 'p-' + r.id,
      name: r.name,
      price: parseFloat(r.price) || 0,
      oldPrice: r.old_price ? parseFloat(r.old_price) : null,
      image: r.image,
      url: r.url,
      brand: r.brand,
      mainCategory: r.main_category,
      type: r.type,
      quantity: qty,
      minimumQuantity: minQty,
      barcode: r.barcode,
      itemNo: r.item_no,
      global: r.global_type || '',
      outOfStock: qty <= minQty || qty <= 0,
    };
    const productOffers = offersByProduct[p.id] || [];
    const valueOffersForProduct = orderValueOffers.filter(o =>
      o.minOrderValue != null && (p.price >= o.minOrderValue) && o.giftProduct
    );
    const stackIds = stacksByProductId[p.id] || [];
    const stacks = stackIds.filter(sid => stackMap[sid]).map(sid => stackMap[sid]);
    return { ...p, offers: [...productOffers, ...valueOffersForProduct], stacks };
  };
  let homeSection = null;
  let homeBlocks = null;
  const homeBlocksRaw = getSetting('home_blocks');
  if (homeBlocksRaw) {
    try {
      const raw = JSON.parse(homeBlocksRaw);
      if (Array.isArray(raw) && raw.length) {
        homeBlocks = raw.map(block => {
          if (block.type === 'products' && block.product_ids && Array.isArray(block.product_ids)) {
            const homeProducts = [];
            block.product_ids.forEach(pid => {
              const numId = productIdNum(pid);
              if (!numId) return;
              const r = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(numId);
              if (!r) return;
              homeProducts.push(mapRowToProduct(r));
            });
            return { type: 'products', title: block.title || 'منتجات', products: homeProducts };
          }
          if (block.type === 'banner') {
            const b = { type: 'banner', layout: block.layout || 'full' };
            if (block.layout === 'side-slider') {
              b.side = block.side && block.side.image ? { image: block.side.image, link: block.side.link || '#', title: block.side.title || '' } : null;
              b.slider = Array.isArray(block.slider) ? block.slider.filter(x => x && x.image).map(x => ({ image: x.image, link: x.link || '#', title: x.title || '' })) : [];
            } else {
              b.items = Array.isArray(block.items) ? block.items.filter(x => x && x.image).map(x => ({ image: x.image, link: x.link || '#', title: x.title || '' })) : [];
            }
            return b;
          }
          return null;
        }).filter(Boolean);
        if (homeBlocks.length) {
          const firstProducts = homeBlocks.find(b => b.type === 'products');
          if (firstProducts) homeSection = { title: firstProducts.title, products: firstProducts.products };
        }
      }
    } catch (e) {}
  }
  if (!homeBlocks) {
    const homeTitle = getSetting('home_section_title');
    const homeIdsRaw = getSetting('home_section_product_ids');
    if (homeIdsRaw && (homeTitle || homeIdsRaw !== '[]')) {
      let homeIds = [];
      try { homeIds = JSON.parse(homeIdsRaw); if (!Array.isArray(homeIds)) homeIds = []; } catch (e) {}
      const homeProducts = [];
      homeIds.forEach(pid => {
        const numId = productIdNum(pid);
        if (!numId) return;
        const r = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(numId);
        if (!r) return;
        homeProducts.push(mapRowToProduct(r));
      });
      homeSection = { title: homeTitle || 'منتجات مميزة', products: homeProducts };
      homeBlocks = [{ type: 'products', title: homeSection.title, products: homeSection.products }];
    }
  }
  let categoryDisplay = {};
  try {
    const raw = getSetting('category_display');
    if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) arr.forEach(o => { if (o && (o.id !== undefined || o.id === '')) categoryDisplay[o.id === undefined ? '' : String(o.id)] = { labelAr: o.labelAr || o.label_ar || '', image: o.image || '' }; }); }
  } catch (e) {}
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    products: productsWithOffers,
    orderValueOffers,
    homeSection,
    homeBlocks,
    banners: banners.map(b => ({ image: b.image, link: b.link || '#products', title: b.title })),
    categoryDisplay,
    settings: {
      currency: getSetting('currency') || 'ر.س',
      whatsapp_number: getSetting('whatsapp_number') || '966550226408',
      featured_count: parseInt(getSetting('featured_count'), 10) || 12,
    },
  });
});

// API
app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/banners', bannersRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/stacks', stacksRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/offers', offersRoutes);
app.use('/api/upload', uploadRoutes);

// لوحة التحكم (أدمن)
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});
app.get('/admin/*', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// الصفحة الرئيسية للمتجر
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// صفحة المنتجات (كل المنتجات المميزة)
app.get('/products', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// صفحة عروض الستاك
app.get('/stacks', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// صفحات الإيفنتات (قائمة + عرض إيفنت)
app.get('/events', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get('/event/:slug', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// أي مسار غير معروف يوجه للمتجر
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(config.PORT, () => {
  console.log('السيرفر يعمل على http://localhost:' + config.PORT);
  console.log('المتجر: http://localhost:' + config.PORT);
  console.log('لوحة التحكم: http://localhost:' + config.PORT + '/admin');
});
