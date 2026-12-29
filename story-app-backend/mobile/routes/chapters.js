const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { notifyNewChapter } = require('../services/pushService');
const countdownsRouter = require('./countdowns');

const router = express.Router();

// Bölüm müziği kolonlarını ve bölüm beğeni tablosunu garantiye al
pool
  .query(`
    ALTER TABLE chapters ADD COLUMN IF NOT EXISTS music_url TEXT;
    ALTER TABLE chapters ADD COLUMN IF NOT EXISTS music_title TEXT;
    CREATE TABLE IF NOT EXISTS chapter_likes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      story_id INTEGER REFERENCES stories(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, chapter_id)
    );
    CREATE INDEX IF NOT EXISTS idx_chapter_likes_chapter ON chapter_likes(chapter_id);
    CREATE INDEX IF NOT EXISTS idx_chapter_likes_story ON chapter_likes(story_id);
  `)
  .catch((err) => console.warn('chapter_likes migration note:', err.message));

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

// 1B. BİR KİTABIN TÜM BÖLÜMLERİNİN BEĞENİ / OY SAYILARINI GETİR
router.get('/story/:storyId/likes', optionalAuth, async (req, res) => {
  try {
    const storyId = req.params.storyId;
    if (!/^\d+$/.test(String(storyId))) {
      return res.json({ counts: {}, likedIds: [], totalChapterLikes: 0 });
    }
    const userId = req.user && Number.isInteger(Number(req.user.id)) ? Number(req.user.id) : null;

    const countsRes = await pool.query(
      `SELECT cl.chapter_id, COUNT(*)::int AS cnt
       FROM chapter_likes cl
       JOIN chapters c ON c.id = cl.chapter_id
       WHERE c.story_id = $1
       GROUP BY cl.chapter_id`,
      [storyId]
    );

    const counts = {};
    let totalChapterLikes = 0;
    for (const row of countsRes.rows) {
      counts[row.chapter_id.toString()] = row.cnt;
      totalChapterLikes += row.cnt;
    }

    let likedIds = [];
    if (userId) {
      const likedRes = await pool.query(
        `SELECT cl.chapter_id
         FROM chapter_likes cl
         JOIN chapters c ON c.id = cl.chapter_id
         WHERE c.story_id = $1 AND cl.user_id = $2`,
        [storyId, userId]
      );
      likedIds = likedRes.rows.map((r) => r.chapter_id);
    }

    res.json({ counts, likedIds, totalChapterLikes });
  } catch (err) {
    console.error('Kitap bölüm beğenileri getirme hatası:', err);
    res.status(500).json({ error: 'Bölüm beğenileri getirilemedi.' });
  }
});

// 1C. TEK BİR BÖLÜMÜN BEĞENİ / OY DURUMUNU GETİR
router.get('/:chapterId/likes', optionalAuth, async (req, res) => {
  try {
    const chapterId = req.params.chapterId;
    if (!/^\d+$/.test(String(chapterId))) {
      return res.json({ likeCount: 0, isLiked: false });
    }
    const userId = req.user && Number.isInteger(Number(req.user.id)) ? Number(req.user.id) : null;

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM chapter_likes WHERE chapter_id = $1',
      [chapterId]
    );
    const likeCount = countRes.rows[0]?.cnt || 0;

    let isLiked = false;
    if (userId) {
      const checkRes = await pool.query(
        'SELECT 1 FROM chapter_likes WHERE chapter_id = $1 AND user_id = $2 LIMIT 1',
        [chapterId, userId]
      );
      isLiked = checkRes.rows.length > 0;
    }

    res.json({ likeCount, isLiked });
  } catch (err) {
    console.error('Bölüm beğenisi getirme hatası:', err);
    res.status(500).json({ error: 'Bölüm beğenisi getirilemedi.' });
  }
});

