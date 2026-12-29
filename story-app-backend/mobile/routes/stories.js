const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { checkProfanity } = require('../utils/contentFilter');

const router = express.Router();

// Yüksek Eşzamanlılık Bellek Önbelleği (Binlerce kullanıcı anlık bağlandığında veritabanı yükünü sıfırlama)
const storiesCache = new Map();
const CACHE_TTL_MS = 15 * 1000; // 15 saniye

function invalidateStoriesCache() {
  storiesCache.clear();
}
router.invalidateStoriesCache = invalidateStoriesCache;

// Okunma sayısı kolonunu garantiye al
pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS reads_count INTEGER DEFAULT 0;').catch(() => {});
pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS read_count INTEGER DEFAULT 0;').catch(() => {});

// 1. TÜM HİKAYELERİ LİSTELE (Filtreleme & Arama Desteği ile)
router.get('/', optionalAuth, async (req, res) => {
  try {
    const { q, genre, featured, trending } = req.query;
    const currentUserId = req.user && Number.isInteger(Number(req.user.id)) ? Number(req.user.id) : null;
    const cacheKey = `${genre || ''}:${q || ''}:${featured || ''}:${trending || ''}:${currentUserId || 'anon'}`;

    const cached = storiesCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return res.json(cached.data);
    }

    let query = `
      SELECT 
        s.id,
        s.title,
        s.author_id,
        COALESCE(s.author_name, u.author_name, 'Bilinmeyen Yazar') AS author,
        s.genre,
        s.cover_image AS "coverImage",
        s.summary,
        s.read_time AS "readTime",
        s.badge,
        s.is_featured AS "isFeatured",
        s.is_trending AS "isTrending",
        s.created_at,
        (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
        (SELECT COUNT(*)::int FROM saved_books WHERE story_id = s.id) AS saves_count,
        (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count,
        (SELECT COUNT(*)::int FROM chapters WHERE story_id = s.id) AS chapters_count,
        GREATEST(COALESCE(s.reads_count, 0), COALESCE(s.read_count, 0), (SELECT COUNT(*)::int FROM reading_history WHERE story_id = s.id)) AS reads_count,
        ${currentUserId ? `EXISTS(SELECT 1 FROM likes WHERE story_id = s.id AND user_id = ${currentUserId})` : 'false'} AS "isLiked",
        ${currentUserId ? `EXISTS(SELECT 1 FROM saved_books WHERE story_id = s.id AND user_id = ${currentUserId})` : 'false'} AS "isSaved"
      FROM stories s
      LEFT JOIN users u ON s.author_id = u.id
      WHERE (s.is_published = true OR s.is_published IS NULL)
    `;

    const params = [];

    // Kategori Filtresi
    if (genre && genre !== 'Tümü') {
      params.push(`%${genre}%`);
      query += ` AND s.genre ILIKE $${params.length}`;
    }

    // Arama Filtresi (Başlık, Yazar, Tür)
    if (q) {
      params.push(`%${q}%`);
      query += ` AND (s.title ILIKE $${params.length} OR s.author_name ILIKE $${params.length} OR s.genre ILIKE $${params.length})`;
    }

    // Öne Çıkanlar Filtresi
    if (featured === 'true') {
      query += ` AND s.is_featured = true`;
    }

    // Trend Filtresi
    if (trending === 'true') {
      query += ` AND s.is_trending = true`;
    }

    query += ` ORDER BY s.created_at DESC;`;

    const result = await pool.query(query, params);

    // Format count helper
    const formatCount = (count) => {
      if (count >= 1000) {
        const k = (count / 1000).toFixed(1);
        return `${k.endsWith('.0') ? k.slice(0, -2) : k}k`;
      }
      return count.toString();
    };

    const formatted = result.rows.map((row) => ({
      id: row.id.toString(),
      title: row.title,
      author: row.author,
      authorId: row.author_id ? row.author_id.toString() : null,
      genre: row.genre,
      coverImage: row.coverImage,
      summary: row.summary,
      readTime: row.readTime || '5 dk',
      badge: row.badge,
      isFeatured: row.isFeatured,
      isTrending: row.isTrending,
      likes: formatCount(row.likes_count),
      likesCount: row.likes_count,
      saves: formatCount(row.saves_count || 0),
      savesCount: row.saves_count || 0,
      reads: formatCount(row.reads_count || 0),
      readsCount: row.reads_count || 0,
      comments: formatCount(row.comments_count),
      chaptersCount: row.chapters_count,
      isLiked: row.isLiked,
      isSaved: row.isSaved,
    }));

    if (storiesCache.size > 200) {
      const firstKey = storiesCache.keys().next().value;
      storiesCache.delete(firstKey);
    }
    storiesCache.set(cacheKey, { data: formatted, timestamp: Date.now() });

    res.json(formatted);
  } catch (err) {
    console.error('Hikayeleri listeleme hatası:', err);
    res.status(500).json({ error: 'Hikayeler yüklenemedi.' });
  }
});

