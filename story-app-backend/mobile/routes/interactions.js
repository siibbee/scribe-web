const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { checkProfanity } = require('../utils/contentFilter');

const router = express.Router();
const storiesRouter = require('./stories');

// 1. BEĞENİ AÇ / KAPAT (TOGGLE LIKE)
router.post('/stories/:id/like', requireAuth, async (req, res) => {
  try {
    const storyId = req.params.id;
    const userId = req.user.id;

    if (isNaN(parseInt(storyId, 10))) {
      return res.json({
        isLiked: true,
        likeCount: 1,
        message: 'Kitap beğenildi!',
      });
    }

    const check = await pool.query(
      'SELECT id FROM likes WHERE user_id = $1 AND story_id = $2',
      [userId, storyId]
    );

    let isLiked = false;
    if (check.rows.length > 0) {
      // Beğeniyi kaldır
      await pool.query('DELETE FROM likes WHERE user_id = $1 AND story_id = $2', [userId, storyId]);
      isLiked = false;
    } else {
      // Beğen
      await pool.query('INSERT INTO likes (user_id, story_id) VALUES ($1, $2)', [userId, storyId]);
      isLiked = true;

      // Kitap sahibine beğeni bildirimi gönder (kendi kitabını beğenmediyse)
      try {
        const storyRes = await pool.query('SELECT author_id, title FROM stories WHERE id = $1', [storyId]);
        if (storyRes.rows.length > 0) {
          const storyAuthorId = storyRes.rows[0].author_id;
          const storyTitle = storyRes.rows[0].title;
          if (storyAuthorId && storyAuthorId !== userId) {
            const likerName = req.user.authorName || req.user.name || 'Bir okur';
            await pool.query(
              `INSERT INTO notifications (user_id, type, title, message, story_id, is_read)
               VALUES ($1, 'BOOK_LIKED', $2, $3, $4, false)`,
              [
                storyAuthorId,
                'Kitabın Beğenildi! ❤️',
                `${likerName}, "${storyTitle}" adlı kitabını beğendi.`,
                storyId,
              ]
            );
          }
        }
      } catch (notifErr) {
        console.warn('Beğeni bildirimi oluşturulamadı:', notifErr);
      }
    }

    storiesRouter.invalidateStoriesCache?.();
    const countRes = await pool.query('SELECT COUNT(*)::int FROM likes WHERE story_id = $1', [storyId]);
    const likeCount = countRes.rows[0].count;

    res.json({
      isLiked,
      likeCount,
      message: isLiked ? 'Kitap beğenildi!' : 'Beğeni kaldırıldı.',
    });
  } catch (err) {
    console.error('Beğeni işlemi hatası:', err);
    res.status(500).json({ error: 'Beğeni işlemi tamamlanamadı.' });
  }
});

// 2. KİTAPLIĞA KAYDET / KALDIR (TOGGLE SAVE)
router.post('/stories/:id/save', requireAuth, async (req, res) => {
  try {
    const storyId = req.params.id;
    const userId = req.user.id;

    if (isNaN(parseInt(storyId, 10))) {
      return res.json({
        isSaved: true,
        saveCount: 1,
        message: 'Kitaplığınıza eklendi!',
      });
    }

    const check = await pool.query(
      'SELECT id FROM saved_books WHERE user_id = $1 AND story_id = $2',
      [userId, storyId]
    );

    let isSaved = false;
    if (check.rows.length > 0) {
      await pool.query('DELETE FROM saved_books WHERE user_id = $1 AND story_id = $2', [userId, storyId]);
      isSaved = false;
    } else {
      await pool.query('INSERT INTO saved_books (user_id, story_id) VALUES ($1, $2)', [userId, storyId]);
      isSaved = true;
    }

    storiesRouter.invalidateStoriesCache?.();
    const countRes = await pool.query('SELECT COUNT(*)::int FROM saved_books WHERE story_id = $1', [storyId]);
    const saveCount = countRes.rows[0].count;

    res.json({
      isSaved,
      saveCount,
      message: isSaved ? 'Kitaplığınıza eklendi!' : 'Kitaplığınızdan çıkarıldı.',
    });
  } catch (err) {
    console.error('Kaydetme hatası:', err);
    res.status(500).json({ error: 'Kaydetme işlemi tamamlanamadı.' });
  }
});

