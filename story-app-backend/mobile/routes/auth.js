const express = require('express');
const crypto = require('crypto');
let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  bcrypt = require('bcryptjs');
}
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../services/emailService');

const router = express.Router();

// Role kolonu varlığını garantiye al
pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT \'user\';').catch(() => {});

function getAdminEmails() {
  return (process.env.ADMIN_EMAILS || 'admin@storyflow.com,sibel@storyflow.com,elif@storyflow.com')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim());
}

function resolveUserRole(userRecord) {
  if (userRecord.role === 'admin') return 'admin';
  if (userRecord.email && getAdminEmails().includes(userRecord.email.toLowerCase())) {
    return 'admin';
  }
  return 'user';
}

// 1. KAYIT OL (REGISTER)
router.post('/register', async (req, res) => {
  try {
    const { email, password, name, authorName } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({
        error: 'Lütfen geçerli bir e-posta adresi giriniz.',
        code: 'MISSING_EMAIL',
        field: 'email',
      });
    }

    if (!password) {
      return res.status(400).json({
        error: 'Lütfen hesabınız için bir şifre belirleyiniz.',
        code: 'MISSING_PASSWORD',
        field: 'password',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Şifreniz güvenlik için en az 6 karakter olmalıdır.',
        code: 'WEAK_PASSWORD',
        field: 'password',
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({
        error: 'Girdiğiniz e-posta adresi geçerli bir formatta değil (Örn: ad@ornek.com).',
        code: 'INVALID_EMAIL',
        field: 'email',
      });
    }

    // E-posta kullanımda mı kontrol et
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(400).json({
        error: 'Bu e-posta adresiyle zaten bir hesap mevcut. Lütfen giriş yapın veya farklı bir e-posta adresi deneyin.',
        code: 'EMAIL_IN_USE',
        field: 'email',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const finalAuthorName = authorName?.trim() || name?.trim() || 'Okur';
    const finalName = name?.trim() || finalAuthorName;

    const result = await pool.query(
      `INSERT INTO users (email, password_hash, password, name, author_name, username)
       VALUES ($1, $2, $2, $3, $4, $4)
       RETURNING id, email, name, author_name, avatar_url, bio, created_at;`,
      [cleanEmail, passwordHash, finalName, finalAuthorName]
    );

    const newUser = result.rows[0];
    const userRole = resolveUserRole(newUser);

    // JWT Token Üret
    const token = jwt.sign(
      { id: newUser.id, email: newUser.email, role: userRole, authorName: newUser.author_name },
      process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025',
      { expiresIn: '30d' }
    );

    res.status(201).json({
      message: 'Kayıt başarılı!',
      token,
      user: {
        id: newUser.id.toString(),
        email: newUser.email,
        name: newUser.name,
        authorName: newUser.author_name,
        avatarUrl: newUser.avatar_url,
        bio: newUser.bio,
        role: userRole,
      },
    });
  } catch (err) {
    console.error('Kayıt hatası:', err);
    res.status(500).json({ error: 'Kayıt işlemi sırasında sunucu hatası oluştu. Lütfen tekrar deneyin.' });
  }
});

// 2. GİRİŞ YAP (LOGIN)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({
        error: 'Lütfen e-posta adresinizi giriniz.',
        code: 'MISSING_EMAIL',
        field: 'email',
      });
    }

    if (!password) {
      return res.status(400).json({
        error: 'Lütfen şifrenizi giriniz.',
        code: 'MISSING_PASSWORD',
        field: 'password',
      });
    }

    const cleanEmail = email.toLowerCase().trim();

    const userResult = await pool.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({
        error: 'Bu e-posta adresiyle kayıtlı bir hesap bulunamadı. Lütfen e-posta adresinizi kontrol edin veya yeni bir hesap oluşturun.',
        code: 'EMAIL_NOT_FOUND',
        field: 'email',
      });
    }

    const user = userResult.rows[0];
    const storedHash = user.password_hash || user.password;
    const isMatch = storedHash ? await bcrypt.compare(password, storedHash) : false;
    if (!isMatch) {
      return res.status(401).json({
        error: 'Girdiğiniz şifre yanlış. Lütfen şifrenizi kontrol edip tekrar deneyin.',
        code: 'WRONG_PASSWORD',
        field: 'password',
      });
    }

    const userRole = resolveUserRole(user);

    // JWT Token Üret
    const token = jwt.sign(
      { id: user.id, email: user.email, role: userRole, authorName: user.author_name },
      process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025',
      { expiresIn: '30d' }
    );

    res.json({
      message: 'Giriş başarılı!',
      token,
      user: {
        id: user.id.toString(),
        email: user.email,
        name: user.name,
        authorName: user.author_name,
        avatarUrl: user.avatar_url,
        bio: user.bio,
        role: userRole,
      },
    });
  } catch (err) {
    console.error('Giriş hatası:', err);
    res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 2B. GOOGLE İLE GİRİŞ / KAYIT (GOOGLE OAUTH)
router.post('/google', async (req, res) => {
  try {
    const { idToken } = req.body;
    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({
        error: 'Google kimlik doğrulama bilgisi eksik.',
        code: 'MISSING_GOOGLE_TOKEN',
      });
    }

    // Google ID Token'ı resmi Google doğrulama servisi üzerinden doğrula
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );

    if (!verifyRes.ok) {
      return res.status(401).json({
        error: 'Google oturumu doğrulanamadı. Lütfen tekrar deneyin.',
        code: 'INVALID_GOOGLE_TOKEN',
      });
    }

    const payload = await verifyRes.json();
    const expectedClientId =
      process.env.GOOGLE_WEB_CLIENT_ID ||
      '568291689717-thhh2n10unp2ae9hi7v6gegbe3lcn9ig.apps.googleusercontent.com';
    if (payload.aud !== expectedClientId) {
      return res.status(401).json({
        error: 'Google istemci kimliği eşleşmedi.',
        code: 'GOOGLE_AUDIENCE_MISMATCH',
      });
    }

    const cleanEmail = (payload.email || '').toLowerCase().trim();
    const isEmailVerified =
      payload.email_verified === true || payload.email_verified === 'true';

    if (!cleanEmail || !isEmailVerified) {
      return res.status(400).json({
        error: 'Google hesabınıza ait doğrulanmış bir e-posta adresi bulunamadı.',
        code: 'UNVERIFIED_GOOGLE_EMAIL',
      });
    }

    // Google profilinden standart ad / yazar adı ve profil resmi çıkar
    const deriveDisplayName = () => {
      const rawName = (payload.name || '').trim();
      if (rawName && !rawName.includes('@')) return rawName;
      const prefix = cleanEmail.split('@')[0].replace(/[._\-]+/g, ' ');
      return (
        prefix
          .split(' ')
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ') || 'Okur'
      );
    };

    const googleDisplayName = deriveDisplayName();
    const googleAvatar = typeof payload.picture === 'string' ? payload.picture : null;

    // 1. E-posta ile mevcut kullanıcıyı kontrol et
    let userResult = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    let user;
    let isNewUser = false;

    if (userResult.rows.length > 0) {
      user = userResult.rows[0];
      // Kullanıcının profil fotoğrafı yoksa Google fotoğrafını ekle
      if (!user.avatar_url && googleAvatar) {
        const updated = await pool.query(
          'UPDATE users SET avatar_url = $1 WHERE id = $2 RETURNING *;',
          [googleAvatar, user.id]
        );
        user = updated.rows[0] || user;
      }
    } else {
      // 2. Yeni kullanıcı oluştur (Google adı otomatik atanır, profilinden değiştirebilir)
      isNewUser = true;
      const randomSecret = crypto.randomBytes(32).toString('hex');
      const passwordHash = await bcrypt.hash(randomSecret, 10);

      const inserted = await pool.query(
        `INSERT INTO users (email, password_hash, password, name, author_name, username, avatar_url)
         VALUES ($1, $2, $2, $3, $4, $4, $5)
         RETURNING id, email, name, author_name, avatar_url, bio, role, created_at;`,
        [cleanEmail, passwordHash, googleDisplayName, googleDisplayName, googleAvatar]
      );
      user = inserted.rows[0];
    }

    const userRole = resolveUserRole(user);
    const token = jwt.sign(
      { id: user.id, email: user.email, role: userRole, authorName: user.author_name },
      process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025',
      { expiresIn: '30d' }
    );

    res.status(isNewUser ? 201 : 200).json({
      message: isNewUser ? 'Google ile hesap oluşturuldu!' : 'Google ile giriş başarılı!',
      isNewUser,
      token,
      user: {
        id: user.id.toString(),
        email: user.email,
        name: user.name,
        authorName: user.author_name,
        avatarUrl: user.avatar_url,
        bio: user.bio,
        role: userRole,
      },
    });
  } catch (err) {
    console.error('Google ile giriş hatası:', err);
    res.status(500).json({ error: 'Google ile giriş sırasında sunucu hatası oluştu.' });
  }
});

