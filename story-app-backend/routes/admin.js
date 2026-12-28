import express from "express";
import jwt from "jsonwebtoken";
import pool from "../db.js";

const router = express.Router();

const getJwtSecret = () =>
  process.env.JWT_SECRET || "storyflow_super_secret_jwt_key_2025";

const getAdminEmails = () =>
  (process.env.ADMIN_EMAILS || "sibelcetin0033@gmail.com")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

async function requireAdminDb(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Yetkilendirme gerekli. Lütfen giriş yapın." });
  }

  const token = authHeader.split(" ")[1];
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        code: "TOKEN_EXPIRED",
        error: "Oturum süreniz dolmuş. Lütfen tekrar giriş yapın.",
      });
    }
    return res.status(401).json({ error: "Geçersiz veya süresi dolmuş oturum." });
  }

  try {
    const userRes = await pool.query(
      "SELECT id, email, role FROM users WHERE id = $1 LIMIT 1",
      [decoded.id]
    );
    const dbUser = userRes.rows[0];
    if (!dbUser) {
      return res.status(403).json({ error: "Bu alana erişim yetkiniz bulunmamaktadır." });
    }

    const adminEmails = getAdminEmails();
    const isRoleAdmin = String(dbUser.role || "").toLowerCase() === "admin";
    const isEmailAdmin =
      dbUser.email && adminEmails.includes(dbUser.email.toLowerCase().trim());

    if (!isRoleAdmin && !isEmailAdmin) {
      return res.status(403).json({ error: "Bu alana erişim yetkiniz bulunmamaktadır." });
    }

    req.user = { ...decoded, email: dbUser.email, role: dbUser.role };
    next();
  } catch (err) {
    console.error("ADMIN AUTH CHECK ERROR:", err);
    return res.status(500).json({ error: "Yetki kontrolü sırasında bir hata oluştu." });
  }
}