// Ensure paragraph_index and parent_id columns exist on comments table
pool.query(`
  ALTER TABLE comments ADD COLUMN IF NOT EXISTS paragraph_index INTEGER DEFAULT 0;
  ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE;
`).catch(err => console.error('comments columns migration error:', err.message));

// 3. YORUMLARI LİSTELE (Tüm Kitap, Bölüm veya Paragraf Bazlı)
router.get('/stories/:id/comments', async (req, res) => {
  try {
    const storyId = req.params.id;
    const { chapter, paragraph } = req.query;

    let query = `
      SELECT 
        c.id,
        c.story_id,
        c.user_id,
        c.chapter_number,
        COALESCE(c.paragraph_index, 0) AS "paragraphIndex",
        c.parent_id AS "parentId",
        c.text,
        c.created_at,
        u.author_name AS "authorName",
        u.avatar_url AS "authorAvatar"
      FROM comments c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.story_id = $1
    `;
    const params = [storyId];

    if (chapter) {
      params.push(parseInt(chapter, 10));
      query += ` AND c.chapter_number = $${params.length}`;
    }

    if (paragraph !== undefined && paragraph !== '') {
      params.push(parseInt(paragraph, 10));
      query += ` AND c.paragraph_index = $${params.length}`;
    }

    query += ` ORDER BY c.created_at DESC;`;

    const result = await pool.query(query, params);

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      storyId: row.story_id.toString(),
      userId: row.user_id.toString(),
      authorName: row.authorName || 'Okur',
      authorAvatar: row.authorAvatar,
      chapterNumber: row.chapter_number,
      paragraphIndex: parseInt(row.paragraphIndex ?? 0, 10),
      parentId: row.parentId ? row.parentId.toString() : null,
      text: row.text,
      createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('tr-TR') : 'Az önce',
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Yorumları getirme hatası:', err);
    res.status(500).json({ error: 'Yorumlar getirilemedi.' });
  }
});

