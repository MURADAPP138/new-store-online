# باكند تحكم كامل لمتجر المكملات

باكند Node.js + Express مع قاعدة SQLite ولوحة تحكم أدمن كاملة.

## التشغيل

```bash
cd store-backend
npm install
npm run init-db
npm start
```

- **المتجر:** http://localhost:3000  
- **لوحة التحكم:** http://localhost:3000/admin  
- **تسجيل الدخول الافتراضي:** `admin` / `admin123` (غيّر كلمة المرور من لوحة التحكم بعد أول دخول)

## ما يوفره الباكند

| الميزة | الوصف |
|--------|--------|
| **المنتجات** | إضافة / تعديل / حذف، سعر، مخزون، صورة، فئة، نوع (Global/Local)، عرض في الصفحة الرئيسية |
| **البانرات** | إدارة بانرات الصفحة الرئيسية (صورة، رابط، عنوان) |
| **الطلبات** | حفظ الطلبات، تغيير الحالة (قيد الانتظار، مؤكد، تم الشحن، تم التوصيل، ملغي)، رابط واتساب للعميل |
| **الفئات** | إدارة فئات المنتجات (عربي/إنجليزي) |
| **الإعدادات** | اسم المتجر، رقم واتساب، العملة، عدد المنتجات المميزة |

## API (للمتجر والأدمن)

- `GET /api/store` — منتجات + بانرات + إعدادات (للمتجر، بدون توكن)
- `GET /api/products` — قائمة المنتجات (مع توكن أدمن تُرجع كل المنتجات بما فيها غير النشطة)
- `POST /api/orders` — إنشاء طلب من المتجر
- `POST /api/auth/login` — تسجيل دخول أدمن
- باقي المسارات (منتجات، بانرات، طلبات، إعدادات، فئات) تتطلب توكن أدمن للكتابة

## استبدال واجهة المتجر بواجهتك الكاملة

إذا كان عندك ملف HTML كامل للمتجر (مثل المتجر الحالي مع الهيرو والبانرات والبحث والفئات):

1. ضع ملفك في `public/index.html`.
2. في الـ CONFIG غيّر:
   - `APPS_SCRIPT_URL` إلى `'/api/store'` (أو الرابط الكامل للسيرفر مثل `https://your-domain.com/api/store`).
3. في دالة `loadProducts` بعد استلام `data` أضف:
   ```js
   if (data.banners) CONFIG.BANNERS = data.banners;
   if (data.settings) {
     CONFIG.CURRENCY = data.settings.currency || CONFIG.CURRENCY;
     CONFIG.FEATURED_COUNT = parseInt(data.settings.featured_count, 10) || CONFIG.FEATURED_COUNT;
     CONFIG.WHATSAPP_NUMBER = data.settings.whatsapp_number || CONFIG.WHATSAPP_NUMBER;
   }
   ```
4. في زر إتمام الطلب استخدم: `'https://wa.me/' + (CONFIG.WHATSAPP_NUMBER || '966550226408').replace(/\D/g, '') + '?text=' + msg`

## الإعدادات (اختياري)

انسخ `.env.example` إلى `.env` وعدّل:

- `PORT` — منفذ السيرفر (افتراضي 3000)
- `JWT_SECRET` — سري لتوقيع جلسات الأدمن (غيّره في الإنتاج)
- `WHATSAPP_NUMBER` — رقم واتساب للطلبات (بدون +)
- `CURRENCY` — عملة المتجر

## قاعدة البيانات

- الملف: `db/store.db` (SQLite)
- إعادة التهيئة: `npm run init-db` (يُنشئ الجداول ويضيف مستخدم أدمن افتراضي)