router.get("/overview", requireAdminDb, async (req, res) => {
  try {
    const safeQuery = async (label, sql, params = []) => {
      try {
        return await pool.query(sql, params);
      } catch (err) {
        console.warn(`[ADMIN OVERVIEW] ${label} query fallback:`, err.message);
        return { rows: [] };
      }
    };

    const [
      countsRes,
      activeReadersRes,
      weeklyAuthorsRes,
      readsRes,
      returningRes,
      dailySeriesRes,
      topStoriesRes,
      recentUsersRes,
      reportsRes,
    ] = await Promise.all([
      safeQuery(
        "counts",
        `SELECT
           (SELECT COUNT(*)::int FROM stories
            WHERE COALESCE(is_published, true) = true
              AND COALESCE(status, 'active') <> 'draft') AS published_stories,
           (SELECT COUNT(*)::int FROM chapters) AS total_chapters,
           (SELECT COUNT(*)::int FROM users) AS total_users,
           (SELECT COUNT(DISTINCT author_id)::int FROM stories
            WHERE COALESCE(is_published, true) = true
              AND COALESCE(status, 'active') <> 'draft'
              AND author_id IS NOT NULL) AS total_authors,
           (SELECT COUNT(*)::int FROM users
            WHERE (created_at AT TIME ZONE 'Europe/Istanbul')::date
                = (NOW() AT TIME ZONE 'Europe/Istanbul')::date) AS new_users_today,
           (SELECT COUNT(*)::int FROM users
            WHERE created_at >= NOW() - INTERVAL '7 days') AS new_users_7d,
           (SELECT COALESCE(SUM(GREATEST(COALESCE(read_count, 0), COALESCE(reads_count, 0))), 0)::int
            FROM stories) AS total_reads_all_time`
      ),
      safeQuery(
        "active_readers",
        `WITH reader_events AS (
           SELECT reader_key, created_at AS event_at
           FROM story_chapter_reads
           WHERE reader_key IS NOT NULL
           UNION ALL
           SELECT ('user:' || user_id::text) AS reader_key, updated_at AS event_at
           FROM reading_history
           WHERE user_id IS NOT NULL
         )
         SELECT
           COUNT(DISTINCT reader_key) FILTER (WHERE event_at >= NOW() - INTERVAL '7 days')::int AS active_readers_7d,
           COUNT(DISTINCT reader_key) FILTER (WHERE event_at >= NOW() - INTERVAL '30 days')::int AS active_readers_30d
         FROM reader_events`
      ),
      safeQuery(
        "weekly_authors",
        `SELECT COUNT(DISTINCT author_id)::int AS weekly_active_authors
         FROM (
           SELECT author_id FROM stories
           WHERE author_id IS NOT NULL
             AND (created_at >= NOW() - INTERVAL '7 days' OR updated_at >= NOW() - INTERVAL '7 days')
           UNION
           SELECT s.author_id FROM chapters c
           JOIN stories s ON s.id = c.story_id
           WHERE s.author_id IS NOT NULL
             AND (c.created_at >= NOW() - INTERVAL '7 days' OR c.updated_at >= NOW() - INTERVAL '7 days')
           UNION
           SELECT board_owner_id::int AS author_id FROM author_board_posts
           WHERE board_owner_id IS NOT NULL
             AND author_id = board_owner_id
             AND created_at >= NOW() - INTERVAL '7 days'
         ) active_a`
      ),
      safeQuery(
        "reads",
        `SELECT
           COUNT(*) FILTER (
             WHERE (created_at AT TIME ZONE 'Europe/Istanbul')::date
                 = (NOW() AT TIME ZONE 'Europe/Istanbul')::date
           )::int AS daily_reads_today,
           COUNT(*) FILTER (
             WHERE created_at >= NOW() - INTERVAL '7 days'
           )::int AS reads_7d
         FROM story_chapter_reads`
      ),
      safeQuery(
        "returning_readers",
        `WITH per_reader AS (
           SELECT
             reader_key,
             COUNT(DISTINCT (created_at AT TIME ZONE 'Europe/Istanbul')::date) AS active_days,
             COUNT(DISTINCT (created_at AT TIME ZONE 'Europe/Istanbul')::date) FILTER (
               WHERE created_at >= NOW() - INTERVAL '30 days'
             ) AS active_days_30d
           FROM story_chapter_reads
           WHERE reader_key IS NOT NULL
           GROUP BY reader_key
         )
         SELECT
           COUNT(*) FILTER (WHERE active_days >= 2)::int AS returning_readers,
           COUNT(*) FILTER (WHERE active_days_30d >= 2)::int AS returning_readers_30d
         FROM per_reader`
      ),
      safeQuery(
        "daily_series",
        `WITH days AS (
           SELECT generate_series(
             (NOW() AT TIME ZONE 'Europe/Istanbul')::date - INTERVAL '13 days',
             (NOW() AT TIME ZONE 'Europe/Istanbul')::date,
             '1 day'
           )::date AS day
         ),
         u_daily AS (
           SELECT (created_at AT TIME ZONE 'Europe/Istanbul')::date AS day, COUNT(*)::int AS cnt
           FROM users
           WHERE created_at >= NOW() - INTERVAL '15 days'
           GROUP BY 1
         ),
         r_daily AS (
           SELECT (created_at AT TIME ZONE 'Europe/Istanbul')::date AS day, COUNT(*)::int AS cnt
           FROM story_chapter_reads
           WHERE created_at >= NOW() - INTERVAL '15 days'
           GROUP BY 1
         )
         SELECT
           to_char(d.day, 'YYYY-MM-DD') AS date,
           COALESCE(u.cnt, 0)::int AS new_users,
           COALESCE(r.cnt, 0)::int AS reads
         FROM days d
         LEFT JOIN u_daily u ON u.day = d.day
         LEFT JOIN r_daily r ON r.day = d.day
         ORDER BY d.day ASC`
      ),
      safeQuery(
        "top_stories",
        `SELECT
           s.id,
           s.title,
           COALESCE(NULLIF(u.author_name, ''), NULLIF(u.username, ''), NULLIF(s.author_name, ''), 'Scribe Yazarı') AS author_name,
           COALESCE(NULLIF(s.category, ''), NULLIF(s.genre, ''), 'Genel') AS category,
           (SELECT COUNT(*)::int FROM chapters c WHERE c.story_id = s.id OR c.book_id = s.id) AS chapter_count,
           GREATEST(COALESCE(s.read_count, 0), COALESCE(s.reads_count, 0))::int AS reads,
           (SELECT COUNT(*)::int FROM likes l WHERE l.story_id = s.id) AS likes,
           (SELECT COUNT(*)::int FROM comments cm WHERE cm.story_id = s.id) AS comments,
           (SELECT COUNT(*)::int FROM saved_books sb WHERE sb.story_id = s.id) AS saves,
           s.created_at
         FROM stories s
         LEFT JOIN users u ON s.author_id = u.id
         WHERE COALESCE(s.is_published, true) = true
           AND COALESCE(s.status, 'active') <> 'draft'
         ORDER BY reads DESC, chapter_count DESC, s.id DESC
         LIMIT 10`
      ),
      safeQuery(
        "recent_users",
        `SELECT
           u.id,
           COALESCE(NULLIF(u.author_name, ''), NULLIF(u.username, ''), NULLIF(u.name, ''), 'Okur') AS display_name,
           u.email,
           COALESCE(u.role, 'user') AS role,
           (SELECT COUNT(*)::int FROM stories s
            WHERE s.author_id = u.id
              AND COALESCE(s.is_published, true) = true
              AND COALESCE(s.status, 'active') <> 'draft') AS book_count,
           u.created_at
         FROM users u
         ORDER BY u.created_at DESC NULLS LAST, u.id DESC
         LIMIT 15`
      ),
      safeQuery(
        "reports",
        `SELECT
           id,
           reporter_id AS "reporterId",
           reporter_email AS "reporterEmail",
           target_type AS "targetType",
           target_id AS "targetId",
           target_title AS "targetTitle",
           reason,
           details,
           status,
           action_taken AS "actionTaken",
           created_at AS "createdAt",
           resolved_at AS "resolvedAt"
         FROM reports
         ORDER BY created_at DESC NULLS LAST, id DESC
         LIMIT 25`
      ),
    ]);

    const counts = countsRes.rows[0] || {};
    const active = activeReadersRes.rows[0] || {};
    const weeklyAuthors = weeklyAuthorsRes.rows[0] || {};
    const reads = readsRes.rows[0] || {};
    const returning = returningRes.rows[0] || {};
    const reports = reportsRes.rows || [];
    const pendingReportsCount = reports.filter(
      (r) => String(r.status || "pending").toLowerCase() === "pending"
    ).length;

    res.json({
      generatedAt: new Date().toISOString(),
      metrics: {
        activeReaders7d: active.active_readers_7d || 0,
        activeReaders30d: active.active_readers_30d || 0,
        publishedStories: counts.published_stories || 0,
        totalChapters: counts.total_chapters || 0,
        totalUsers: counts.total_users || 0,
        totalAuthors: counts.total_authors || 0,
        newUsersToday: counts.new_users_today || 0,
        newUsers7d: counts.new_users_7d || 0,
        weeklyActiveAuthors: weeklyAuthors.weekly_active_authors || 0,
        dailyReadsToday: reads.daily_reads_today || 0,
        reads7d: reads.reads_7d || 0,
        totalReadsAllTime: counts.total_reads_all_time || 0,
        returningReaders: returning.returning_readers || 0,
        returningReaders30d: returning.returning_readers_30d || 0,
        pendingReportsCount,
      },
      dailySeries: dailySeriesRes.rows || [],
      topStories: topStoriesRes.rows || [],
      recentUsers: recentUsersRes.rows || [],
      reports,
    });
  } catch (err) {
    console.error("ADMIN OVERVIEW ERROR:", err);
    res.status(500).json({ error: "Yönetici verileri yüklenemedi." });
  }
});

