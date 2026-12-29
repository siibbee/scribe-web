const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { recordUniqueChapterRead } = require('../utils/readTracker');
const storiesRouter = require('./stories');

const router = express.Router();

// Avatar, Bio ve Okunma Sayısı kolonları varlığını garantiye al
pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;').catch(() => {});
pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;').catch(() => {});
pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS reads_count INTEGER DEFAULT 0;').catch(() => {});
pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS read_count INTEGER DEFAULT 0;').catch(() => {});

// 1. KULLANICININ KAYDETTİĞİ KİTAPLAR (KİTAPLIĞIM)
router.get('/saved', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT 
        s.id,
        s.title,
        s.author_id,
        COALESCE(s.author_name, u.author_name, 'Bilinmeyen Yazar') AS author,
        s.genre,
        s.cover_image AS "coverImage",
        s.summary,
        s.read_time AS "readTime",
        s.badge,
        (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
        (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count,
        (SELECT COUNT(*)::int FROM chapters WHERE story_id = s.id) AS chapters_count,
        true AS "isSaved",
        EXISTS(SELECT 1 FROM likes WHERE story_id = s.id AND user_id = $1) AS "isLiked"
      FROM saved_books sb
      JOIN stories s ON sb.story_id = s.id
      LEFT JOIN users u ON s.author_id = u.id
      WHERE sb.user_id = $1
      ORDER BY sb.created_at DESC`,
      [userId]
    );

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      title: row.title,
      author: row.author,
      genre: row.genre,
      coverImage: row.coverImage,
      summary: row.summary,
      readTime: row.readTime,
      badge: row.badge,
      likes: row.likes_count.toString(),
      comments: row.comments_count.toString(),
      chaptersCount: row.chapters_count,
      isSaved: true,
      isLiked: row.isLiked,
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Kitaplığım getirme hatası:', err);
    res.status(500).json({ error: 'Kitaplık getirilemedi.' });
  }
});

// 2. YAZARIN YAZDIĞI KİTAPLAR (PROFİLİM)
router.get('/written', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const storiesRes = await pool.query(
      `SELECT 
        s.id,
        s.title,
        s.genre,
        s.cover_image AS "coverImage",
        s.summary,
        s.read_time AS "readTime",
        s.badge,
        s.is_published AS "isPublished",
        s.created_at,
        (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
        (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count,
        GREATEST(COALESCE(s.reads_count, 0), COALESCE(s.read_count, 0), (SELECT COUNT(*)::int FROM reading_history WHERE story_id = s.id)) AS reads_count
      FROM stories s
      WHERE s.author_id = $1
      ORDER BY s.created_at DESC`,
      [userId]
    );

    const writtenStories = await Promise.all(
      storiesRes.rows.map(async (row) => {
        const chRes = await pool.query(
          `SELECT id, story_id, chapter_number, title, content, music_url, music_title, created_at
           FROM chapters WHERE story_id = $1 ORDER BY chapter_number ASC`,
          [row.id]
        );

        const chapters = chRes.rows.map((c) => ({
          id: c.id.toString(),
          storyId: c.story_id.toString(),
          chapterNumber: c.chapter_number,
          title: c.title,
          content: c.content,
          musicUrl: c.music_url || null,
          musicTitle: c.music_title || null,
          createdAt: c.created_at ? new Date(c.created_at).toLocaleDateString('tr-TR') : 'Bugün',
        }));

        return {
          id: row.id.toString(),
          title: row.title,
          author: req.user.authorName || 'Ben',
          genre: row.genre,
          coverImage: row.coverImage,
          summary: row.summary,
          readTime: row.readTime,
          badge: row.badge,
          isPublished: row.isPublished !== false,
          likes: row.likes_count.toString(),
          comments: row.comments_count.toString(),
          reads: (row.reads_count || 0).toString(),
          readsCount: row.reads_count || 0,
          lastChapter: chapters.length > 0 ? chapters[chapters.length - 1].title : 'Bölüm 1',
          chapters,
        };
      })
    );

    res.json(writtenStories);
  } catch (err) {
    console.error('Yazılan kitaplar hatası:', err);
    res.status(500).json({ error: 'Yazılan kitaplar getirilemedi.' });
  }
});

// 3. EN SON OKUNAN KİTAP (KALDIĞIN YERDEN DEVAM ET)
router.get('/last-read', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT 
        rh.last_chapter_number,
        rh.progress_percent,
        rh.updated_at,
        s.id,
        s.title,
        s.author_id,
        COALESCE(s.author_name, u.author_name, 'Yazar') AS author,
        s.genre,
        s.cover_image AS "coverImage",
        s.summary,
        s.read_time AS "readTime",
        (SELECT COUNT(*)::int FROM chapters WHERE story_id = s.id) AS total_chapters,
        (SELECT title FROM chapters WHERE story_id = s.id AND chapter_number = rh.last_chapter_number LIMIT 1) AS chapter_title
      FROM reading_history rh
      JOIN stories s ON rh.story_id = s.id
      LEFT JOIN users u ON s.author_id = u.id
      WHERE rh.user_id = $1
      ORDER BY rh.updated_at DESC
      LIMIT 1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json(null);
    }

    const row = result.rows[0];
    const rawChTitle = row.chapter_title;
    let finalChapterTitle = `Bölüm ${row.last_chapter_number}`;
    if (rawChTitle) {
      const trimmed = rawChTitle.trim();
      if (trimmed.toLowerCase().startsWith('bölüm')) {
        finalChapterTitle = trimmed;
      } else {
        finalChapterTitle = `Bölüm ${row.last_chapter_number}: ${trimmed}`;
      }
    }

    res.json({
      id: row.id.toString(),
      title: row.title,
      author: row.author,
      genre: row.genre,
      coverImage: row.coverImage,
      summary: row.summary,
      readTime: row.readTime,
      lastChapterNumber: row.last_chapter_number,
      lastChapter: finalChapterTitle,
      progressPercent: row.progress_percent,
      totalChapters: row.total_chapters || 1,
      lastActiveTime: 'Son okunan eserin',
    });
  } catch (err) {
    console.error('Son okunan kitap hatası:', err);
    res.status(500).json({ error: 'Son okunan kitap alınamadı.' });
  }
});

// 4. SON OKUNAN DURUMUNU GÜNCELLE
router.post('/last-read', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { storyId, chapterNumber, progressPercent } = req.body;

    if (!storyId) {
      return res.status(400).json({ error: 'storyId zorunludur.' });
    }

    const nextChapter = Math.max(1, parseInt(chapterNumber, 10) || 1);

    await pool.query(
      `INSERT INTO reading_history (user_id, story_id, last_chapter_number, progress_percent, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, story_id)
       DO UPDATE SET 
         last_chapter_number = EXCLUDED.last_chapter_number,
         progress_percent = EXCLUDED.progress_percent,
         updated_at = CURRENT_TIMESTAMP;`,
      [userId, storyId, nextChapter, progressPercent || 0]
    );

    // Her kullanıcı her bölümü Web + Mobil ortak olarak yalnızca 1 kez okunma sayısına ekler
    const readRes = await recordUniqueChapterRead(pool, {
      storyId,
      chapterNumber: nextChapter,
      userId,
      ip: req.ip,
    });

    if (readRes.incremented) {
      try {
        storiesRouter?.invalidateStoriesCache?.();
      } catch {}
    }

    res.json({
      message: 'Okuma geçmişi kaydedildi!',
      alreadyRead: readRes.alreadyRead,
      readsCount: readRes.readCount,
    });
  } catch (err) {
    console.error('Okuma geçmişi kaydetme hatası:', err);
    res.status(500).json({ error: 'Okuma geçmişi kaydedilemedi.' });
  }
});

// 5. KULLANICININ YAPTIĞI YORUMLAR (PROFİLİM)
router.get('/comments', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT 
        c.id,
        c.story_id,
        c.chapter_number,
        c.text,
        c.created_at,
        s.title AS "storyTitle"
      FROM comments c
      JOIN stories s ON c.story_id = s.id
      WHERE c.user_id = $1
      ORDER BY c.created_at DESC`,
      [userId]
    );

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      storyId: row.story_id.toString(),
      storyTitle: row.storyTitle,
      chapterNumber: row.chapter_number,
      text: row.text,
      createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('tr-TR') : 'Az önce',
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Kullanıcı yorumları hatası:', err);
    res.status(500).json({ error: 'Yorumlar getirilemedi.' });
  }
});

// ==========================================
// 6. HESAP SİLME (APPLE APP STORE GUIDELINE 5.1.1(v) DATA PRIVACY)
// ==========================================
router.delete('/account', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const userId = req.user.id;
    console.log(`[HESAP SİLME TALEBİ] Kullanıcı ID #${userId} için hesap silme işlemi başlatıldı.`);

    await client.query('BEGIN');

    // 1. Kullanıcının yazdığı hikayeleri ve alt bölümlerini sil
    await client.query('DELETE FROM stories WHERE author_id = $1', [userId]);

    // 2. Kullanıcının kendisini sil (CASCADE ile beğeniler, kayıtlar, yorumlar, okuma geçmişi ve bildirimler otomatik temizlenir)
    const deleteRes = await client.query('DELETE FROM users WHERE id = $1 RETURNING id, email', [userId]);

    if (deleteRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Silinecek kullanıcı bulunamadı.' });
    }

    await client.query('COMMIT');
    console.log(`[HESAP SİLİNDİ] Kullanıcı #${userId} (${deleteRes.rows[0].email}) başarıyla kalıcı olarak silindi.`);

    res.json({
      success: true,
      message: 'Hesabınız ve ilişkili tüm verileriniz kalıcı olarak başarıyla silinmiştir.',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Hesap silme işlemi başarısız:', err);
    res.status(500).json({ error: 'Hesap silme işlemi sırasında bir hata oluştu.' });
  } finally {
    client.release();
  }
});

// ==========================================
// 7. ENGELLENEN KULLANICILAR (APPLE UGC GUIDELINE 1.2 BLOCKING)
// ==========================================
// Engellenen kullanıcıları listele
router.get('/blocks', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await pool.query(
      `SELECT id, blocked_identifier AS "blockedIdentifier", blocked_name AS "blockedName", created_at AS "createdAt"
       FROM user_blocks
       WHERE blocker_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Engellenenleri getirme hatası:', err);
    res.status(500).json({ error: 'Engellenen kullanıcılar listelenemedi.' });
  }
});

// Kullanıcı engelle
router.post('/block', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { blockedIdentifier, blockedName } = req.body;

    if (!blockedIdentifier) {
      return res.status(400).json({ error: 'blockedIdentifier zorunludur.' });
    }

    await pool.query(
      `INSERT INTO user_blocks (blocker_id, blocked_identifier, blocked_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (blocker_id, blocked_identifier)
       DO UPDATE SET blocked_name = EXCLUDED.blocked_name;`,
      [userId, blockedIdentifier.toString(), blockedName || 'Kullanıcı']
    );

    res.json({
      success: true,
      message: `${blockedName || 'Kullanıcı'} başarıyla engellendi. Bu kişinin içerikleri artık size gösterilmeyecek.`,
    });
  } catch (err) {
    console.error('Kullanıcı engelleme hatası:', err);
    res.status(500).json({ error: 'Kullanıcı engellenirken hata oluştu.' });
  }
});

// Engeli kaldır
router.delete('/block/:identifier', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { identifier } = req.params;

    await pool.query(
      `DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_identifier = $2`,
      [userId, identifier]
    );

    res.json({
      success: true,
      message: 'Kullanıcının engeli başarıyla kaldırıldı.',
    });
  } catch (err) {
    console.error('Engel kaldırma hatası:', err);
    res.status(500).json({ error: 'Engel kaldırılırken hata oluştu.' });
  }
});

// ==========================================
// 8. YAZAR ANALİTİK & OKUR GRAFİK VERİLERİ
// ==========================================
router.get('/analytics', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    // Yazarın tüm kitapları ve etkileşim sayıları
    const storiesRes = await pool.query(
      `SELECT 
        s.id,
        s.title,
        s.genre,
        s.cover_image AS "coverImage",
        s.is_published,
        s.created_at,
        (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
        (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count,
        (SELECT COUNT(*)::int FROM saved_books WHERE story_id = s.id) AS saves_count,
        (SELECT COUNT(*)::int FROM chapters WHERE story_id = s.id) AS chapters_count,
        GREATEST(COALESCE(s.reads_count, 0), (SELECT COUNT(*)::int FROM reading_history WHERE story_id = s.id)) AS readers_count,
        (SELECT COALESCE(AVG(progress_percent), 0)::int FROM reading_history WHERE story_id = s.id) AS avg_progress
       FROM stories s
       WHERE s.author_id = $1
       ORDER BY s.created_at DESC`,
      [userId]
    );

    const stories = storiesRes.rows;
    const storyIds = stories.map((s) => s.id);

    let totalLikes = 0;
    let totalComments = 0;
    let totalSaves = 0;
    let totalReaders = 0;

    stories.forEach((s) => {
      totalLikes += s.likes_count;
      totalComments += s.comments_count;
      totalSaves += s.saves_count;
      totalReaders += s.readers_count;
    });

    let avgCompletionRate = 0;
    const storiesWithReaders = stories.filter((s) => s.readers_count > 0);
    if (storiesWithReaders.length > 0) {
      const sumAvg = storiesWithReaders.reduce((acc, s) => acc + s.avg_progress, 0);
      avgCompletionRate = Math.round(sumAvg / storiesWithReaders.length);
    }

    // Son 7 günün günlük okuma ve beğeni aktivitesi (Grafik verisi)
    const daysOfWeek = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    const now = new Date();
    const weeklyTrend = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayName = daysOfWeek[d.getDay()];

      let dayReads = 0;
      let dayLikes = 0;

      if (storyIds.length > 0) {
        const readsQuery = await pool.query(
          `SELECT COUNT(*)::int AS count 
           FROM reading_history 
           WHERE story_id = ANY($1::int[]) AND DATE(updated_at) = $2`,
          [storyIds, dateStr]
        );
        dayReads = readsQuery.rows[0].count;

        const likesQuery = await pool.query(
          `SELECT COUNT(*)::int AS count 
           FROM likes 
           WHERE story_id = ANY($1::int[]) AND DATE(created_at) = $2`,
          [storyIds, dateStr]
        );
        dayLikes = likesQuery.rows[0].count;
      }

      weeklyTrend.push({
        date: dateStr,
        day: dayName,
        reads: dayReads,
        likes: dayLikes,
      });
    }

    res.json({
      summary: {
        totalBooks: stories.length,
        publishedBooks: stories.filter((s) => s.is_published !== false).length,
        draftBooks: stories.filter((s) => s.is_published === false).length,
        totalReaders,
        totalLikes,
        totalSaves,
        totalComments,
        completionRate: avgCompletionRate,
      },
      weeklyTrend,
      storyPerformance: stories.map((s) => ({
        id: s.id.toString(),
        title: s.title,
        genre: s.genre,
        coverImage: s.coverImage,
        isPublished: s.is_published !== false,
        readers: s.readers_count,
        likes: s.likes_count,
        saves: s.saves_count,
        comments: s.comments_count,
        chaptersCount: s.chapters_count,
        completionRate: s.avg_progress,
      })),
    });
  } catch (err) {
    console.error('Yazar analitik hatası:', err);
    res.status(500).json({ error: 'Yazar analitiği getirilemedi.' });
  }
});

// ==========================================
// 9. TASLAK / YAYIN DURUMU DEĞİŞTİRME (PUBLISH TOGGLE)
// ==========================================
router.put('/story/:id/publish', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { isPublished } = req.body;

    if (!/^\d+$/.test(String(id))) {
      return res.status(400).json({
        error: 'Bu taslak henüz sunucuya aktarılmamış. Lütfen taslağı Düzenle diyerek yeniden yayınlayın.',
      });
    }

    const checkRes = await pool.query('SELECT author_id, is_published, title FROM stories WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }
    if (checkRes.rows[0].author_id !== userId) {
      return res.status(403).json({ error: 'Yalnızca kendi kitabınızın yayın durumunu değiştirebilirsiniz.' });
    }

    const nextPublished = typeof isPublished === 'boolean' ? isPublished : !checkRes.rows[0].is_published;
    const badgeText = nextPublished ? 'Yayında 📖' : 'Taslak 📝';

    const result = await pool.query(
      `UPDATE stories 
       SET is_published = $1,
           badge = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, title, is_published, badge`,
      [nextPublished, badgeText, id]
    );

    res.json({
      success: true,
      message: nextPublished ? 'Kitabınız başarıyla yayınlandı!' : 'Kitabınız taslaklara alındı.',
      story: result.rows[0],
    });
  } catch (err) {
    console.error('Yayın durumu değiştirme hatası:', err);
    res.status(500).json({ error: 'Yayın durumu güncellenemedi.' });
  }
});

// ==========================================
// 10. HERKESE AÇIK KULLANICI PROFİLİ (PUBLIC PROFILE)
// ==========================================
router.get('/profile/:identifier', async (req, res) => {
  try {
    const { identifier } = req.params;
    const rawIdentifier = decodeURIComponent(identifier).trim();
    let userRes;

    const isNumericId = /^\d+$/.test(rawIdentifier);
    if (isNumericId) {
      userRes = await pool.query(
        `SELECT id, name, author_name, email, role, avatar_url, bio, created_at 
         FROM users WHERE id = $1`,
        [parseInt(rawIdentifier, 10)]
      );
    } else {
      userRes = await pool.query(
        `SELECT id, name, author_name, email, role, avatar_url, bio, created_at 
         FROM users 
         WHERE LOWER(author_name) = LOWER($1) OR LOWER(name) = LOWER($1) OR LOWER(email) = LOWER($1) 
         LIMIT 1`,
        [rawIdentifier]
      );
    }

    let targetUserId = null;
    let displayName = rawIdentifier;
    let bio = 'Scribe Topluluk Üyesi & Yazar';
    let role = 'user';
    let avatarUrl = null;
    let createdAt = new Date().toISOString();

    if (userRes && userRes.rows.length > 0) {
      const u = userRes.rows[0];
      targetUserId = u.id;
      displayName = u.author_name || u.name;
      bio = u.bio || 'Scribe Topluluk Üyesi & Yazar';
      role = u.role;
      avatarUrl = u.avatar_url;
      createdAt = u.created_at;
    }

    // Yazarın yayınlanan kitaplarını çek (Kullanıcı ID'sine veya Yazar ismine göre)
    let storiesQuery;
    let storiesParams;
    if (targetUserId) {
      storiesQuery = `
        SELECT s.id, s.title, s.genre, s.cover_image AS "coverImage", s.summary, 
               s.read_time AS "readTime", s.badge, s.created_at,
               (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
               (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count
        FROM stories s
        WHERE (s.author_id = $1 OR LOWER(s.author_name) = LOWER($2)) AND s.is_published = true
        ORDER BY s.created_at DESC
      `;
      storiesParams = [targetUserId, displayName];
    } else {
      storiesQuery = `
        SELECT s.id, s.title, s.genre, s.cover_image AS "coverImage", s.summary, 
               s.read_time AS "readTime", s.badge, s.created_at,
               (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
               (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count
        FROM stories s
        WHERE LOWER(s.author_name) = LOWER($1) AND s.is_published = true
        ORDER BY s.created_at DESC
      `;
      storiesParams = [displayName];
    }

    const storiesRes = await pool.query(storiesQuery, storiesParams);

    // Yazarın/kullanıcının yaptığı son yorumlar
    let commentsRes = { rows: [] };
    if (targetUserId) {
      commentsRes = await pool.query(
        `SELECT c.id, c.story_id, c.chapter_number, c.text, c.created_at, s.title AS "storyTitle"
         FROM comments c
         JOIN stories s ON c.story_id = s.id
         WHERE c.user_id = $1
         ORDER BY c.created_at DESC
         LIMIT 15`,
        [targetUserId]
      );
    }

    const totalLikes = storiesRes.rows.reduce((sum, s) => sum + (parseInt(s.likes_count, 10) || 0), 0);
    const totalComments = commentsRes.rows.length;

    let followersCount = 0;
    let followingCount = 0;
    if (targetUserId) {
      try {
        const [fFollowers, fFollowing] = await Promise.all([
          pool.query('SELECT COUNT(*)::int FROM follows WHERE following_id = $1', [targetUserId]),
          pool.query('SELECT COUNT(*)::int FROM follows WHERE follower_id = $1', [targetUserId]),
        ]);
        followersCount = fFollowers.rows[0]?.count || 0;
        followingCount = fFollowing.rows[0]?.count || 0;
      } catch (fErr) {
        // Tablo henüz oluşmamışsa sessizce sıfır kabul et
      }
    }

    res.json({
      id: targetUserId ? targetUserId.toString() : rawIdentifier,
      name: displayName,
      authorName: displayName,
      bio,
      role,
      avatarUrl,
      createdAt,
      stats: {
        storiesCount: storiesRes.rows.length,
        likesCount: totalLikes,
        commentsCount: totalComments,
        followersCount,
        followingCount,
      },
      stories: storiesRes.rows.map((s) => ({
        id: s.id.toString(),
        title: s.title,
        author: displayName,
        genre: s.genre,
        coverImage: s.coverImage,
        summary: s.summary,
        readTime: s.readTime,
        badge: s.badge,
        likes: s.likes_count.toString(),
        comments: s.comments_count.toString(),
      })),
      recentComments: commentsRes.rows.map((c) => ({
        id: c.id.toString(),
        storyId: c.story_id.toString(),
        storyTitle: c.storyTitle,
        chapterNumber: c.chapter_number,
        text: c.text,
        createdAt: c.created_at ? new Date(c.created_at).toLocaleDateString('tr-TR') : 'Az önce',
      })),
    });
  } catch (err) {
    console.error('Genel profil getirme hatası:', err);
    res.status(500).json({ error: 'Kullanıcı profili getirilemedi.' });
  }
});

// ==========================================
// 11. KULLANICI PROFİLİ GÜNCELLEME (AVATAR, BIO, AD)
// ==========================================
router.put('/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { avatarUrl, bio, authorName, name } = req.body;

    const fields = [];
    const values = [];
    let idx = 1;
    let cleanAuthorName = null;

    if (avatarUrl !== undefined) {
      fields.push(`avatar_url = $${idx++}`);
      values.push(avatarUrl);
    }
    if (bio !== undefined) {
      fields.push(`bio = $${idx++}`);
      values.push(String(bio || '').trim().slice(0, 250));
    }
    if (authorName !== undefined) {
      cleanAuthorName = String(authorName || '').trim();
      if (cleanAuthorName.length < 2 || cleanAuthorName.length > 40) {
        return res.status(400).json({ error: 'Yazar adı 2 ile 40 karakter arasında olmalıdır.' });
      }
      fields.push(`author_name = $${idx++}`);
      values.push(cleanAuthorName);
      fields.push(`username = $${idx++}`);
      values.push(cleanAuthorName);
      if (name === undefined) {
        fields.push(`name = $${idx++}`);
        values.push(cleanAuthorName);
      }
    }
    if (name !== undefined) {
      const cleanName = String(name || '').trim();
      if (cleanName.length >= 2) {
        fields.push(`name = $${idx++}`);
        values.push(cleanName.slice(0, 40));
      }
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'Güncellenecek veri belirtilmedi.' });
    }

    values.push(userId);
    const query = `
      UPDATE users 
      SET ${fields.join(', ')} 
      WHERE id = $${idx} 
      RETURNING id, email, name, author_name, avatar_url, bio, role, created_at;
    `;

    const result = await pool.query(query, values);
    const updated = result.rows[0];

    if (cleanAuthorName) {
      await pool
        .query('UPDATE stories SET author_name = $1 WHERE author_id = $2', [cleanAuthorName, userId])
        .catch(() => {});
    }

    res.json({
      success: true,
      message: 'Profil başarıyla güncellendi!',
      user: {
        id: updated.id.toString(),
        email: updated.email,
        name: updated.name,
        authorName: updated.author_name,
        avatarUrl: updated.avatar_url,
        bio: updated.bio,
        role: updated.role,
        createdAt: updated.created_at,
      },
    });
  } catch (err) {
    console.error('Profil güncelleme hatası:', err);
    res.status(500).json({ error: 'Profil güncellenemedi.' });
  }
});

// ==========================================
// 12. TAKİP ET / TAKİBİ BIRAK (TOGGLE FOLLOW)
// ==========================================
router.post('/follow', requireAuth, async (req, res) => {
  try {
    const followerId = req.user.id;
    const { targetId, authorName } = req.body;

    if (!targetId && !authorName) {
      return res.status(400).json({ error: 'Hedef kullanıcı belirtilmedi.' });
    }

    let targetUserId = null;
    const isNumeric = targetId && /^\d+$/.test(targetId.toString());

    if (isNumeric) {
      const uRes = await pool.query('SELECT id FROM users WHERE id = $1', [parseInt(targetId, 10)]);
      if (uRes.rows.length > 0) targetUserId = uRes.rows[0].id;
    }

    if (!targetUserId && authorName) {
      const uRes = await pool.query(
        'SELECT id FROM users WHERE LOWER(author_name) = LOWER($1) OR LOWER(name) = LOWER($1) LIMIT 1',
        [authorName.trim()]
      );
      if (uRes.rows.length > 0) targetUserId = uRes.rows[0].id;
    }

    if (!targetUserId && targetId && !isNumeric) {
      const uRes = await pool.query(
        'SELECT id FROM users WHERE LOWER(author_name) = LOWER($1) OR LOWER(name) = LOWER($1) OR LOWER(email) = LOWER($1) LIMIT 1',
        [targetId.toString().trim()]
      );
      if (uRes.rows.length > 0) targetUserId = uRes.rows[0].id;
    }

    if (!targetUserId) {
      return res.json({
        success: true,
        isFollowing: true,
        followersCount: 1,
        followingCount: 1,
        message: 'Takip işlemi güncellendi.',
      });
    }

    if (followerId === targetUserId) {
      return res.status(400).json({ error: 'Kendinizi takip edemezsiniz.' });
    }

    const check = await pool.query(
      'SELECT id FROM follows WHERE follower_id = $1 AND following_id = $2',
      [followerId, targetUserId]
    );

    let isFollowing = false;
    if (check.rows.length > 0) {
      await pool.query('DELETE FROM follows WHERE follower_id = $1 AND following_id = $2', [
        followerId,
        targetUserId,
      ]);
      isFollowing = false;
    } else {
      await pool.query('INSERT INTO follows (follower_id, following_id) VALUES ($1, $2)', [
        followerId,
        targetUserId,
      ]);
      isFollowing = true;

      // Takip edilen yazara bildirim oluştur
      try {
        const followerName = req.user.authorName || req.user.name || 'Bir okur';
        await pool.query(
          `INSERT INTO notifications (user_id, type, title, message, is_read)
           VALUES ($1, 'SYSTEM', $2, $3, false)`,
          [
            targetUserId,
            'Yeni Takipçi! ✨',
            `${followerName} seni Scribe'da takip etmeye başladı.`,
          ]
        );
      } catch (notifErr) {
        console.warn('Takip bildirimi oluşturulamadı:', notifErr);
      }
    }

    const [followersCountRes, followingCountRes] = await Promise.all([
      pool.query('SELECT COUNT(*)::int FROM follows WHERE following_id = $1', [targetUserId]),
      pool.query('SELECT COUNT(*)::int FROM follows WHERE follower_id = $1', [followerId]),
    ]);

    res.json({
      success: true,
      isFollowing,
      followersCount: followersCountRes.rows[0].count,
      followingCount: followingCountRes.rows[0].count,
      message: isFollowing ? 'Yazar takip ediliyor.' : 'Takip bırakıldı.',
    });
  } catch (err) {
    console.error('Takip işlemi hatası:', err);
    res.status(500).json({ error: 'Takip işlemi gerçekleştirilemedi.' });
  }
});

// 13. TAKİP EDİLENLER LİSTESİ (FOLLOWING)
router.get('/following', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await pool.query(
      `SELECT u.id, u.name, u.author_name AS "authorName", u.avatar_url AS "avatarUrl", u.bio,
              (SELECT COUNT(*)::int FROM stories WHERE author_id = u.id AND is_published = true) AS "storiesCount",
              (SELECT COUNT(*)::int FROM follows WHERE following_id = u.id) AS "followersCount",
              f.created_at AS "followedAt"
       FROM follows f
       JOIN users u ON f.following_id = u.id
       WHERE f.follower_id = $1
       ORDER BY f.created_at DESC`,
      [userId]
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Takip edilenler hatası:', err);
    res.status(500).json({ error: 'Takip edilenler listesi getirilemedi.' });
  }
});

// 14. TAKİPÇİLER LİSTESİ (FOLLOWERS)
router.get('/followers', requireAuth, async (req, res) => {
  try {
    const targetUserId = req.query.userId ? parseInt(req.query.userId, 10) : req.user.id;
    const result = await pool.query(
      `SELECT u.id, u.name, u.author_name AS "authorName", u.avatar_url AS "avatarUrl", u.bio,
              (SELECT COUNT(*)::int FROM stories WHERE author_id = u.id AND is_published = true) AS "storiesCount",
              f.created_at AS "followedAt"
       FROM follows f
       JOIN users u ON f.follower_id = u.id
       WHERE f.following_id = $1
       ORDER BY f.created_at DESC`,
      [targetUserId]
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Takipçiler hatası:', err);
    res.status(500).json({ error: 'Takipçiler listesi getirilemedi.' });
  }
});

// Ensure follows table exists
pool.query(`
  CREATE TABLE IF NOT EXISTS follows (
    id SERIAL PRIMARY KEY,
    follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(follower_id, following_id)
  );
  CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
  CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);
`).catch((err) => console.error('follows migration error:', err.message));

module.exports = router;