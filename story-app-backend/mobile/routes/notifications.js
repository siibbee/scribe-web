const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// 1. KULLANICININ BİLDİRİMLERİNİ GETİR
router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT 
         n.id,
         n.type,
         n.title,
         n.message,
         n.story_id AS "storyId",
         n.chapter_number AS "chapterNumber",
         n.is_read AS "isRead",
         n.created_at,
         s.title AS "storyTitle",
         s.cover_image AS "coverImage"
       FROM notifications n
       LEFT JOIN stories s ON n.story_id = s.id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [userId]
    );

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      type: row.type || 'SYSTEM',
      title: row.title,
      message: row.message,
      storyId: row.storyId ? row.storyId.toString() : undefined,
      storyTitle: row.storyTitle || undefined,
      chapterNumber: row.chapterNumber || undefined,
      coverImage: row.coverImage || undefined,
      isRead: Boolean(row.isRead),
      timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
      createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('tr-TR') : 'Az önce',
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Bildirimler getirme hatası:', err);
    res.status(500).json({ error: 'Bildirimler getirilemedi.' });
  }
});

// 2. BİLDİRİMİ OKUNDU İŞARETLE
router.put('/:id/read', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    await pool.query(
      'UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2',
      [id, userId]
    );

    res.json({ message: 'Bildirim okundu.' });
  } catch (err) {
    console.error('Bildirim okundu hatası:', err);
    res.status(500).json({ error: 'İşlem tamamlanamadı.' });
  }
});

// 3. TÜM BİLDİRİMLERİ OKUNDU YAP
router.put('/read-all', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    await pool.query(
      'UPDATE notifications SET is_read = true WHERE user_id = $1',
      [userId]
    );

    res.json({ message: 'Tüm bildirimler okundu işaretlendi.' });
  } catch (err) {
    console.error('Tümünü oku hatası:', err);
    res.status(500).json({ error: 'İşlem tamamlanamadı.' });
  }
});

// 4. BİLDİRİMİ SİL
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    await pool.query(
      'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
      [id, userId]
    );

    res.json({ message: 'Bildirim silindi.' });
  } catch (err) {
    console.error('Bildirim silme hatası:', err);
    res.status(500).json({ error: 'Bildirim silinemedi.' });
  }
});

// 5. TÜM BİLDİRİMLERİ TEMİZLE
router.delete('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    await pool.query('DELETE FROM notifications WHERE user_id = $1', [userId]);

    res.json({ message: 'Tüm bildirimler temizlendi.' });
  } catch (err) {
    console.error('Bildirimleri temizleme hatası:', err);
    res.status(500).json({ error: 'Temizleme başarısız.' });
  }
});

// 6. PUSH BİLDİRİM TOKENI KAYDET (EXPO PUSH TOKEN / APNS)
router.post('/register-token', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { token, deviceType } = req.body;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Geçerli bir token zorunludur.' });
    }

    await pool.query(
      `INSERT INTO user_push_tokens (user_id, token, device_type, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (token) 
       DO UPDATE SET user_id = EXCLUDED.user_id, updated_at = CURRENT_TIMESTAMP`,
      [userId, token.trim(), deviceType || 'mobile']
    );

    console.log(`[PUSH TOKEN KAYDEDİLDİ] Kullanıcı #${userId} için token kaydedildi.`);
    res.json({ success: true, message: 'Push token başarıyla kaydedildi.' });
  } catch (err) {
    console.error('Push token kaydetme hatası:', err);
    res.status(500).json({ error: 'Token kaydedilemedi.' });
  }
});

module.exports = router;
