const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { checkProfanity } = require('../utils/contentFilter');
const { sendExpoPushNotifications } = require('../services/pushService');

const router = express.Router();

// Ortak Duyuru Panosu & Beğeni tablolarını garantiye al (Web + Mobil ortak)
pool
  .query(`
    CREATE TABLE IF NOT EXISTS author_board_posts (
      id SERIAL PRIMARY KEY,
      board_owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES author_board_posts(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      is_announcement BOOLEAN DEFAULT false,
      is_pinned BOOLEAN DEFAULT false,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_board_owner ON author_board_posts(board_owner_id);
    CREATE INDEX IF NOT EXISTS idx_board_parent ON author_board_posts(parent_id);

    CREATE TABLE IF NOT EXISTS author_board_likes (
      id SERIAL PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES author_board_posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(post_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_board_likes_post ON author_board_likes(post_id);
  `)
  .catch((err) => console.error('[BOARD] Tablo oluşturma hatası:', err.message));

// Hem sayısal ID hem de kullanıcı/yazar adı çözümle
async function resolveOwnerId(rawIdentifier) {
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
        OR LOWER(COALESCE(email, '')) = LOWER($1)
     LIMIT 1`,
    [cleaned]
  );
  return uRes.rows[0]?.id || null;
}

async function sendBoardNotifications({ userIds, type, title, message, boardOwnerId, postId }) {
  const uniqueIds = Array.from(new Set(userIds.filter((uid) => Number.isInteger(Number(uid)) && Number(uid) > 0).map(Number)));
  if (uniqueIds.length === 0) return;

  try {
    for (const uid of uniqueIds) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, message, is_read)
         VALUES ($1, $2, $3, $4, false)`,
        [uid, type, title, message]
      );
    }

    const tokensRes = await pool.query(
      `SELECT token FROM user_push_tokens WHERE user_id = ANY($1::int[])`,
      [uniqueIds]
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
          type,
          boardOwnerId: String(boardOwnerId),
          postId: String(postId),
          url: `/user/${boardOwnerId}`,
        },
      }));
      await sendExpoPushNotifications(pushMessages);
    }
  } catch (err) {
    console.warn('[BOARD NOTIF] Bildirim gönderilemedi:', err.message);
  }
}

// 1. PANODAKİ TÜM GÖNDERİLERİ VE YANITLARI GETİR
router.get('/:ownerId', optionalAuth, async (req, res) => {
  try {
    const ownerId = await resolveOwnerId(req.params.ownerId);
    if (!ownerId) {
      return res.json([]);
    }

    const viewerId = req.user?.id ? Number(req.user.id) : null;

    const postsRes = await pool.query(
      `SELECT
         p.id,
         p.board_owner_id,
         p.author_id,
         p.parent_id,
         p.content,
         p.is_announcement,
         p.is_pinned,
         p.created_at,
         COALESCE(u.author_name, u.username, u.name, 'Okur') AS author_name,
         u.avatar_url AS author_avatar,
         (SELECT COUNT(*)::int FROM author_board_likes l WHERE l.post_id = p.id) AS likes_count,
         ${viewerId ? 'EXISTS(SELECT 1 FROM author_board_likes l WHERE l.post_id = p.id AND l.user_id = $2)' : 'false'} AS is_liked
       FROM author_board_posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.board_owner_id = $1
       ORDER BY p.is_pinned DESC, p.created_at DESC`,
      viewerId ? [ownerId, viewerId] : [ownerId]
    );

    const roots = [];
    const replyMap = new Map();

    for (const row of postsRes.rows) {
      const formatted = {
        id: row.id,
        board_owner_id: row.board_owner_id,
        author_id: row.author_id,
        parent_id: row.parent_id,
        content: row.content,
        is_announcement: Boolean(row.is_announcement),
        is_pinned: Boolean(row.is_pinned),
        created_at: row.created_at,
        author_name: row.author_name,
        author_avatar: row.author_avatar || null,
        likes_count: Number(row.likes_count) || 0,
        is_liked: Boolean(row.is_liked),
      };

      if (row.parent_id) {
        if (!replyMap.has(row.parent_id)) replyMap.set(row.parent_id, []);
        replyMap.get(row.parent_id).push(formatted);
      } else {
        roots.push({ ...formatted, replies: [] });
      }
    }

    for (const root of roots) {
      const list = replyMap.get(root.id) || [];
      list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      root.replies = list;
    }

    res.json(roots);
  } catch (err) {
    console.error('[BOARD GET] Hata:', err);
    res.status(500).json({ error: 'Duyuru panosu yüklenemedi.' });
  }
});

