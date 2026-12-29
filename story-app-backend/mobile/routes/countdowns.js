const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { checkProfanity } = require('../utils/contentFilter');
const { sendExpoPushNotifications } = require('../services/pushService');

const router = express.Router();

// Yeni Bölüm Geri Sayım Sayacı & Hatırlatıcı tablolarını garantiye al (Web + Mobil ortak)
pool
  .query(`
    CREATE TABLE IF NOT EXISTS chapter_countdowns (
      id SERIAL PRIMARY KEY,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      chapter_label VARCHAR(120),
      note VARCHAR(280),
      target_at TIMESTAMP WITH TIME ZONE NOT NULL,
      status VARCHAR(24) NOT NULL DEFAULT 'active',
      published_chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(story_id)
    );
    CREATE INDEX IF NOT EXISTS idx_countdowns_author ON chapter_countdowns(author_id);
    CREATE INDEX IF NOT EXISTS idx_countdowns_story ON chapter_countdowns(story_id);

    CREATE TABLE IF NOT EXISTS chapter_countdown_reminders (
      id SERIAL PRIMARY KEY,
      countdown_id INTEGER NOT NULL REFERENCES chapter_countdowns(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(countdown_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_countdown_reminders_cd ON chapter_countdown_reminders(countdown_id);
  `)
  .catch((err) => console.error('[COUNTDOWN] Tablo oluşturma hatası:', err.message));

async function resolveAuthorId(rawIdentifier) {
  const cleaned = decodeURIComponent(String(rawIdentifier || '')).trim();
  if (!cleaned) return null;

  if (/^\d+$/.test(cleaned)) {
    const uRes = await pool.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [parseInt(cleaned, 10)]);
    return uRes.rows[0]?.id || null;
  }

  const uRes = await pool.query(
    `SELECT id FROM users
     WHERE LOWER(COALESCE(author_name, '')) = LOWER($1)
        OR LOWER(COALESCE(username, '')) = LOWER($1)
        OR LOWER(COALESCE(name, '')) = LOWER($1)
     LIMIT 1`,
    [cleaned]
  );
  return uRes.rows[0]?.id || null;
}

function formatCountdownRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    author_id: row.author_id,
    story_id: row.story_id,
    story_title: row.story_title || '',
    story_cover: row.story_cover || null,
    story_category: row.story_category || 'Kurgu',
    author_name: row.author_name || 'Yazar',
    chapter_label: row.chapter_label || null,
    note: row.note || null,
    target_at: row.target_at,
    status: row.status || 'active',
    published_chapter_id: row.published_chapter_id || null,
    reminder_count: Number(row.reminder_count) || 0,
    is_reminded: Boolean(row.is_reminded),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function baseSelectQuery(viewerParamExpr) {
  return `
    SELECT
      cd.id,
      cd.author_id,
      cd.story_id,
      cd.chapter_label,
      cd.note,
      cd.target_at,
      cd.status,
      cd.published_chapter_id,
      cd.created_at,
      cd.updated_at,
      s.title AS story_title,
      COALESCE(s.cover_url, s.cover_image) AS story_cover,
      COALESCE(s.category, s.genre, 'Kurgu') AS story_category,
      COALESCE(u.author_name, u.username, u.name, 'Yazar') AS author_name,
      (SELECT COUNT(*)::int FROM chapter_countdown_reminders r WHERE r.countdown_id = cd.id) AS reminder_count,
      ${viewerParamExpr} AS is_reminded
    FROM chapter_countdowns cd
    JOIN stories s ON s.id = cd.story_id
    JOIN users u ON u.id = cd.author_id
  `;
}

async function fetchFormattedById(countdownId, viewerId = null) {
  const viewerExpr = viewerId
    ? 'EXISTS(SELECT 1 FROM chapter_countdown_reminders r WHERE r.countdown_id = cd.id AND r.user_id = $2)'
    : 'false';
  const result = await pool.query(
    `${baseSelectQuery(viewerExpr)} WHERE cd.id = $1 LIMIT 1`,
    viewerId ? [countdownId, viewerId] : [countdownId]
  );
  return formatCountdownRow(result.rows[0]);
}

