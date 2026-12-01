// db.js
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false, // Neon SSL gerektirir
  },
});

pool.connect((err, client, release) => {
  if (err) {
    return console.error('Neon PostgreSQL bağlantı hatası:', err.stack);
  }
  console.log('⚡ Neon PostgreSQL veritabanına başarıyla bağlanıldı!');
  release();
});

module.exports = pool;