// 2. YENİ DUYURU, OKUR MESAJI VEYA YANIT EKLE
router.post('/:ownerId', requireAuth, async (req, res) => {
  try {
    const ownerId = await resolveOwnerId(req.params.ownerId);
    if (!ownerId) {
      return res.status(404).json({ error: 'Pano sahibi bulunamadı.' });
    }

    const senderId = Number(req.user.id);
    const rawContent = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const parentIdRaw = req.body?.parentId ? parseInt(req.body.parentId, 10) : null;

    if (!rawContent) {
      return res.status(400).json({ error: 'Mesaj boş bırakılamaz.' });
    }
    if (rawContent.length > 1000) {
      return res.status(400).json({ error: 'Mesaj en fazla 1000 karakter olabilir.' });
    }

    const filterCheck = checkProfanity(rawContent);
    if (!filterCheck.isClean) {
      return res.status(400).json({
        code: 'PROFANITY_DETECTED',
        error: filterCheck.message || 'Mesajınız topluluk kurallarına aykırı ifadeler içeriyor.',
      });
    }

    let parentPost = null;
    if (parentIdRaw && Number.isInteger(parentIdRaw) && parentIdRaw > 0) {
      const pRes = await pool.query(
        'SELECT id, author_id, board_owner_id, parent_id FROM author_board_posts WHERE id = $1 LIMIT 1',
        [parentIdRaw]
      );
      if (pRes.rows.length === 0 || Number(pRes.rows[0].board_owner_id) !== Number(ownerId) || pRes.rows[0].parent_id !== null) {
        return res.status(400).json({ error: 'Yanıtlanacak gönderi bulunamadı.' });
      }
      parentPost = pRes.rows[0];
    }

    const isAnnouncement = !parentPost && senderId === Number(ownerId);

    const insertRes = await pool.query(
      `INSERT INTO author_board_posts (board_owner_id, author_id, parent_id, content, is_announcement, is_pinned)
       VALUES ($1, $2, $3, $4, $5, false)
       RETURNING id, board_owner_id, author_id, parent_id, content, is_announcement, is_pinned, created_at`,
      [ownerId, senderId, parentPost ? parentPost.id : null, rawContent, isAnnouncement]
    );
    const created = insertRes.rows[0];

    const senderRes = await pool.query(
      `SELECT COALESCE(author_name, username, name, 'Okur') AS display_name, avatar_url
       FROM users WHERE id = $1 LIMIT 1`,
      [senderId]
    );
    const senderName = senderRes.rows[0]?.display_name || 'Okur';
    const senderAvatar = senderRes.rows[0]?.avatar_url || null;

    const snippet = rawContent.length > 80 ? `${rawContent.slice(0, 80)}...` : rawContent;

    // Bildirimleri arka planda tetikle (yanıtı geciktirmesin)
    if (isAnnouncement) {
      pool
        .query('SELECT follower_id FROM follows WHERE following_id = $1 AND follower_id != $1', [ownerId])
        .then((fRes) => {
          const followerIds = fRes.rows.map((r) => r.follower_id);
          if (followerIds.length > 0) {
            return sendBoardNotifications({
              userIds: followerIds,
              type: 'ANNOUNCEMENT',
              title: 'Yeni Yazar Duyurusu',
              message: `${senderName} panosunda yeni bir duyuru paylaştı: "${snippet}"`,
              boardOwnerId: ownerId,
              postId: created.id,
            });
          }
          return null;
        })
        .catch((err) => console.warn('[BOARD NOTIF] Takipçi sorgu hatası:', err.message));
    } else if (!parentPost && senderId !== Number(ownerId)) {
      sendBoardNotifications({
        userIds: [ownerId],
        type: 'SYSTEM',
        title: 'Panona Yeni Mesaj',
        message: `${senderName} panona yazdı: "${snippet}"`,
        boardOwnerId: ownerId,
        postId: created.id,
      }).catch(() => {});
    } else if (parentPost) {
      const recipients = [];
      if (Number(parentPost.author_id) !== senderId) {
        recipients.push(parentPost.author_id);
      }
      if (Number(ownerId) !== senderId && Number(ownerId) !== Number(parentPost.author_id)) {
        recipients.push(ownerId);
      }
      if (recipients.length > 0) {
        sendBoardNotifications({
          userIds: recipients,
          type: 'SYSTEM',
          title: 'Duyuru Panosunda Yeni Yanıt',
          message: `${senderName} yanıtladı: "${snippet}"`,
          boardOwnerId: ownerId,
          postId: created.id,
        }).catch(() => {});
      }
    }

    res.status(201).json({
      ...created,
      is_announcement: Boolean(created.is_announcement),
      is_pinned: Boolean(created.is_pinned),
      author_name: senderName,
      author_avatar: senderAvatar,
      likes_count: 0,
      is_liked: false,
      replies: [],
    });
  } catch (err) {
    console.error('[BOARD POST] Hata:', err);
    res.status(500).json({ error: 'Mesaj paylaşılamadı.' });
  }
});