// Yeni bölüm yayınlandığında aktif geri sayımı otomatik tamamla & bekleyen okurlara bildir
async function completeCountdownForStory({ storyId, chapterId, chapterNumber, chapterTitle, storyTitle }) {
  try {
    const numericStoryId = Number(storyId);
    if (!Number.isInteger(numericStoryId) || numericStoryId <= 0) return;

    const cdRes = await pool.query(
      `SELECT id, author_id, chapter_label
       FROM chapter_countdowns
       WHERE story_id = $1 AND status = 'active'
       LIMIT 1`,
      [numericStoryId]
    );
    if (cdRes.rows.length === 0) return;

    const cd = cdRes.rows[0];
    const numericChapterId = chapterId && /^\d+$/.test(String(chapterId)) ? Number(chapterId) : null;

    await pool.query(
      `UPDATE chapter_countdowns
       SET status = 'published',
           published_chapter_id = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [cd.id, numericChapterId]
    );

    const remRes = await pool.query(
      `SELECT user_id
       FROM chapter_countdown_reminders
       WHERE countdown_id = $1 AND user_id != $2`,
      [cd.id, Number(cd.author_id)]
    );
    const subscriberIds = Array.from(
      new Set(remRes.rows.map((r) => Number(r.user_id)).filter((uid) => Number.isInteger(uid) && uid > 0))
    );
    if (subscriberIds.length === 0) return;

    const displayChapter = (chapterTitle && String(chapterTitle).trim()) || `${chapterNumber || 1}. Bölüm`;
    const displayStory = (storyTitle && String(storyTitle).trim()) || 'Takip ettiğin kitap';
    const title = 'Beklediğin Bölüm Yayında!';
    const message = `"${displayStory}" için beklediğin yeni bölüm (${displayChapter}) yayında!`;

    for (const uid of subscriberIds) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, message, is_read)
         VALUES ($1, 'NEW_CHAPTER', $2, $3, false)`,
        [uid, title, message]
      );
    }

    try {
      const tokensRes = await pool.query(
        `SELECT token FROM user_push_tokens WHERE user_id = ANY($1::int[])`,
        [subscriberIds]
      );
      const tokens = tokensRes.rows.map((r) => r.token).filter(Boolean);
      if (tokens.length > 0) {
        const pushMessages = tokens.map((token) => ({
          to: token,
          sound: 'default',
          title,
          body: message,
          badge: 1,
          data: {
            type: 'NEW_CHAPTER',
            storyId: String(numericStoryId),
            chapterId: numericChapterId ? String(numericChapterId) : undefined,
            url: numericChapterId
              ? `/books/${numericStoryId}/read/${numericChapterId}`
              : `/books/${numericStoryId}`,
          },
        }));
        await sendExpoPushNotifications(pushMessages);
      }
    } catch (pushErr) {
      console.warn('[COUNTDOWN PUSH] Push gönderilemedi:', pushErr.message);
    }
  } catch (err) {
    console.warn('[COUNTDOWN COMPLETE] Hata:', err.message);
  }
}

// 1. BİR YAZARIN TÜM AKTİF / YENİ YAYINLANMIŞ GERİ SAYIMLARINI GETİR
router.get('/author/:authorId', optionalAuth, async (req, res) => {
  try {
    const authorId = await resolveAuthorId(req.params.authorId);
    if (!authorId) return res.json([]);

    const viewerId = req.user?.id ? Number(req.user.id) : null;
    const viewerExpr = viewerId
      ? 'EXISTS(SELECT 1 FROM chapter_countdown_reminders r WHERE r.countdown_id = cd.id AND r.user_id = $2)'
      : 'false';

    const result = await pool.query(
      `${baseSelectQuery(viewerExpr)}
       WHERE cd.author_id = $1
         AND (
           cd.status = 'active'
           OR (cd.status = 'published' AND cd.updated_at > NOW() - INTERVAL '7 days')
         )
       ORDER BY CASE WHEN cd.status = 'active' THEN 0 ELSE 1 END, cd.target_at ASC`,
      viewerId ? [authorId, viewerId] : [authorId]
    );

    res.json(result.rows.map(formatCountdownRow));
  } catch (err) {
    console.error('[COUNTDOWN AUTHOR GET] Hata:', err);
    res.status(500).json({ error: 'Geri sayımlar yüklenemedi.' });
  }
});

