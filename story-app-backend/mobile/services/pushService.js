// services/pushService.js
const pool = require('../db');

/**
 * Expo Push Token Formatı Doğrulama
 * Örn: ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx] veya ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]
 */
function isExpoPushToken(token) {
  return (
    typeof token === 'string' &&
    (((token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken[')) &&
      token.endsWith(']')) ||
      /^[a-z\d]{8}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{12}$/i.test(token))
  );
}

/**
 * Expo Push Bildirimlerini Gönderme (HTTP/2 REST API)
 * Expo'nun resmi push gateway'ine HTTP POST isteği gönderir.
 */
async function sendExpoPushNotifications(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { success: true, count: 0 };
  }

  // Yalnızca geçerli Expo token'larını filtrele
  const validMessages = messages.filter((m) => isExpoPushToken(m.to));
  if (validMessages.length === 0) {
    console.log('[PUSH] Gönderilecek geçerli Expo Push Token bulunamadı.');
    return { success: true, count: 0 };
  }

  // Expo Push API en fazla 100 mesajlık paketleri kabul eder
  const CHUNK_SIZE = 100;
  const chunks = [];
  for (let i = 0; i < validMessages.length; i += CHUNK_SIZE) {
    chunks.push(validMessages.slice(i, i + CHUNK_SIZE));
  }

  let sentCount = 0;
  for (const chunk of chunks) {
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });

      const result = await response.json();
      if (result.data) {
        sentCount += chunk.length;
        console.log(`[PUSH] ${chunk.length} cihaza Expo Push bildirimi başarıyla iletildi.`);
      } else if (result.errors) {
        console.error('[PUSH ERROR] Expo API hataları:', result.errors);
      }
    } catch (err) {
      console.error('[PUSH ERROR] Expo sunucusuna bağlanırken hata:', err);
    }
  }

  return { success: true, count: sentCount };
}

/**
 * Takip Edilen Kitap İçin Yeni Bölüm Yayınlandığında Bildirim Fırlat
 * 1. Kitabı kaydeden veya okuyan takipçileri bulur
 * 2. Onların Expo Push Token'larına kilitli ekranda görünen Remote Push Bildirimi yollar
 * 3. Ayrıca veritabanındaki "notifications" tablosuna uygulama içi bildirim olarak kaydeder
 */
async function notifyNewChapter({ storyId, storyTitle, chapterNumber, chapterTitle, authorId }) {
  try {
    // 1. Bu kitabı kütüphanesine ekleyen veya okumuş olan kullanıcıları bul (yazarın kendisi hariç)
    const followersRes = await pool.query(
      `SELECT DISTINCT u.id, u.email
       FROM users u
       LEFT JOIN saved_books sb ON sb.user_id = u.id AND sb.story_id = $1
       LEFT JOIN reading_history rh ON rh.user_id = u.id AND rh.story_id = $1
       WHERE (sb.id IS NOT NULL OR rh.id IS NOT NULL)
         AND ($2::int IS NULL OR u.id != $2::int);`,
      [storyId, authorId || null]
    );

    const followerUserIds = followersRes.rows.map((r) => r.id);
    if (followerUserIds.length === 0) {
      console.log(`[PUSH] "${storyTitle}" için takipçi bulunamadı.`);
      return;
    }

    const title = `Yeni Bölüm Geldi! 📖`;
    const body = `"${storyTitle}" - Bölüm ${chapterNumber}: ${chapterTitle || 'Yeni Bölüm'} yayında! Hemen oku.`;

    // 2. Uygulama İçi Bildirimleri notifications tablosuna ekle
    for (const userId of followerUserIds) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, message, story_id, chapter_number, is_read)
         VALUES ($1, 'NEW_CHAPTER', $2, $3, $4, $5, false)`,
        [userId, title, body, storyId, chapterNumber]
      );
    }

    // 3. Kullanıcıların aktif Expo Push Token'larını çek
    const tokensRes = await pool.query(
      `SELECT token 
       FROM user_push_tokens 
       WHERE user_id = ANY($1::int[])`,
      [followerUserIds]
    );

    const tokens = tokensRes.rows.map((r) => r.token);
    if (tokens.length === 0) {
      console.log(`[PUSH] ${followerUserIds.length} takipçi var fakat henüz kayıtlı Push Token yok.`);
      return;
    }

    // 4. Remote Push Bildirim paketini hazırla
    const messages = tokens.map((token) => ({
      to: token,
      sound: 'default',
      title,
      body,
      badge: 1,
      channelId: 'storyflow-chapters',
      data: {
        storyId: storyId.toString(),
        chapterNumber: Number(chapterNumber),
        type: 'NEW_CHAPTER',
        url: `/reader/${storyId}?chapter=${chapterNumber}`,
      },
    }));

    await sendExpoPushNotifications(messages);
  } catch (err) {
    console.error('[PUSH ERROR] notifyNewChapter hatası:', err);
  }
}

module.exports = {
  isExpoPushToken,
  sendExpoPushNotifications,
  notifyNewChapter,
};