// 3. BEĞEN / BEĞENİYİ KALDIR (KALP)
router.post('/post/:postId/like', requireAuth, async (req, res) => {
  try {
    const postId = parseInt(req.params.postId, 10);
    const userId = Number(req.user.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Geçersiz gönderi.' });
    }

    const exists = await pool.query(
      'SELECT id FROM author_board_likes WHERE post_id = $1 AND user_id = $2 LIMIT 1',
      [postId, userId]
    );

    let isLiked = false;
    if (exists.rows.length > 0) {
      await pool.query('DELETE FROM author_board_likes WHERE post_id = $1 AND user_id = $2', [postId, userId]);
      isLiked = false;
    } else {
      await pool.query(
        'INSERT INTO author_board_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT (post_id, user_id) DO NOTHING',
        [postId, userId]
      );
      isLiked = true;
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM author_board_likes WHERE post_id = $1',
      [postId]
    );

    res.json({
      is_liked: isLiked,
      likes_count: countRes.rows[0]?.cnt || 0,
    });
  } catch (err) {
    console.error('[BOARD LIKE] Hata:', err);
    res.status(500).json({ error: 'Beğeni güncellenemedi.' });
  }
});

// 4. SABİTLE / SABİTLEMEYİ KALDIR (YALNIZCA PANO SAHİBİ)
router.put('/post/:postId/pin', requireAuth, async (req, res) => {
  try {
    const postId = parseInt(req.params.postId, 10);
    const userId = Number(req.user.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Geçersiz gönderi.' });
    }

    const pRes = await pool.query(
      'SELECT id, board_owner_id, parent_id, is_pinned FROM author_board_posts WHERE id = $1 LIMIT 1',
      [postId]
    );
    if (pRes.rows.length === 0) {
      return res.status(404).json({ error: 'Gönderi bulunamadı.' });
    }
    const post = pRes.rows[0];
    if (Number(post.board_owner_id) !== userId) {
      return res.status(403).json({ error: 'Yalnızca pano sahibi duyuru sabitleyebilir.' });
    }
    if (post.parent_id !== null) {
      return res.status(400).json({ error: 'Yalnızca ana gönderiler sabitlenebilir.' });
    }

    const nextPinned = !post.is_pinned;
    if (nextPinned) {
      await pool.query(
        'UPDATE author_board_posts SET is_pinned = false WHERE board_owner_id = $1 AND parent_id IS NULL',
        [post.board_owner_id]
      );
    }

    await pool.query('UPDATE author_board_posts SET is_pinned = $1 WHERE id = $2', [nextPinned, postId]);
    res.json({ is_pinned: nextPinned });
  } catch (err) {
    console.error('[BOARD PIN] Hata:', err);
    res.status(500).json({ error: 'Sabitleme işlemi başarısız oldu.' });
  }
});

// 5. SİL (GÖNDERİ SAHİBİ VEYA PANO SAHİBİ)
router.delete('/post/:postId', requireAuth, async (req, res) => {
  try {
    const postId = parseInt(req.params.postId, 10);
    const userId = Number(req.user.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Geçersiz gönderi.' });
    }

    const pRes = await pool.query(
      'SELECT id, author_id, board_owner_id FROM author_board_posts WHERE id = $1 LIMIT 1',
      [postId]
    );
    if (pRes.rows.length === 0) {
      return res.status(404).json({ error: 'Gönderi bulunamadı.' });
    }
    const post = pRes.rows[0];
    if (Number(post.author_id) !== userId && Number(post.board_owner_id) !== userId) {
      return res.status(403).json({ error: 'Bu mesajı silme yetkiniz yok.' });
    }

    await pool.query('DELETE FROM author_board_posts WHERE id = $1', [postId]);
    res.json({ success: true });
  } catch (err) {
    console.error('[BOARD DELETE] Hata:', err);
    res.status(500).json({ error: 'Gönderi silinemedi.' });
  }
});

module.exports = router;
