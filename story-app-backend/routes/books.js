import express from "express";
import jwt from "jsonwebtoken";
import pool from "../db.js";
import authMiddleware from "../middleware/authMiddleware.js";
import mobileStoriesRouter from "../mobile/routes/stories.js";
import readTracker from "../mobile/utils/readTracker.js";

const router = express.Router();

const invalidateMobileCache = () => {
  try {
    mobileStoriesRouter?.invalidateStoriesCache?.();
  } catch {
    // sessizce yoksay
  }
};

// Unified SELECT snippet: stories tablosunu web'in beklediği books formatında döner
const STORY_SELECT = `
  SELECT
    s.id,
    s.title,
    COALESCE(s.description, s.summary) AS description,
    COALESCE(s.summary, s.description) AS summary,
    COALESCE(s.category, s.genre, 'Kurgu') AS category,
    COALESCE(s.genre, s.category, 'Kurgu') AS genre,
    COALESCE(s.cover_url, s.cover_image) AS cover_url,
    COALESCE(s.cover_image, s.cover_url) AS cover_image,
    COALESCE(s.status, CASE WHEN s.is_published = false THEN 'draft' ELSE 'active' END) AS status,
    s.author_id,
    COALESCE(u.author_name, u.username, s.author_name, 'Yazar') AS author_username,
    GREATEST(COALESCE(s.reads_count, 0), COALESCE(s.read_count, 0))::int AS read_count,
    s.is_published,
    s.created_at,
    s.updated_at,
    COALESCE((
      SELECT COUNT(*) FROM chapters c
      WHERE c.story_id = s.id OR c.book_id = s.id
    ), 0)::int AS chapter_count
  FROM stories s
  LEFT JOIN users u ON s.author_id = u.id
`;

// Tüm yayınlanmış kitapları getir (hem Web'den hem Mobil'den yazılanlar)
router.get("/all", async (req, res) => {
  try {
    const { search } = req.query;
    let query = `${STORY_SELECT} WHERE COALESCE(s.is_published, true) = true`;
    const params = [];

    if (search && search.trim() !== "") {
      const searchTerms = search.trim().split(/\s+/);
      const conditions = [];

      searchTerms.forEach((term) => {
        params.push(`%${term}%`);
        const p = `$${params.length}`;
        conditions.push(`(s.title ILIKE ${p} OR COALESCE(u.author_name, s.author_name, '') ILIKE ${p})`);
      });

      query += " AND " + conditions.join(" AND ");
    }

    query += ` ORDER BY s.created_at DESC LIMIT 50`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error("GET ALL BOOKS ERROR:", error);
    res.status(500).json({ message: "Kitaplar getirilemedi" });
  }
});

// Kullanıcının kitapları (hem Web'de hem Mobil'de yazdıkları)
router.get("/my-books/:author_id", async (req, res) => {
  try {
    const { author_id } = req.params;
    const result = await pool.query(
      `${STORY_SELECT} WHERE s.author_id = $1 ORDER BY s.created_at DESC`,
      [author_id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error("MY BOOKS ERROR:", error);
    res.status(500).json({ message: "Kitaplar getirilemedi" });
  }
});

// Kitap oluştur (stories tablosuna yazar -> Mobil uygulamada anında görünür)
router.post("/create", authMiddleware, async (req, res) => {
  try {
    const { title, description, category, status, cover_url } = req.body;
    const author_id = req.user.id;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Kitap başlığı zorunludur" });
    }

    const userRes = await pool.query(
      "SELECT COALESCE(author_name, username, name, 'Yazar') AS display_name FROM users WHERE id = $1",
      [author_id]
    );
    const authorName = userRes.rows[0]?.display_name || "Yazar";
    const finalGenre = (category || "Kurgu").trim();
    const finalSummary = (description || "").trim();
    const finalCover = cover_url || null;
    const finalStatus = status || "active";
    const isPublished = finalStatus !== "draft";

    const result = await pool.query(
      `INSERT INTO stories (
         title, author_id, author_name, genre, category,
         cover_image, cover_url, summary, description,
         read_time, badge, status, is_published
       )
       VALUES ($1, $2, $3, $4, $4, $5, $5, $6, $6, '5 dk', $7, $8, $9)
       RETURNING
         id, title, description, summary, category, genre,
         cover_url, cover_image, status, author_id,
         author_name AS author_username,
         COALESCE(reads_count, 0)::int AS read_count,
         created_at`,
      [
        title.trim(),
        author_id,
        authorName,
        finalGenre,
        finalCover,
        finalSummary,
        isPublished ? "Yeni Yayınlandı ✨" : "Taslak 📝",
        finalStatus,
        isPublished,
      ]
    );

    invalidateMobileCache();
    res.json(result.rows[0]);
  } catch (error) {
    console.error("CREATE BOOK ERROR:", error);
    res.status(500).json({ message: "Kitap oluşturulamadı" });
  }
});

// Tekil kitap getir (yazar adıyla)
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(`${STORY_SELECT} WHERE s.id = $1`, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Kitap bulunamadı" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error("GET BOOK ERROR:", error);
    res.status(500).json({ message: "Kitap getirilemedi" });
  }
});

