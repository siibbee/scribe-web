const jwt = require('jsonwebtoken');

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
function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Yetkilendirme gerekli. Lütfen giriş yapın.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'storyflow_super_secret_jwt_key_2025');
    req.user = decoded;

    // Admin e-postaları veya role kontrolü
    const adminEmails = (process.env.ADMIN_EMAILS || 'admin@storyflow.com,sibel@storyflow.com,elif@storyflow.com')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim());

    const isEmailAdmin = req.user.email && adminEmails.includes(req.user.email.toLowerCase());
    const isRoleAdmin = req.user.role === 'admin';

    if (!isEmailAdmin && !isRoleAdmin) {
      return res.status(403).json({ error: 'Bu alana erişim yetkiniz bulunmamaktadır.' });
    }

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
