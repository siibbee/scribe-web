import express from "express";
import pool from "../db.js";
import authMiddleware from "../middleware/authMiddleware.js";
import mobileStoriesRouter from "../mobile/routes/stories.js";

const router = express.Router();

const invalidateMobileCache = () => {
  try {
    mobileStoriesRouter?.invalidateStoriesCache?.();
  } catch {}
};

// Bölüm ekle (hem story_id/chapter_number hem book_id/order_number alanlarını doldurur)
router.post("/create", authMiddleware, async (req, res) => {
  try {
    const { book_id, story_id, title, content, order_number, chapter_number } = req.body;
    const targetStoryId = book_id || story_id;

    if (!targetStoryId || !title || !title.trim()) {
      return res.status(400).json({ message: "Kitap ID ve bölüm başlığı zorunludur" });
    }

    // Kitabın sahibi doğrulanıyor (stories tablosundan)
    const bookCheck = await pool.query(
      "SELECT id FROM stories WHERE id = $1 AND author_id = $2",
      [targetStoryId, req.user.id]
    );
    if (bookCheck.rows.length === 0) {
      return res.status(403).json({ message: "Bu kitaba bölüm ekleme yetkiniz yok" });
    }

    let finalNumber = Number(order_number || chapter_number);
    if (!finalNumber || isNaN(finalNumber)) {
      const maxRes = await pool.query(
        "SELECT MAX(COALESCE(chapter_number, order_number, 0)) AS max_num FROM chapters WHERE story_id = $1 OR book_id = $1",
        [targetStoryId]
      );
      finalNumber = (maxRes.rows[0]?.max_num || 0) + 1;
    }

    const result = await pool.query(
      `INSERT INTO chapters (story_id, book_id, chapter_number, order_number, title, content)
       VALUES ($1, $1, $2, $2, $3, $4)
       RETURNING
         id,
         story_id,
         COALESCE(book_id, story_id) AS book_id,
         chapter_number,
         COALESCE(order_number, chapter_number) AS order_number,
         title,
         content,
         created_at,
         updated_at`,
      [targetStoryId, finalNumber, title.trim(), content || ""]
    );

    await pool.query(
      "UPDATE stories SET updated_at = CURRENT_TIMESTAMP WHERE id = $1",
      [targetStoryId]
    );
    invalidateMobileCache();

    res.json(result.rows[0]);
  } catch (error) {
    console.error("CHAPTER CREATE ERROR:", error);
    res.status(500).json({ message: "Bölüm oluşturulamadı" });
  }
});

// En son eklenen bölümler (stories tablosuyla birleşik)
router.get("/latest", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         c.id,
         c.title AS chapter_title,
         c.content,
         c.created_at,
         s.id AS book_id,
         s.title AS book_title,
         COALESCE(s.category, s.genre, 'Kurgu') AS book_category,
         COALESCE(s.cover_url, s.cover_image) AS book_cover_url
       FROM chapters c
       JOIN stories s ON COALESCE(c.story_id, c.book_id) = s.id
       WHERE COALESCE(s.is_published, true) = true
       ORDER BY c.created_at DESC
       LIMIT 15`
    );
    res.json(result.rows);
  } catch (error) {
    console.error("LATEST CHAPTERS ERROR:", error);
    res.status(500).json({ message: "Son bölümler getirilemedi" });
  }
});

// Kitabın bölümlerini getir (hem Web hem Mobil bölümlerini eksiksiz döner)
router.get("/book/:book_id", async (req, res) => {
  try {
    const { book_id } = req.params;
    const result = await pool.query(
      `SELECT
         id,
         COALESCE(story_id, book_id) AS story_id,
         COALESCE(book_id, story_id) AS book_id,
         COALESCE(chapter_number, order_number, 1) AS chapter_number,
         COALESCE(order_number, chapter_number, 1) AS order_number,
         title,
         content,
         created_at,
         updated_at
       FROM chapters
       WHERE story_id = $1 OR book_id = $1
       ORDER BY COALESCE(chapter_number, order_number, 1) ASC`,
      [book_id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error("GET CHAPTERS ERROR:", error);
    res.status(500).json({ message: "Bölümler getirilemedi" });
  }
});

// Tekil bölüm getir
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT
         id,
         COALESCE(story_id, book_id) AS story_id,
         COALESCE(book_id, story_id) AS book_id,
         COALESCE(chapter_number, order_number, 1) AS chapter_number,
         COALESCE(order_number, chapter_number, 1) AS order_number,
         title,
         content,
         created_at,
         updated_at
       FROM chapters
       WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Bölüm bulunamadı" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error("GET CHAPTER ERROR:", error);
    res.status(500).json({ message: "Bölüm getirilemedi" });
  }
});

// Bölüm güncelle
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, order_number, chapter_number } = req.body;
    const nextOrder = order_number || chapter_number || null;

    const result = await pool.query(
      `UPDATE chapters
       SET title = COALESCE($1, title),
           content = COALESCE($2, content),
           order_number = COALESCE($3, order_number),
           chapter_number = COALESCE($3, chapter_number),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
         AND COALESCE(story_id, book_id) IN (SELECT id FROM stories WHERE author_id = $5)
       RETURNING
         id,
         COALESCE(story_id, book_id) AS story_id,
         COALESCE(book_id, story_id) AS book_id,
         COALESCE(chapter_number, order_number, 1) AS chapter_number,
         COALESCE(order_number, chapter_number, 1) AS order_number,
         title,
         content,
         created_at,
         updated_at`,
      [title?.trim() || null, content !== undefined ? content : null, nextOrder, id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Bölüm bulunamadı veya yetkiniz yok" });
    }
    invalidateMobileCache();
    res.json(result.rows[0]);
  } catch (error) {
    console.error("UPDATE CHAPTER ERROR:", error);
    res.status(500).json({ message: "Bölüm güncellenemedi" });
  }
});

// Bölüm sil
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `DELETE FROM chapters
       WHERE id = $1
         AND COALESCE(story_id, book_id) IN (SELECT id FROM stories WHERE author_id = $2)
       RETURNING id`,
      [id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Bölüm bulunamadı veya yetkiniz yok" });
    }
    invalidateMobileCache();
    res.json({ message: "Bölüm silindi" });
  } catch (error) {
    console.error("DELETE CHAPTER ERROR:", error);
    res.status(500).json({ message: "Bölüm silinemedi" });
  }
});

export default router;
