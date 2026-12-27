const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { notifyNewChapter } = require('../services/pushService');

const router = express.Router();

// Bölüm müziği kolonlarını garantiye al
pool
  .query(`
    ALTER TABLE chapters ADD COLUMN IF NOT EXISTS music_url TEXT;
    ALTER TABLE chapters ADD COLUMN IF NOT EXISTS music_title TEXT;
  `)
  .catch(() => {});

function sanitizeMusicUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be' ||
      host === 'open.spotify.com';
    return allowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeMusicTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return null;
  const trimmed = rawTitle.trim().slice(0, 120);
  return trimmed || null;
}

// 1. KİTABIN BÖLÜMLERİNİ GETİR
router.get('/story/:storyId', async (req, res) => {
  try {
    const { storyId } = req.params;
    const result = await pool.query(
      `SELECT id, story_id, chapter_number, title, content, music_url, music_title, created_at, updated_at
       FROM chapters
       WHERE story_id = $1
       ORDER BY chapter_number ASC`,
      [storyId]
    );

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      storyId: row.story_id.toString(),
      chapterNumber: row.chapter_number,
      title: row.title,
      content: row.content,
      musicUrl: row.music_url || null,
      musicTitle: row.music_title || null,
      createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('tr-TR') : 'Bugün',
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Bölümleri getirme hatası:', err);
    res.status(500).json({ error: 'Bölümler getirilemedi.' });
  }
});

// 2. TEK BİR BÖLÜMÜ GETİR (Reader Ekranı İçin)
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM chapters WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Bölüm bulunamadı.' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Bölüm getirme hatası:', err);
    res.status(500).json({ error: 'Bölüm getirilemedi.' });
  }
});

// 3. YENİ BÖLÜM EKLE (Yazar Ekler & Bildirim Tetiklenir)
router.post('/story/:storyId', requireAuth, async (req, res) => {
  try {
    const { storyId } = req.params;
    const { chapterNumber, title, content, musicUrl, music_url, musicTitle, music_title } = req.body;
    const cleanMusicUrl = sanitizeMusicUrl(musicUrl ?? music_url);
    const cleanMusicTitle = sanitizeMusicTitle(musicTitle ?? music_title);

    if (!title || !content) {
      return res.status(400).json({ error: 'Bölüm başlığı ve içeriği zorunludur.' });
    }

    // Kitabın sahibi mi kontrol et
    const storyRes = await pool.query('SELECT id, title, author_id FROM stories WHERE id = $1', [storyId]);
    if (storyRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }

    const story = storyRes.rows[0];
    if (story.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Yalnızca kendi kitabınıza bölüm ekleyebilirsiniz.' });
    }

    // Sonraki bölüm numarasını belirle
    let finalNum = chapterNumber;
    if (!finalNum) {
      const maxRes = await pool.query('SELECT MAX(chapter_number) as max_num FROM chapters WHERE story_id = $1', [storyId]);
      finalNum = (maxRes.rows[0].max_num || 0) + 1;
    }

    // Bölümü kaydet (Web uyumlu book_id ve order_number ile)
    const chRes = await pool.query(
      `INSERT INTO chapters (story_id, book_id, chapter_number, order_number, title, content, music_url, music_title)
       VALUES ($1, $1, $2, $2, $3, $4, $5, $6)
       RETURNING *;`,
      [storyId, finalNum, title.trim(), content.trim(), cleanMusicUrl, cleanMusicTitle]
    );
    const newChapter = chRes.rows[0];

    // Hikayenin güncellenme tarihini yenile
    await pool.query('UPDATE stories SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [storyId]);

    // 🔔 OTOMATİK BİLDİRİM & UZAKTAN PUSH: Kitabı kaydeden veya okuyan takipçilere uygulama içi + push bildirim gönder
    notifyNewChapter({
      storyId: Number(storyId),
      storyTitle: story.title,
      chapterNumber: Number(finalNum),
      chapterTitle: title.trim(),
      authorId: req.user.id,
    }).catch((err) => console.error('[PUSH ERROR] Yeni bölüm bildirimi başarısız:', err));

    res.status(201).json({
      message: 'Bölüm başarıyla eklendi ve bildirimler oluşturuldu!',
      chapter: {
        id: newChapter.id.toString(),
        storyId: newChapter.story_id.toString(),
        chapterNumber: newChapter.chapter_number,
        title: newChapter.title,
        content: newChapter.content,
        musicUrl: newChapter.music_url || null,
        musicTitle: newChapter.music_title || null,
        createdAt: new Date().toLocaleDateString('tr-TR'),
      },
    });
  } catch (err) {
    console.error('Bölüm ekleme hatası:', err);
    res.status(500).json({ error: 'Bölüm eklenemedi.' });
  }
});

// 4. BÖLÜM DÜZENLE
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, chapterNumber, musicUrl, music_url, musicTitle, music_title } = req.body;
    const hasMusicUrl = musicUrl !== undefined || music_url !== undefined;
    const hasMusicTitle = musicTitle !== undefined || music_title !== undefined;
    const cleanMusicUrl = hasMusicUrl ? sanitizeMusicUrl(musicUrl ?? music_url) : undefined;
    const cleanMusicTitle = hasMusicTitle ? sanitizeMusicTitle(musicTitle ?? music_title) : undefined;

    // Yetki kontrolü (Bölümün ait olduğu hikayenin yazarı mı?)
    const checkRes = await pool.query(
      `SELECT c.id, s.author_id 
       FROM chapters c
       JOIN stories s ON c.story_id = s.id
       WHERE c.id = $1`,
      [id]
    );

    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Bölüm bulunamadı.' });
    }
    if (checkRes.rows[0].author_id !== req.user.id) {
      return res.status(403).json({ error: 'Bu bölümü düzenleme yetkiniz yok.' });
    }

    const updated = await pool.query(
      `UPDATE chapters
       SET title = COALESCE($1, title),
           content = COALESCE($2, content),
           chapter_number = COALESCE($3, chapter_number),
           music_url = CASE WHEN $5 THEN $6 ELSE music_url END,
           music_title = CASE WHEN $7 THEN $8 ELSE music_title END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING *;`,
      [
        title?.trim(),
        content?.trim(),
        chapterNumber,
        id,
        hasMusicUrl,
        cleanMusicUrl ?? null,
        hasMusicTitle,
        cleanMusicTitle ?? null,
      ]
    );

    res.json({ message: 'Bölüm güncellendi!', chapter: updated.rows[0] });
  } catch (err) {
    console.error('Bölüm düzenleme hatası:', err);
    res.status(500).json({ error: 'Bölüm düzenlenemedi.' });
  }
});

// 5. BÖLÜM SİL
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const checkRes = await pool.query(
      `SELECT c.id, s.author_id 
       FROM chapters c
       JOIN stories s ON c.story_id = s.id
       WHERE c.id = $1`,
      [id]
    );

    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Bölüm bulunamadı.' });
    }
    if (checkRes.rows[0].author_id !== req.user.id) {
      return res.status(403).json({ error: 'Bu bölümü silme yetkiniz yok.' });
    }

    await pool.query('DELETE FROM chapters WHERE id = $1', [id]);
    res.json({ message: 'Bölüm başarıyla silindi!' });
  } catch (err) {
    console.error('Bölüm silme hatası:', err);
    res.status(500).json({ error: 'Bölüm silinemedi.' });
  }
});

module.exports = router;