// 1D. BÖLÜM BEĞEN / OY VER (TOGGLE)
router.post('/:chapterId/like', requireAuth, async (req, res) => {
  try {
    const chapterId = req.params.chapterId;
    const userId = req.user.id;

    if (!/^\d+$/.test(String(chapterId))) {
      return res.status(400).json({ error: 'Geçersiz bölüm kimliği.' });
    }

    const chRes = await pool.query(
      `SELECT c.id, c.story_id, c.chapter_number, c.title AS chapter_title,
              s.author_id, s.title AS story_title
       FROM chapters c
       JOIN stories s ON s.id = c.story_id
       WHERE c.id = $1`,
      [chapterId]
    );

    if (chRes.rows.length === 0) {
      return res.status(404).json({ error: 'Bölüm bulunamadı.' });
    }

    const ch = chRes.rows[0];
    const check = await pool.query(
      'SELECT id FROM chapter_likes WHERE user_id = $1 AND chapter_id = $2',
      [userId, chapterId]
    );

    let isLiked = false;
    if (check.rows.length > 0) {
      await pool.query('DELETE FROM chapter_likes WHERE user_id = $1 AND chapter_id = $2', [
        userId,
        chapterId,
      ]);
      isLiked = false;
    } else {
      await pool.query(
        'INSERT INTO chapter_likes (user_id, chapter_id, story_id) VALUES ($1, $2, $3) ON CONFLICT (user_id, chapter_id) DO NOTHING',
        [userId, chapterId, ch.story_id]
      );
      isLiked = true;

      if (ch.author_id && ch.author_id !== userId) {
        try {
          const likerName = req.user.authorName || req.user.name || 'Bir okur';
          await pool.query(
            `INSERT INTO notifications (user_id, type, title, message, story_id, is_read)
             VALUES ($1, 'CHAPTER_LIKED', $2, $3, $4, false)`,
            [
              ch.author_id,
              'Bölümün Beğenildi! ⭐',
              `${likerName}, "${ch.story_title}" kitabının ${ch.chapter_number}. bölümünü beğendi.`,
              ch.story_id,
            ]
          );
        } catch (notifErr) {
          console.warn('Bölüm beğeni bildirimi oluşturulamadı:', notifErr.message);
        }
      }
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM chapter_likes WHERE chapter_id = $1',
      [chapterId]
    );
    const likeCount = countRes.rows[0]?.cnt || 0;

    res.json({
      isLiked,
      likeCount,
      message: isLiked ? 'Bölüme oy verildi!' : 'Oy geri alındı.',
    });
  } catch (err) {
    console.error('Bölüm beğeni hatası:', err);
    res.status(500).json({ error: 'Oy işlemi tamamlanamadı.' });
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

    // ⏳ GERİ SAYIM TAMAMLA: Aktif geri sayım varsa "Yayında" yap & hatırlatıcı açan okurlara bildir
    countdownsRouter?.completeCountdownForStory?.({
      storyId: Number(storyId),
      chapterId: newChapter.id,
      chapterNumber: Number(finalNum),
      chapterTitle: title.trim(),
      storyTitle: story.title,
    }).catch((err) => console.warn('[COUNTDOWN COMPLETE]', err.message));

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

function formatChapterRow(row) {
  return {
    id: row.id.toString(),
    storyId: row.story_id.toString(),
    chapterNumber: row.chapter_number,
    title: row.title,
    content: row.content,
    musicUrl: row.music_url || null,
    musicTitle: row.music_title || null,
    createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('tr-TR') : 'Bugün',
  };
}

// 4. BÖLÜM DÜZENLE
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, chapterNumber, musicUrl, music_url, musicTitle, music_title } = req.body;
    const hasMusicUrl = musicUrl !== undefined || music_url !== undefined;
    const hasMusicTitle = musicTitle !== undefined || music_title !== undefined;
    const cleanMusicUrl = hasMusicUrl ? sanitizeMusicUrl(musicUrl ?? music_url) : undefined;
    const cleanMusicTitle = hasMusicTitle ? sanitizeMusicTitle(musicTitle ?? music_title) : undefined;

    // Eski mobil sürümlerdeki geçici "ch-auto-<storyId>-<num>" bölüm ID'lerini gerçek bölüme çevir
    const autoMatch = String(id).match(/^ch-auto-(\d+)-(\d+)$/);
    if (autoMatch) {
      const storyId = parseInt(autoMatch[1], 10);
      const parsedNum = parseInt(chapterNumber, 10);
      const finalNum = Number.isFinite(parsedNum) && parsedNum > 0
        ? parsedNum
        : parseInt(autoMatch[2], 10) || 1;
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const cleanContent = typeof content === 'string' ? content.trim() : '';

      if (!cleanTitle || !cleanContent) {
        return res.status(400).json({ error: 'Bölüm başlığı ve içeriği zorunludur.' });
      }

      const storyRes = await pool.query(
        'SELECT id, title, author_id FROM stories WHERE id = $1',
        [storyId]
      );
      if (storyRes.rows.length === 0) {
        return res.status(404).json({ error: 'Kitap bulunamadı.' });
      }
      if (storyRes.rows[0].author_id !== req.user.id) {
        return res.status(403).json({ error: 'Bu bölüme düzenleme yetkiniz yok.' });
      }

      const existingRes = await pool.query(
        'SELECT id FROM chapters WHERE story_id = $1 AND chapter_number = $2 LIMIT 1',
        [storyId, finalNum]
      );

      let savedRow;
      if (existingRes.rows.length > 0) {
        const upRes = await pool.query(
          `UPDATE chapters
           SET title = $1,
               content = $2,
               chapter_number = $3,
               order_number = $3,
               music_url = CASE WHEN $5 THEN $6 ELSE music_url END,
               music_title = CASE WHEN $7 THEN $8 ELSE music_title END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $4
           RETURNING *;`,
          [
            cleanTitle,
            cleanContent,
            finalNum,
            existingRes.rows[0].id,
            hasMusicUrl,
            cleanMusicUrl ?? null,
            hasMusicTitle,
            cleanMusicTitle ?? null,
          ]
        );
        savedRow = upRes.rows[0];
      } else {
        const insRes = await pool.query(
          `INSERT INTO chapters (story_id, book_id, chapter_number, order_number, title, content, music_url, music_title)
           VALUES ($1, $1, $2, $2, $3, $4, $5, $6)
           RETURNING *;`,
          [
            storyId,
            finalNum,
            cleanTitle,
            cleanContent,
            cleanMusicUrl ?? null,
            cleanMusicTitle ?? null,
          ]
        );
        savedRow = insRes.rows[0];
      }

      await pool.query('UPDATE stories SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [storyId]);

      return res.json({
        message: 'Bölüm kaydedildi!',
        chapter: formatChapterRow(savedRow),
      });
    }

    if (!/^\d+$/.test(String(id))) {
      return res.status(400).json({ error: 'Geçersiz bölüm kimliği.' });
    }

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
           order_number = COALESCE($3, order_number),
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

    res.json({ message: 'Bölüm güncellendi!', chapter: formatChapterRow(updated.rows[0]) });
  } catch (err) {
    console.error('Bölüm düzenleme hatası:', err);
    res.status(500).json({ error: 'Bölüm düzenlenemedi.' });
  }
});

// 5. BÖLÜM SİL
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (/^ch-auto-\d+-\d+$/.test(String(id))) {
      return res.json({ message: 'Taslak bölüm temizlendi.' });
    }
    if (!/^\d+$/.test(String(id))) {
      return res.status(400).json({ error: 'Geçersiz bölüm kimliği.' });
    }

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