// 3. MEVCUT KULLANICI PROFİLİ (ME)
router.get('/me', requireAuth, async (req, res) => {
  try {
    const userResult = await pool.query(
      `SELECT id, email, name, author_name, avatar_url, bio, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const user = userResult.rows[0];
    const userRole = resolveUserRole(user);

    // İstatistikler (Yazılan kitap sayısı, kaydedilenler, yorumlar)
    const [writtenRes, savedRes, commentsRes] = await Promise.all([
      pool.query('SELECT count(*) FROM stories WHERE author_id = $1', [req.user.id]),
      pool.query('SELECT count(*) FROM saved_books WHERE user_id = $1', [req.user.id]),
      pool.query('SELECT count(*) FROM comments WHERE user_id = $1', [req.user.id]),
    ]);

    res.json({
      user: {
        id: user.id.toString(),
        email: user.email,
        name: user.name,
        authorName: user.author_name,
        avatarUrl: user.avatar_url,
        bio: user.bio,
        role: userRole,
      },
      stats: {
        writtenBooksCount: parseInt(writtenRes.rows[0].count, 10),
        savedBooksCount: parseInt(savedRes.rows[0].count, 10),
        commentsCount: parseInt(commentsRes.rows[0].count, 10),
      },
    });
  } catch (err) {
    console.error('Profil getirme hatası:', err);
    res.status(500).json({ error: 'Sunucu hatası.' });
  }
});

// Tablo varlığını garantiye al
pool.query(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  );
`).catch(err => {
  console.error('password_resets tablosu kontrol hatası:', err.message);
});

// 4. ŞİFREMİ UNUTTUM - KOD OLUŞTUR (FORGOT PASSWORD)
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Lütfen e-posta adresinizi giriniz.' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Kullanıcı var mı kontrol et
    const userRes = await pool.query('SELECT id, name, author_name FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Bu e-posta adresiyle kayıtlı bir hesap bulunamadı.' });
    }

    // Kriptografik olarak güvenli 6 haneli doğrulama kodu üret
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 dakika geçerli

    // Varsa önceki istekleri temizle
    await pool.query('DELETE FROM password_resets WHERE email = $1', [cleanEmail]);

    // Yeni sıfırlama kodunu kaydet
    await pool.query(
      'INSERT INTO password_resets (email, code, expires_at) VALUES ($1, $2, $3)',
      [cleanEmail, code, expiresAt]
    );

    // Gerçek e-posta gönder (Brevo API)
    try {
      await sendPasswordResetEmail({
        toEmail: cleanEmail,
        toName: userRes.rows[0].author_name || userRes.rows[0].name,
        code,
      });
    } catch (mailErr) {
      console.error('Şifre sıfırlama mail gönderim hatası:', mailErr.message);
      await pool.query('DELETE FROM password_resets WHERE email = $1', [cleanEmail]).catch(() => {});
      return res.status(503).json({
        error: 'Doğrulama e-postası şu anda gönderilemedi. Lütfen birkaç dakika sonra tekrar deneyin.',
      });
    }

    res.json({
      message: '6 haneli doğrulama kodu e-posta adresinize gönderildi. Gelen kutunuzu ve spam klasörünü kontrol ediniz.',
      expiresInMinutes: 15,
    });
  } catch (err) {
    console.error('Şifremi unuttum hatası:', err);
    res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 5. ŞİFRE SIFIRLAMA KODUNU DOĞRULA (VERIFY CODE)
router.post('/verify-reset-code', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'E-posta ve doğrulama kodu gereklidir.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanCode = code.toString().trim();

    const result = await pool.query(
      'SELECT id FROM password_resets WHERE email = $1 AND code = $2 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [cleanEmail, cleanCode]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Doğrulama kodu geçersiz veya süresi dolmuş.' });
    }

    res.json({ message: 'Doğrulama başarılı.' });
  } catch (err) {
    console.error('Kod doğrulama hatası:', err);
    res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 6. YENİ ŞİFREYİ KAYDET (RESET PASSWORD)
router.post('/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'E-posta, doğrulama kodu ve yeni şifre gereklidir.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Yeni şifre en az 6 karakter olmalıdır.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanCode = code.toString().trim();

    // Kodu kontrol et
    const result = await pool.query(
      'SELECT id FROM password_resets WHERE email = $1 AND code = $2 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [cleanEmail, cleanCode]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Doğrulama kodu geçersiz veya süresi dolmuş. Lütfen tekrar kod isteyin.' });
    }

    // Yeni şifreyi hashle ve güncelle (web ve mobil ortak uyumluluk için her iki kolon da güncellenir)
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = $1, password = $1 WHERE LOWER(email) = $2', [passwordHash, cleanEmail]);

    // Kullanılan reset kodunu sil
    await pool.query('DELETE FROM password_resets WHERE email = $1', [cleanEmail]);

    res.json({ message: 'Şifreniz başarıyla sıfırlandı. Yeni şifrenizle giriş yapabilirsiniz.' });
  } catch (err) {
    console.error('Şifre sıfırlama hatası:', err);
    res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 7. E-POSTA DEĞİŞTİR (OTURUM AÇIK KULLANICI - MEVCUT ŞİFRE İLE DOĞRULAMA)
router.put('/change-email', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newEmail } = req.body;

    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'Lütfen mevcut şifrenizi giriniz.' });
    }

    if (!newEmail || !newEmail.trim()) {
      return res.status(400).json({ error: 'Lütfen yeni e-posta adresinizi giriniz.' });
    }

    const cleanEmail = newEmail.toLowerCase().trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: 'Lütfen geçerli bir e-posta adresi giriniz (Örn: ad@ornek.com).' });
    }

    const userResult = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const user = userResult.rows[0];
    const storedHash = user.password_hash || user.password;
    const isMatch = storedHash ? await bcrypt.compare(currentPassword, storedHash) : false;
    if (!isMatch) {
      return res.status(401).json({ error: 'Mevcut şifreniz yanlış.' });
    }

    if (cleanEmail === (user.email || '').toLowerCase().trim()) {
      return res.status(400).json({ error: 'Yeni e-posta adresi mevcut e-posta adresinizle aynı olamaz.' });
    }

    const existing = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2',
      [cleanEmail, userId]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Bu e-posta adresi başka bir hesap tarafından kullanılıyor.' });
    }

    const updateResult = await pool.query(
      `UPDATE users
       SET email = $1
       WHERE id = $2
       RETURNING id, email, name, author_name, avatar_url, bio, role;`,
      [cleanEmail, userId]
    );

    const updated = updateResult.rows[0];
    const userRole = resolveUserRole(updated);
    const token = jwt.sign(
      { id: updated.id, email: updated.email, role: userRole, authorName: updated.author_name },
      process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025',
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      message: 'E-posta adresiniz başarıyla güncellendi!',
      token,
      user: {
        id: updated.id.toString(),
        email: updated.email,
        name: updated.name,
        authorName: updated.author_name,
        avatarUrl: updated.avatar_url,
        bio: updated.bio,
        role: userRole,
      },
    });
  } catch (err) {
    console.error('E-posta değiştirme hatası:', err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Bu e-posta adresi başka bir hesap tarafından kullanılıyor.' });
    }
    res.status(500).json({ error: 'E-posta güncellenirken sunucu hatası oluştu.' });
  }
});

// 8. ŞİFRE DEĞİŞTİR (OTURUM AÇIK KULLANICI - MEVCUT ŞİFRE İLE DOĞRULAMA)
router.put('/change-password', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'Lütfen mevcut şifrenizi giriniz.' });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'Yeni şifreniz en az 6 karakter olmalıdır.' });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'Yeni şifreniz mevcut şifrenizle aynı olamaz.' });
    }

    const userResult = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const user = userResult.rows[0];
    const storedHash = user.password_hash || user.password;
    const isMatch = storedHash ? await bcrypt.compare(currentPassword, storedHash) : false;
    if (!isMatch) {
      return res.status(401).json({ error: 'Mevcut şifreniz yanlış.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password_hash = $1, password = $1 WHERE id = $2',
      [passwordHash, userId]
    );

    res.json({
      success: true,
      message: 'Şifreniz başarıyla güncellendi!',
    });
  } catch (err) {
    console.error('Şifre değiştirme hatası:', err);
    res.status(500).json({ error: 'Şifre güncellenirken sunucu hatası oluştu.' });
  }
});

module.exports = router;

