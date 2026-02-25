const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (e) {}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const ext = (file.originalname && file.originalname.split('.').pop()) || 'jpg';
    const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, '');
    const name = 'stack-' + Date.now() + '-' + Math.round(Math.random() * 1e6) + '.' + (safeExt || 'jpg');
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    const allowed = /^image\/(jpeg|jpg|png|gif|webp)$/i;
    if (allowed.test(file.mimetype)) return cb(null, true);
    cb(new Error('يُقبل فقط الصور: jpeg, png, gif, webp'));
  }
});

// رفع صورة (أدمن فقط) — يرجع رابط الصورة
router.post('/image', authMiddleware, upload.single('image'), (req, res) => {
  if (!req.file || !req.file.filename) {
    return res.status(400).json({ error: 'لم تُرفع أي صورة' });
  }
  const url = '/uploads/' + req.file.filename;
  res.json({ url });
});

router.use(function (err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'حجم الصورة كبير (الحد 5 ميجا)' });
  }
  res.status(400).json({ error: err.message || 'خطأ في الرفع' });
});

module.exports = router;
