const express = require('express');
const rateLimit = require('express-rate-limit');
const pool = require('./db');

const authRoutes = require('./routes/auth');
const storiesRoutes = require('./routes/stories');
const chaptersRoutes = require('./routes/chapters');
const interactionsRoutes = require('./routes/interactions');
const userRoutes = require('./routes/user');
const notificationsRoutes = require('./routes/notifications');
const reportsRoutes = require('./routes/reports');
const uploadRoutes = require('./routes/upload');
const boardRoutes = require('./routes/board');
const countdownsRoutes = require('./routes/countdowns');

// Yüksek Trafik & Performans İndekslerini Garantiye Al
async function ensureMobileIndexes() {
  try {
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_likes_story_id ON likes(story_id);
      CREATE INDEX IF NOT EXISTS idx_saved_books_story_id ON saved_books(story_id);
      CREATE INDEX IF NOT EXISTS idx_comments_story_id ON comments(story_id);
      CREATE INDEX IF NOT EXISTS idx_chapters_story_id ON chapters(story_id);
      CREATE INDEX IF NOT EXISTS idx_reading_history_story_id ON reading_history(story_id);
      CREATE INDEX IF NOT EXISTS idx_stories_genre ON stories(genre);
      CREATE INDEX IF NOT EXISTS idx_stories_published ON stories(is_published);
    `);
    console.log('📱 Mobil API performans indeksleri hazır!');
  } catch (err) {
    console.warn('Mobil indeks bilgisi:', err.message);
  }
}
ensureMobileIndexes();

const mobileAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Çok fazla başarısız giriş denemesi. Lütfen bir süre sonra tekrar deneyin.',
  },
});

const router = express.Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'online',
    service: 'scribe-mobile-api',
    time: new Date().toISOString(),
  });
});

router.use('/auth', mobileAuthLimiter, authRoutes);
router.use('/stories', storiesRoutes);
router.use('/chapters', chaptersRoutes);
router.use('/', interactionsRoutes);
router.use('/user', userRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/reports', reportsRoutes);
router.use('/upload', uploadRoutes);
router.use('/board', boardRoutes);
router.use('/countdowns', countdownsRoutes);

module.exports = router;
