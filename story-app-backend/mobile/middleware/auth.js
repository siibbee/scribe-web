const jwt = require('jsonwebtoken');
const pool = require('../db');

// Zorunlu Giriş Middleware'i
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Yetkilendirme gerekli. Lütfen giriş yapın.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025');
    req.user = decoded; // { id, email, role, authorName }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Geçersiz veya süresi dolmuş oturum.' });
  }
}

// İsteğe Bağlı Giriş Middleware'i
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025');
      req.user = decoded;
    } catch (err) {
      req.user = null;
    }
  } else {
    req.user = null;
  }
  next();
}

// Yalnızca Admin (Yönetici) Yetkisi Kontrolü
async function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Yetkilendirme gerekli. Lütfen giriş yapın.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025');
    req.user = decoded;

    // Güncel rol ve e-postayı veritabanından doğrula
    const userRes = await pool.query('SELECT id, email, role FROM users WHERE id = $1 LIMIT 1', [decoded.id]);
    const dbUser = userRes.rows[0];
    if (!dbUser) {
      return res.status(403).json({ error: 'Bu alana erişim yetkiniz bulunmamaktadır.' });
    }

    // Admin e-postaları veya role kontrolü
    const adminEmails = (process.env.ADMIN_EMAILS || 'sibelcetin0033@gmail.com')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const effectiveEmail = (dbUser.email || req.user.email || '').toLowerCase().trim();
    const isEmailAdmin = effectiveEmail && adminEmails.includes(effectiveEmail);
    const isRoleAdmin = String(dbUser.role || '').toLowerCase() === 'admin';

    if (!isEmailAdmin && !isRoleAdmin) {
      return res.status(403).json({ error: 'Bu alana erişim yetkiniz bulunmamaktadır.' });
    }

    req.user = { ...decoded, email: dbUser.email, role: dbUser.role };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Geçersiz veya süresi dolmuş oturum.' });
  }
}

module.exports = {
  requireAuth,
  optionalAuth,
  requireAdmin,
};