router.put("/reports/:id", requireAdminDb, async (req, res) => {
  try {
    const reportId = parseInt(req.params.id, 10);
    if (!Number.isFinite(reportId)) {
      return res.status(400).json({ error: "Geçersiz şikayet kimliği." });
    }

    const allowedStatuses = ["pending", "resolved", "dismissed"];
    const status = String(req.body.status || "").toLowerCase().trim();
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "Geçersiz durum değeri." });
    }

    const actionTaken = req.body.actionTaken ? String(req.body.actionTaken).trim() : null;

    const result = await pool.query(
      `UPDATE reports
       SET status = $1,
           action_taken = COALESCE($2, action_taken),
           resolved_at = CASE WHEN $1 = 'pending' THEN NULL ELSE NOW() END
       WHERE id = $3
       RETURNING
         id,
         reporter_id AS "reporterId",
         reporter_email AS "reporterEmail",
         target_type AS "targetType",
         target_id AS "targetId",
         target_title AS "targetTitle",
         reason,
         details,
         status,
         action_taken AS "actionTaken",
         created_at AS "createdAt",
         resolved_at AS "resolvedAt"`,
      [status, actionTaken, reportId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Şikayet bulunamadı." });
    }

    res.json({ report: result.rows[0] });
  } catch (err) {
    console.error("ADMIN UPDATE REPORT ERROR:", err);
    res.status(500).json({ error: "Şikayet güncellenemedi." });
  }
});

export default router;