// 4. YORUM VE CEVAP YAZ (Paragraf, Bölüm veya Cevap Bazlı)
router.post('/stories/:id/comments', requireAuth, async (req, res) => {
  try {
    const storyId = req.params.id;
    const userId = req.user.id;
    const { text, chapterNumber, paragraphIndex, parentId } = req.body;

    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: 'Yorum metni boş bırakılamaz.' });
    }

    // Topluluk Kuralları & Küfür Filtresi Kontrolü
    const filterCheck = checkProfanity(text);
    if (!filterCheck.isClean) {
      return res.status(400).json({
        error: 'Yorumunuz topluluk kurallarımıza aykırı ifadeler içermektedir. Lütfen temiz bir dille yeniden yazınız.',
        code: 'PROFANITY_DETECTED',
      });
    }

    const pIndex = paragraphIndex !== undefined ? parseInt(paragraphIndex, 10) : 0;
    const pId = parentId ? parseInt(parentId, 10) : null;
    const chNum = chapterNumber || 1;

    // Web uyumluluğu için chapter_id ve username bilgisini de doldur
    let resolvedChapterId = null;
    try {
      const chLookup = await pool.query(
        `SELECT id FROM chapters
         WHERE (story_id = $1 OR book_id = $1)
           AND COALESCE(chapter_number, order_number, 1) = $2
         LIMIT 1`,
        [storyId, chNum]
      );
      if (chLookup.rows.length > 0) {
        resolvedChapterId = chLookup.rows[0].id;
      }
    } catch {}

    const result = await pool.query(
      `INSERT INTO comments (user_id, story_id, chapter_number, chapter_id, paragraph_index, parent_id, text, content, username)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8)
       RETURNING *;`,
      [userId, storyId, chNum, resolvedChapterId, pIndex, pId, text.trim(), req.user.authorName || 'Okur']
    );

    const newComment = result.rows[0];
    let notifiedParentUserId = null;

    // 1. Eğer bir yoruma cevap verildiyse, ana yorumun sahibine bildirim gönder
    if (pId) {
      try {
        const parentRes = await pool.query(
          `SELECT c.user_id, u.author_name 
           FROM comments c 
           LEFT JOIN users u ON u.id = c.user_id 
           WHERE c.id = $1`,
          [pId]
        );
        if (parentRes.rows.length > 0) {
          const parentUserId = parentRes.rows[0].user_id;
          if (parentUserId && parentUserId !== userId) {
            notifiedParentUserId = parentUserId;
            await pool.query(
              `INSERT INTO notifications (user_id, type, title, message, story_id, chapter_number, is_read)
               VALUES ($1, 'COMMENT', $2, $3, $4, $5, false)`,
              [
                parentUserId,
                'Yorumuna Cevap Geldi! 💬',
                `${req.user.authorName || 'Bir okur'} yorumunu yanıtladı: "${text.trim().substring(0, 60)}"`,
                storyId,
                chapterNumber || 1,
              ]
            );
          }
        }
      } catch (notifErr) {
        console.warn('Cevap bildirimi gönderilemedi:', notifErr);
      }
    }

    // 2. Kitabın yazarına yeni yorum bildirimi gönder (kendi yorumu değilse ve üstte zaten bildirim almadıysa)
    try {
      const storyRes = await pool.query('SELECT author_id, title FROM stories WHERE id = $1', [storyId]);
      if (storyRes.rows.length > 0) {
        const storyAuthorId = storyRes.rows[0].author_id;
        const storyTitle = storyRes.rows[0].title;
        if (storyAuthorId && storyAuthorId !== userId && storyAuthorId !== notifiedParentUserId) {
          const commenterName = req.user.authorName || req.user.name || 'Bir okur';
          await pool.query(
            `INSERT INTO notifications (user_id, type, title, message, story_id, chapter_number, is_read)
             VALUES ($1, 'COMMENT', $2, $3, $4, $5, false)`,
            [
              storyAuthorId,
              `Yeni Yorum: ${storyTitle} 💬`,
              `${commenterName} Bölüm ${chapterNumber || 1} için yorum yazdı: "${text.trim().substring(0, 60)}"`,
              storyId,
              chapterNumber || 1,
            ]
          );
        }
      }
    } catch (storyNotifErr) {
      console.warn('Yazar yorum bildirimi gönderilemedi:', storyNotifErr);
    }

    res.status(201).json({
      message: pId ? 'Cevabınız iletildi!' : 'Yorumunuz paylaşıldı!',
      comment: {
        id: newComment.id.toString(),
        storyId: newComment.story_id.toString(),
        userId: userId.toString(),
        authorName: req.user.authorName || 'Okur',
        authorAvatar: req.user.avatarUrl || null,
        chapterNumber: newComment.chapter_number,
        paragraphIndex: parseInt(newComment.paragraph_index ?? 0, 10),
        parentId: newComment.parent_id ? newComment.parent_id.toString() : null,
        text: newComment.text,
        createdAt: 'Az önce',
      },
    });
  } catch (err) {
    console.error('Yorum ekleme hatası:', err);
    res.status(500).json({ error: 'Yorum eklenemedi.' });
  }
});

// 5. YORUM SİL
router.delete('/comments/:id', requireAuth, async (req, res) => {
  try {
    const commentId = req.params.id;
    const userId = req.user.id;

    const check = await pool.query('SELECT user_id FROM comments WHERE id = $1', [commentId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ error: 'Yorum bulunamadı.' });
    }
    if (check.rows[0].user_id !== userId) {
      return res.status(403).json({ error: 'Yalnızca kendi yorumunuzu silebilirsiniz.' });
    }

    await pool.query('DELETE FROM comments WHERE id = $1', [commentId]);
    res.json({ message: 'Yorum silindi!' });
  } catch (err) {
    console.error('Yorum silme hatası:', err);
    res.status(500).json({ error: 'Yorum silinemedi.' });
  }
});

module.exports = router;