// 2. TEK BİR HİKAYENİN DETAYI & BÖLÜMLERİ
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user ? req.user.id : null;

    const storyResult = await pool.query(
      `SELECT 
        s.id,
        s.title,
        s.author_id,
        COALESCE(s.author_name, u.author_name, 'Bilinmeyen Yazar') AS author,
        u.avatar_url AS "authorAvatar",
        u.bio AS "authorBio",
        s.genre,
        s.cover_image AS "coverImage",
        s.summary,
        s.read_time AS "readTime",
        s.badge,
        s.is_featured AS "isFeatured",
        s.is_trending AS "isTrending",
        (SELECT COUNT(*)::int FROM likes WHERE story_id = s.id) AS likes_count,
        (SELECT COUNT(*)::int FROM saved_books WHERE story_id = s.id) AS saves_count,
        (SELECT COUNT(*)::int FROM comments WHERE story_id = s.id) AS comments_count,
        GREATEST(COALESCE(s.reads_count, 0), COALESCE(s.read_count, 0), (SELECT COUNT(*)::int FROM reading_history WHERE story_id = s.id)) AS reads_count,
        ${currentUserId ? `EXISTS(SELECT 1 FROM likes WHERE story_id = s.id AND user_id = ${currentUserId})` : 'false'} AS "isLiked",
        ${currentUserId ? `EXISTS(SELECT 1 FROM saved_books WHERE story_id = s.id AND user_id = ${currentUserId})` : 'false'} AS "isSaved"
      FROM stories s
      LEFT JOIN users u ON s.author_id = u.id
      WHERE s.id = $1`,
      [id]
    );

    if (storyResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }

    const storyRow = storyResult.rows[0];

    // Hikayenin Bölümlerini Getir
    const chaptersResult = await pool.query(
      `SELECT id, story_id, chapter_number, title, content, music_url, music_title, created_at, updated_at
       FROM chapters 
       WHERE story_id = $1
       ORDER BY chapter_number ASC`,
      [id]
    );

    const chapters = chaptersResult.rows.map((ch) => ({
      id: ch.id.toString(),
      storyId: ch.story_id.toString(),
      chapterNumber: ch.chapter_number,
      title: ch.title,
      content: ch.content,
      musicUrl: ch.music_url || null,
      musicTitle: ch.music_title || null,
      createdAt: ch.created_at ? new Date(ch.created_at).toLocaleDateString('tr-TR') : 'Bugün',
    }));

    res.json({
      id: storyRow.id.toString(),
      title: storyRow.title,
      author: storyRow.author,
      authorId: storyRow.author_id ? storyRow.author_id.toString() : null,
      authorAvatar: storyRow.authorAvatar,
      authorBio: storyRow.authorBio,
      genre: storyRow.genre,
      coverImage: storyRow.coverImage,
      summary: storyRow.summary,
      readTime: storyRow.readTime,
      badge: storyRow.badge,
      likesCount: storyRow.likes_count,
      savesCount: storyRow.saves_count,
      readsCount: storyRow.reads_count || 0,
      commentsCount: storyRow.comments_count,
      isLiked: storyRow.isLiked,
      isSaved: storyRow.isSaved,
      chapters,
    });
  } catch (err) {
    console.error('Kitap detayı hatası:', err);
    res.status(500).json({ error: 'Kitap detayı getirilemedi.' });
  }
});