// Kitap güncelle (hem Web hem Mobil alanlarını günceller)
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, category, cover_url, status } = req.body;
    const isPublished = status ? status !== "draft" : null;

    const result = await pool.query(
      `UPDATE stories
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           summary = COALESCE($2, summary),
           category = COALESCE($3, category),
           genre = COALESCE($3, genre),
           cover_url = COALESCE($4, cover_url),
           cover_image = COALESCE($4, cover_image),
           status = COALESCE($5, status),
           is_published = COALESCE($6, is_published),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $7 AND author_id = $8
       RETURNING
         id, title,
         COALESCE(description, summary) AS description,
         COALESCE(category, genre) AS category,
         COALESCE(cover_url, cover_image) AS cover_url,
         status, author_id, created_at`,
      [
        title?.trim() || null,
        description !== undefined ? description : null,
        category || null,
        cover_url !== undefined ? cover_url : null,
        status || null,
        isPublished,
        id,
        req.user.id,
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Kitap bulunamadı veya yetkiniz yok" });
    }

    invalidateMobileCache();
    res.json(result.rows[0]);
  } catch (error) {
    console.error("UPDATE BOOK ERROR:", error);
    res.status(500).json({ message: "Kitap güncellenemedi" });
  }
});

// Kitap sil (stories tablosundan siler -> CASCADE ile bölümler/yorumlar temizlenir)
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const bookCheck = await pool.query(
      "SELECT id FROM stories WHERE id = $1 AND author_id = $2",
      [id, req.user.id]
    );
    if (bookCheck.rows.length === 0) {
      return res.status(404).json({ message: "Kitap bulunamadı veya yetkiniz yok" });
    }

    await pool.query(
      "DELETE FROM comments WHERE story_id = $1 OR chapter_id IN (SELECT id FROM chapters WHERE story_id = $1 OR book_id = $1)",
      [id]
    );
    await pool.query("DELETE FROM chapters WHERE story_id = $1 OR book_id = $1", [id]);
    await pool.query("DELETE FROM stories WHERE id = $1 AND author_id = $2", [id, req.user.id]);

    invalidateMobileCache();
    res.json({ message: "Kitap silindi" });
  } catch (error) {
    console.error("DELETE BOOK ERROR:", error);
    res.status(500).json({ message: "Kitap silinemedi" });
  }
});

// Kitap okunma sayısını artır (Her kullanıcı her bölümü Web + Mobil ortak olarak yalnızca 1 kez sayar)
router.post("/:id/read", async (req, res) => {
  try {
    const { id } = req.params;
    const { chapter_id, chapter_number, user_id } = req.body || {};

    // Öncelik doğrulanmış JWT token'daki kullanıcı ID'sinde; yoksa gövdedeki user_id
    let resolvedUserId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const decoded = jwt.verify(
          authHeader.split(" ")[1],
          process.env.JWT_SECRET || "storyflow_super_secret_jwt_key_2025"
        );
        if (decoded?.id) resolvedUserId = decoded.id;
      } catch {
        // Token yoksa veya süresi dolmuşsa fallback'e düş
      }
    }
    if (!resolvedUserId && user_id) {
      resolvedUserId = user_id;
    }

    // chapter_id geldiyse gerçek chapter_number'ı chapters tablosundan al (Mobil ile birebir eşleşsin)
    let resolvedChapterNumber = parseInt(chapter_number, 10) || 1;
    if (chapter_id) {
      const chRes = await pool.query(
        "SELECT COALESCE(chapter_number, order_number, 1)::int AS ch_num FROM chapters WHERE id = $1",
        [chapter_id]
      );
      if (chRes.rows.length > 0 && chRes.rows[0].ch_num) {
        resolvedChapterNumber = chRes.rows[0].ch_num;
      }
    }

    const readRes = await readTracker.recordUniqueChapterRead(pool, {
      storyId: id,
      chapterNumber: resolvedChapterNumber,
      userId: resolvedUserId,
      ip: req.ip,
    });

    if (!readRes.found) {
      return res.status(404).json({ message: "Kitap bulunamadı" });
    }

    if (readRes.incremented) {
      invalidateMobileCache();
    }

    res.json({
      message: readRes.alreadyRead ? "Bu bölüm daha önce sayıldı" : "Okunma sayısı artırıldı",
      alreadyRead: readRes.alreadyRead,
      read_count: readRes.readCount,
    });
  } catch (error) {
    console.error("INCREMENT READ COUNT ERROR:", error);
    res.status(500).json({ message: "Okunma sayısı artırılamadı" });
  }
});

export default router;
