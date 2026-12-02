import express from "express";
import pool from "../db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const STRICT_PROFANITY_PATTERNS = [
  /\b(a[\s.*_-]*m[\s.*_-]*k|a[\s.*_-]*q|a[\s.*_-]*m[\s.*_-]*q)\b/i,
  /\b(o[\s.*_-]*r[\s.*_-]*o[\s.*_-]*s[\s.*_-]*p[\s.*_-]*u)[\w]*/i,
  /\borospu[\w]*/i,
  /\bp[iİ*]ç[\w]*/i,
  /\b(s[\s.*_-]*[iİ1*][\s.*_-]*k)(?:[iİe][a-z0-9]*)?\b/i,
  /\bsik(?:tir|ik|erim|eyim|tim|iş|eceğim|ici)[\w]*/i,
  /\byarr?ak[\w]*/i,
  /\b(g[\s.*_-]*ö[\s.*_-]*t)(?:ten|ü|e|ün|veren|oğlanı|oğlan)?\b/i,
  /\bgöt[\w]*/i,
  /\bamcık[\w]*/i,
  /\byavşak[\w]*/i,
  /\bpezevenk[\w]*/i,
  /\bkahpe[\w]*/i,
  /\bibne[\w]*/i,
  /\bgavat[\w]*/i,
  /\bpuşt[\w]*/i,
  /\bsürtük[\w]*/i,
  /\bfuck[\w]*/i,
  /\bbitch[\w]*/i,
  /\basshole[\w]*/i,
];

function isProfane(text) {
  if (!text) return false;
  const normalized = text.toLowerCase();
  return STRICT_PROFANITY_PATTERNS.some((pat) => pat.test(normalized));
}

// Yorum ekle (hem Web hem Mobil yorum alanlarını doldurur -> iki tarafta da anında görünür)
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { chapter_id, paragraph_index, username, content, text, parent_id } = req.body;
    const user_id = req.user.id;
    const commentText = (content || text || "").trim();

    if (!commentText) {
      return res.status(400).json({ message: "Yorum içeriği boş olamaz" });
    }

    if (isProfane(commentText)) {
      return res.status(400).json({
        message: "Yorumunuz topluluk kurallarına aykırı uygunsuz ifadeler içeriyor.",
      });
    }

    let authorName = username;
    if (!authorName) {
      const uRes = await pool.query(
        "SELECT COALESCE(author_name, username, name, 'Okur') AS display_name FROM users WHERE id = $1",
        [user_id]
      );
      authorName = uRes.rows[0]?.display_name || "Okur";
    }

    // Bölüm bilgisinden story_id ve chapter_number değerlerini çöz
    let storyId = null;
    let chapterNumber = 1;
    if (chapter_id) {
      const chRes = await pool.query(
        `SELECT COALESCE(story_id, book_id) AS story_id,
                COALESCE(chapter_number, order_number, 1) AS chapter_number
         FROM chapters WHERE id = $1`,
        [chapter_id]
      );
      if (chRes.rows.length > 0) {
        storyId = chRes.rows[0].story_id;
        chapterNumber = chRes.rows[0].chapter_number;
      }
    }

    const result = await pool.query(
      `INSERT INTO comments (
         user_id, story_id, chapter_number, chapter_id,
         paragraph_index, text, content, username, parent_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8)
       RETURNING
         id, user_id, story_id, chapter_number, chapter_id,
         COALESCE(paragraph_index, 0) AS paragraph_index,
         text,
         COALESCE(content, text) AS content,
         username,
         parent_id,
         created_at`,
      [
        user_id,
        storyId,
        chapterNumber,
        chapter_id || null,
        Number(paragraph_index) || 0,
        commentText,
        authorName,
        parent_id ? Number(parent_id) : null,
      ]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error("COMMENT CREATE ERROR:", err);
    res.status(500).json({ message: "Yorum eklenemedi: " + (err.message || "") });
  }
});

// Bölümün yorumlarını getir (hem Web'den hem Mobil'den yazılan yorumları eksiksiz getirir)
router.get("/chapter/:chapter_id", async (req, res) => {
  try {
    const { chapter_id } = req.params;

    const chRes = await pool.query(
      `SELECT COALESCE(story_id, book_id) AS story_id,
              COALESCE(chapter_number, order_number, 1) AS chapter_number
       FROM chapters WHERE id = $1`,
      [chapter_id]
    );

    let result;
    if (chRes.rows.length > 0 && chRes.rows[0].story_id) {
      const { story_id, chapter_number } = chRes.rows[0];
      result = await pool.query(
        `SELECT
           c.id,
           c.user_id,
           c.story_id,
           c.chapter_number,
           COALESCE(c.chapter_id, $1::int) AS chapter_id,
           COALESCE(c.paragraph_index, 0) AS paragraph_index,
           COALESCE(c.content, c.text) AS content,
           COALESCE(c.text, c.content) AS text,
           COALESCE(u.author_name, u.username, c.username, 'Okur') AS username,
           c.parent_id,
           c.created_at
         FROM comments c
         LEFT JOIN users u ON c.user_id = u.id
         WHERE c.chapter_id = $1
            OR (c.story_id = $2 AND c.chapter_number = $3)
         ORDER BY c.created_at ASC`,
        [chapter_id, story_id, chapter_number]
      );
    } else {
      result = await pool.query(
        `SELECT
           c.id,
           c.user_id,
           c.story_id,
           c.chapter_number,
           c.chapter_id,
           COALESCE(c.paragraph_index, 0) AS paragraph_index,
           COALESCE(c.content, c.text) AS content,
           COALESCE(c.text, c.content) AS text,
           COALESCE(u.author_name, u.username, c.username, 'Okur') AS username,
           c.parent_id,
           c.created_at
         FROM comments c
         LEFT JOIN users u ON c.user_id = u.id
         WHERE c.chapter_id = $1
         ORDER BY c.created_at ASC`,
        [chapter_id]
      );
    }

    res.json(result.rows);
  } catch (err) {
    console.error("GET COMMENTS ERROR:", err);
    res.status(500).json({ message: "Yorumlar getirilemedi" });
  }
});

// Yorum sil
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `DELETE FROM comments WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Yorum bulunamadı veya yetkiniz yok" });
    }
    res.json({ message: "Yorum silindi" });
  } catch (err) {
    console.error("DELETE COMMENT ERROR:", err);
    res.status(500).json({ message: "Yorum silinemedi" });
  }
});

export default router;
