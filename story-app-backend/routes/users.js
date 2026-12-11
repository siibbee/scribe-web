import express from "express";
import jwt from "jsonwebtoken";
import pool from "../db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Ortak follows tablosunun varlığını garantiye al (Web + Mobil aynı tabloyu kullanır)
pool
  .query(`
    CREATE TABLE IF NOT EXISTS follows (
      id SERIAL PRIMARY KEY,
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(follower_id, following_id)
    );
    CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
    CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);
  `)
  .catch((err) => console.error("follows table ensure error:", err.message));

function getOptionalUserId(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  try {
    const decoded = jwt.verify(
      authHeader.split(" ")[1],
      process.env.JWT_SECRET || "storyflow_super_secret_jwt_key_2025"
    );
    const id = parseInt(decoded?.id, 10);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

router.get("/", async (req, res, next) => {
  try {
    let queryText = `
      SELECT id,
             COALESCE(author_name, username, name, 'Yazar') AS username,
             avatar_url,
             (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = users.id) AS followers_count
      FROM users
      ORDER BY COALESCE(author_name, username, name, 'Yazar') ASC
    `;
    if (req.query.has_book === "true") {
      queryText = `
        SELECT u.id,
               COALESCE(u.author_name, u.username, u.name, 'Yazar') AS username,
               u.avatar_url,
               COUNT(s.id)::int AS book_count,
               (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count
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

// Kullanıcının takipçileri
router.get("/:id/followers", async (req, res, next) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ message: "Geçersiz kullanıcı ID." });
    }
    const viewerId = getOptionalUserId(req);

    const result = await pool.query(
      `SELECT u.id,
              COALESCE(u.author_name, u.username, u.name, 'Yazar') AS username,
              u.avatar_url,
              u.bio,
              (SELECT COUNT(*)::int FROM stories s WHERE s.author_id = u.id AND COALESCE(s.is_published, true) = true) AS book_count,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.following_id = u.id) AS followers_count,
              ${viewerId ? `EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = $2 AND f3.following_id = u.id)` : "false"} AS is_following,
              f.created_at AS followed_at
       FROM follows f
       JOIN users u ON f.follower_id = u.id
       WHERE f.following_id = $1
       ORDER BY f.created_at DESC`,
      viewerId ? [targetId, viewerId] : [targetId]
    );

    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// Kullanıcının takip ettikleri
router.get("/:id/following", async (req, res, next) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ message: "Geçersiz kullanıcı ID." });
    }
    const viewerId = getOptionalUserId(req);

    const result = await pool.query(
      `SELECT u.id,
              COALESCE(u.author_name, u.username, u.name, 'Yazar') AS username,
              u.avatar_url,
              u.bio,
              (SELECT COUNT(*)::int FROM stories s WHERE s.author_id = u.id AND COALESCE(s.is_published, true) = true) AS book_count,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.following_id = u.id) AS followers_count,
              ${viewerId ? `EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = $2 AND f3.following_id = u.id)` : "false"} AS is_following,
              f.created_at AS followed_at
       FROM follows f
       JOIN users u ON f.following_id = u.id
       WHERE f.follower_id = $1
       ORDER BY f.created_at DESC`,
      viewerId ? [targetId, viewerId] : [targetId]
    );

    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// Takip Et / Takibi Bırak (Toggle — Mobil ile ortak follows tablosu ve bildirim)
router.post("/:id/follow", authMiddleware, async (req, res, next) => {
  try {
    const followerId = parseInt(req.user.id, 10);
    const targetUserId = parseInt(req.params.id, 10);

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ message: "Geçersiz kullanıcı ID." });
    }
    if (followerId === targetUserId) {
      return res.status(400).json({ message: "Kendinizi takip edemezsiniz." });
    }

    const userExists = await pool.query("SELECT id FROM users WHERE id = $1", [targetUserId]);
    if (userExists.rows.length === 0) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const existing = await pool.query(
      "SELECT id FROM follows WHERE follower_id = $1 AND following_id = $2",
      [followerId, targetUserId]
    );

    let isFollowing = false;
    if (existing.rows.length > 0) {
      await pool.query(
        "DELETE FROM follows WHERE follower_id = $1 AND following_id = $2",
        [followerId, targetUserId]
      );
      isFollowing = false;
    } else {
      await pool.query(
        "INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT (follower_id, following_id) DO NOTHING",
        [followerId, targetUserId]
      );
      isFollowing = true;

      // Takip edilen yazara bildirim oluştur (Mobil uygulamada da anında görünür)
      try {
        const followerRes = await pool.query(
          "SELECT COALESCE(author_name, username, name, 'Bir okur') AS display_name FROM users WHERE id = $1",
          [followerId]
        );
        const followerName = followerRes.rows[0]?.display_name || "Bir okur";
        await pool.query(
          `INSERT INTO notifications (user_id, type, title, message, is_read)
           VALUES ($1, 'SYSTEM', $2, $3, false)`,
          [
            targetUserId,
            "Yeni Takipçi! ✨",
            `${followerName} seni Scribe'da takip etmeye başladı.`,
          ]
        );
      } catch (notifErr) {
        console.warn("Takip bildirimi oluşturulamadı:", notifErr.message);
      }
    }

    const [followersRes, followingRes] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS cnt FROM follows WHERE following_id = $1", [targetUserId]),
      pool.query("SELECT COUNT(*)::int AS cnt FROM follows WHERE follower_id = $1", [followerId]),
    ]);

    res.json({
      success: true,
      is_following: isFollowing,
      followers_count: followersRes.rows[0]?.cnt || 0,
      following_count: followingRes.rows[0]?.cnt || 0,
      message: isFollowing ? "Yazar takip ediliyor." : "Takip bırakıldı.",
    });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ message: "Geçersiz kullanıcı ID." });
    }
    const viewerId = getOptionalUserId(req);

    const result = await pool.query(
      `SELECT u.id,
              COALESCE(u.author_name, u.username, u.name, 'Yazar') AS username,
              u.avatar_url,
              u.bio,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count,
              ${viewerId ? `EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $2 AND f.following_id = u.id)` : "false"} AS is_following
       FROM users u
       WHERE u.id = $1`,
      viewerId ? [targetId, viewerId] : [targetId]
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
