import express from "express";
import pool from "../db.js";

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    let queryText = `
      SELECT id, COALESCE(author_name, username, name, 'Yazar') AS username, avatar_url
      FROM users
      ORDER BY COALESCE(author_name, username, name, 'Yazar') ASC
    `;
    if (req.query.has_book === "true") {
      queryText = `
        SELECT u.id,
               COALESCE(u.author_name, u.username, u.name, 'Yazar') AS username,
               u.avatar_url,
               COUNT(s.id)::int AS book_count
        FROM users u
        JOIN stories s ON u.id = s.author_id
        WHERE COALESCE(s.is_published, true) = true
        GROUP BY u.id, u.author_name, u.username, u.name, u.avatar_url
        ORDER BY book_count DESC, username ASC
      `;
    }
    const result = await pool.query(queryText);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT id, COALESCE(author_name, username, name, 'Yazar') AS username, avatar_url, bio
       FROM users WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