// 2. TEK BİR KİTABIN GERİ SAYIMINI GETİR
router.get('/story/:storyId', optionalAuth, async (req, res) => {
  try {
    const storyId = req.params.storyId;
    if (!/^\d+$/.test(String(storyId))) return res.json(null);

    const viewerId = req.user?.id ? Number(req.user.id) : null;
    const viewerExpr = viewerId
      ? 'EXISTS(SELECT 1 FROM chapter_countdown_reminders r WHERE r.countdown_id = cd.id AND r.user_id = $2)'
      : 'false';

    const result = await pool.query(
      `${baseSelectQuery(viewerExpr)}
       WHERE cd.story_id = $1
         AND (
           cd.status = 'active'
           OR (cd.status = 'published' AND cd.updated_at > NOW() - INTERVAL '7 days')
         )
       LIMIT 1`,
      viewerId ? [Number(storyId), viewerId] : [Number(storyId)]
    );

    res.json(result.rows[0] ? formatCountdownRow(result.rows[0]) : null);
  } catch (err) {
    console.error('[COUNTDOWN STORY GET] Hata:', err);
    res.status(500).json({ error: 'Geri sayım bilgisi alınamadı.' });
  }
});

// 3. YENİ GERİ SAYIM OLUŞTUR VEYA GÜNCELLE / ERTELE
router.post('/', requireAuth, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const storyId = Number(req.body?.storyId);
    if (!Number.isInteger(storyId) || storyId <= 0) {
      return res.status(400).json({ error: 'Lütfen geçerli bir kitap seçin.' });
    }

    const storyRes = await pool.query('SELECT id, author_id, title FROM stories WHERE id = $1 LIMIT 1', [storyId]);
    if (storyRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }
    if (Number(storyRes.rows[0].author_id) !== userId) {
      return res.status(403).json({ error: 'Yalnızca kendi kitaplarınız için geri sayım kurabilirsiniz.' });
    }

    const targetDate = new Date(req.body?.targetAt);
    if (Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({ error: 'Lütfen geçerli bir tarih ve saat seçin.' });
    }

    const nowMs = Date.now();
    const minMs = nowMs + 2 * 60 * 1000;
    const maxMs = nowMs + 180 * 24 * 60 * 60 * 1000;
    if (targetDate.getTime() < minMs) {
      return res.status(400).json({ error: 'Geri sayım en az 2 dakika sonrası için ayarlanmalıdır.' });
    }
    if (targetDate.getTime() > maxMs) {
      return res.status(400).json({ error: 'Geri sayım en fazla 180 gün sonrası için ayarlanabilir.' });
    }

    const chapterLabelRaw = typeof req.body?.chapterLabel === 'string' ? req.body.chapterLabel.trim().slice(0, 120) : '';
    const noteRaw = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 280) : '';

    if (chapterLabelRaw) {
      const checkLabel = checkProfanity(chapterLabelRaw);
      if (!checkLabel.isClean) {
        return res.status(400).json({
          code: 'PROFANITY_DETECTED',
          error: checkLabel.message || 'Bölüm etiketi topluluk kurallarına aykırı ifadeler içeriyor.',
        });
      }
    }
    if (noteRaw) {
      const checkNote = checkProfanity(noteRaw);
      if (!checkNote.isClean) {
        return res.status(400).json({
          code: 'PROFANITY_DETECTED',
          error: checkNote.message || 'Notunuz topluluk kurallarına aykırı ifadeler içeriyor.',
        });
      }
    }

    // Önceki kayıt tamamlanmış (published) ise yeni bölüm sayacı için eski hatırlatıcıları sıfırla.
    // Aktif sayacı erteliyorsa/düzenliyorsa okurların hatırlatıcılarını koru!
    const existingRes = await pool.query(
      'SELECT id, status FROM chapter_countdowns WHERE story_id = $1 LIMIT 1',
      [storyId]
    );
    if (existingRes.rows.length > 0 && existingRes.rows[0].status !== 'active') {
      await pool.query('DELETE FROM chapter_countdown_reminders WHERE countdown_id = $1', [existingRes.rows[0].id]);
    }

    const upsertRes = await pool.query(
      `INSERT INTO chapter_countdowns (author_id, story_id, chapter_label, note, target_at, status, published_chapter_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'active', NULL, CURRENT_TIMESTAMP)
       ON CONFLICT (story_id) DO UPDATE SET
         chapter_label = EXCLUDED.chapter_label,
         note = EXCLUDED.note,
         target_at = EXCLUDED.target_at,
         status = 'active',
         published_chapter_id = NULL,
         updated_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [userId, storyId, chapterLabelRaw || null, noteRaw || null, targetDate.toISOString()]
    );

    const formatted = await fetchFormattedById(upsertRes.rows[0].id, userId);
    res.status(201).json(formatted);
  } catch (err) {
    console.error('[COUNTDOWN UPSERT] Hata:', err);
    res.status(500).json({ error: 'Geri sayım kaydedilemedi.' });
  }
});

// 4. GERİ SAYIMI KALDIR (YALNIZCA YAZAR)
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const userId = Number(req.user.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Geçersiz geri sayım.' });
    }

    const cdRes = await pool.query('SELECT id, author_id FROM chapter_countdowns WHERE id = $1 LIMIT 1', [id]);
    if (cdRes.rows.length === 0) {
      return res.status(404).json({ error: 'Geri sayım bulunamadı.' });
    }
    if (Number(cdRes.rows[0].author_id) !== userId) {
      return res.status(403).json({ error: 'Bu geri sayımı kaldırma yetkiniz yok.' });
    }

    await pool.query('DELETE FROM chapter_countdowns WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error('[COUNTDOWN DELETE] Hata:', err);
    res.status(500).json({ error: 'Geri sayım kaldırılamadı.' });
  }
});

// 5. OKUR HATIRLATICISI AÇ / KAPAT
router.post('/:id/remind', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const userId = Number(req.user.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Geçersiz geri sayım.' });
    }

    const cdRes = await pool.query(
      'SELECT id, author_id, status FROM chapter_countdowns WHERE id = $1 LIMIT 1',
      [id]
    );
    if (cdRes.rows.length === 0 || cdRes.rows[0].status !== 'active') {
      return res.status(404).json({ error: 'Bu geri sayım artık aktif değil.' });
    }
    if (Number(cdRes.rows[0].author_id) === userId) {
      return res.status(400).json({ error: 'Kendi geri sayımınız için hatırlatıcı açmanıza gerek yok.' });
    }

    const exists = await pool.query(
      'SELECT id FROM chapter_countdown_reminders WHERE countdown_id = $1 AND user_id = $2 LIMIT 1',
      [id, userId]
    );

    let isReminded = false;
    if (exists.rows.length > 0) {
      await pool.query(
        'DELETE FROM chapter_countdown_reminders WHERE countdown_id = $1 AND user_id = $2',
        [id, userId]
      );
      isReminded = false;
    } else {
      await pool.query(
        'INSERT INTO chapter_countdown_reminders (countdown_id, user_id) VALUES ($1, $2) ON CONFLICT (countdown_id, user_id) DO NOTHING',
        [id, userId]
      );
      isReminded = true;
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM chapter_countdown_reminders WHERE countdown_id = $1',
      [id]
    );

    res.json({
      is_reminded: isReminded,
      reminder_count: countRes.rows[0]?.cnt || 0,
    });
  } catch (err) {
    console.error('[COUNTDOWN REMIND] Hata:', err);
    res.status(500).json({ error: 'Hatırlatıcı güncellenemedi.' });
  }
});

router.completeCountdownForStory = completeCountdownForStory;
module.exports = router;