// 3. YENİ KİTAP OLUŞTUR (Yaz Ekranı: Taslak veya Yayınla)
router.post('/', requireAuth, async (req, res) => {
  try {
    const {
      title,
      genre,
      summary,
      readTime,
      coverImage,
      initialChapterTitle,
      initialChapterContent,
      isPublished,
    } = req.body;

    if (!title || !genre || !summary) {
      return res.status(400).json({ error: 'Kitap başlığı, türü ve özeti zorunludur.' });
    }

    // Topluluk Kuralları & Küfür Filtresi Kontrolü
    const titleCheck = checkProfanity(title);
    const summaryCheck = checkProfanity(summary);
    if (!titleCheck.isClean || !summaryCheck.isClean) {
      return res.status(400).json({
        error: 'Kitap başlığı veya özeti topluluk kurallarımıza aykırı ifadeler içermektedir. Lütfen temiz bir dille yeniden yazınız.',
        code: 'PROFANITY_DETECTED',
      });
    }

    const authorId = req.user.id;
    const authorName = req.user.authorName || 'Yazar';
    const publishedBool = isPublished !== false;
    const badgeText = publishedBool ? 'Yeni Yayınlandı ✨' : 'Taslak 📝';

    // Hikayeyi Ekle (Web uyumlu category/cover_url/description/status alanlarını da doldur)
    const storyRes = await pool.query(
      `INSERT INTO stories (
         title, author_id, author_name, genre, category,
         cover_image, cover_url, summary, description,
         read_time, badge, status, is_published
       )
       VALUES ($1, $2, $3, $4, $4, $5, $5, $6, $6, $7, $8, $9, $10)
       RETURNING *;`,
      [
        title.trim(),
        authorId,
        authorName,
        genre.trim(),
        coverImage || 'covers/ruzgarin_fisiltilari.jpg',
        summary.trim(),
        readTime || '5 dk',
        badgeText,
        publishedBool ? 'active' : 'draft',
        publishedBool,
      ]
    );

    const newStory = storyRes.rows[0];

    // İlk bölüm verildiyse bölümü de ekle (Web uyumlu book_id ve order_number ile)
    if (initialChapterTitle && initialChapterContent) {
      await pool.query(
        `INSERT INTO chapters (story_id, book_id, chapter_number, order_number, title, content)
         VALUES ($1, $1, 1, 1, $2, $3);`,
        [newStory.id, initialChapterTitle.trim(), initialChapterContent.trim()]
      );
    }

    invalidateStoriesCache();
    res.status(201).json({
      message: publishedBool ? 'Kitap başarıyla yayınlandı!' : 'Taslak başarıyla kaydedildi!',
      story: {
        id: newStory.id.toString(),
        title: newStory.title,
        author: authorName,
        authorId: authorId.toString(),
        genre: newStory.genre,
        coverImage: newStory.cover_image,
        summary: newStory.summary,
        readTime: newStory.read_time,
        badge: newStory.badge,
        isPublished: newStory.is_published,
      },
    });
  } catch (err) {
    console.error('Kitap oluşturma hatası:', err);
    res.status(500).json({ error: 'Kitap oluşturulamadı.' });
  }
});

