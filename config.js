require('dotenv').config();

module.exports = {
  PORT: process.env.PORT || 3000,
  JWT_SECRET: process.env.JWT_SECRET || 'dev-secret-change-me',
  JWT_EXPIRES: process.env.JWT_EXPIRES || '7d',
  WHATSAPP_NUMBER: process.env.WHATSAPP_NUMBER || '966550226408',
  CURRENCY: process.env.CURRENCY || 'ر.س',
};