// 4. KİTAP GÜNCELLE (Taslaktan Yayınlama veya Düzenleme)
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, genre, summary, readTime, coverImage, isPublished } = req.body;

    // Eski mobil sürümlerden gelen yerel (numeric olmayan) taslak kimliklerini (örn. user-story-...) güvenli şekilde sunucuya taşı
    if (!/^\d+$/.test(String(id))) {
      const cleanTitle = String(title || '').trim();
      const cleanSummary = String(summary || '').trim();
      const cleanGenre = String(genre || 'Kurgu').trim() || 'Kurgu';

      if (!cleanTitle) {
        return res.status(400).json({ error: 'Kitap başlığı zorunludur.' });
      }
      if (!checkProfanity(cleanTitle).isClean) {
        return res.status(400).json({
          error: 'Kitap başlığı topluluk kurallarımıza aykırı ifadeler içermektedir.',
          code: 'PROFANITY_DETECTED',
        });
      }
      if (cleanSummary && !checkProfanity(cleanSummary).isClean) {
        return res.status(400).json({
          error: 'Kitap özeti topluluk kurallarımıza aykırı ifadeler içermektedir.',
          code: 'PROFANITY_DETECTED',
        });
      }

      const publishedBool = isPublished !== false;
      const badgeText = publishedBool ? 'Yayında 📖' : 'Taslak 📝';
      const statusText = publishedBool ? 'active' : 'draft';
      const authorId = req.user.id;
      const authorName = req.user.authorName || 'Yazar';

      const existingRes = await pool.query(
        'SELECT id FROM stories WHERE author_id = $1 AND LOWER(title) = LOWER($2) ORDER BY id DESC LIMIT 1',
        [authorId, cleanTitle]
      );

      let savedStory;
      if (existingRes.rows.length > 0) {
        const upRes = await pool.query(
          `UPDATE stories
           SET genre = COALESCE($1, genre),
               category = COALESCE($1, category),
               summary = COALESCE($2, summary),
               description = COALESCE($2, description),
               read_time = COALESCE($3, read_time),
               cover_image = COALESCE($4, cover_image),
               cover_url = COALESCE($4, cover_url),
               is_published = $5,
               status = $6,
               badge = $7,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $8
           RETURNING *;`,
          [
            cleanGenre,
            cleanSummary || null,
            readTime || null,
            coverImage || null,
            publishedBool,
            statusText,
            badgeText,
            existingRes.rows[0].id,
          ]
        );
        savedStory = upRes.rows[0];
      } else {
        const insRes = await pool.query(
          `INSERT INTO stories (
             title, author_id, author_name, genre, category,
             cover_image, cover_url, summary, description,
             read_time, badge, status, is_published
           )
           VALUES ($1, $2, $3, $4, $4, $5, $5, $6, $6, $7, $8, $9, $10)
           RETURNING *;`,
          [
            cleanTitle,
            authorId,
            authorName,
            cleanGenre,
            coverImage || 'covers/ruzgarin_fisiltilari.jpg',
            cleanSummary,
            readTime || '5 dk',
            badgeText,
            statusText,
            publishedBool,
          ]
        );
        savedStory = insRes.rows[0];
      }

      invalidateStoriesCache();
      return res.json({ message: 'Kitap güncellendi!', story: savedStory });
    }

    // Yazar yetkisi kontrolü
    const checkRes = await pool.query('SELECT author_id FROM stories WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }
    if (checkRes.rows[0].author_id !== req.user.id) {
      return res.status(403).json({ error: 'Yalnızca kendi kitabınızı düzenleyebilirsiniz.' });
    }

    // Güncellemede de topluluk kuralları & küfür filtresi kontrolü
    if (title && !checkProfanity(title).isClean) {
      return res.status(400).json({
        error: 'Kitap başlığı topluluk kurallarımıza aykırı ifadeler içermektedir.',
        code: 'PROFANITY_DETECTED',
      });
    }
    if (summary && !checkProfanity(summary).isClean) {
      return res.status(400).json({
        error: 'Kitap özeti topluluk kurallarımıza aykırı ifadeler içermektedir.',
        code: 'PROFANITY_DETECTED',
      });
    }

    const updated = await pool.query(
      `UPDATE stories 
       SET title = COALESCE($1, title),
           genre = COALESCE($2, genre),
           summary = COALESCE($3, summary),
           read_time = COALESCE($4, read_time),
           cover_image = COALESCE($5, cover_image),
           is_published = COALESCE($6, is_published),
           badge = CASE 
             WHEN $6 = true THEN 'Yayında 📖' 
             WHEN $6 = false THEN 'Taslak 📝' 
             ELSE badge 
           END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *;`,
      [title, genre, summary, readTime, coverImage, isPublished, id]
    );

    invalidateStoriesCache();
    res.json({ message: 'Kitap güncellendi!', story: updated.rows[0] });
  } catch (err) {
    console.error('Kitap güncelleme hatası:', err);
    res.status(500).json({ error: 'Kitap güncellenemedi.' });
  }
});

// 5. KİTAP SİL
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(String(id))) {
      return res.json({ message: 'Yerel taslak silindi.' });
    }

    const checkRes = await pool.query('SELECT author_id FROM stories WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kitap bulunamadı.' });
    }
    if (checkRes.rows[0].author_id !== req.user.id) {
      return res.status(403).json({ error: 'Yalnızca kendi kitabınızı silebilirsiniz.' });
    }

    await pool.query('DELETE FROM stories WHERE id = $1', [id]);
    invalidateStoriesCache();
    res.json({ message: 'Kitap başarıyla silindi!' });
  } catch (err) {
    console.error('Kitap silme hatası:', err);
    res.status(500).json({ error: 'Kitap silinemedi.' });
  }
});

module.exports = router;
