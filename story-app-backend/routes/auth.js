import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import pool from "../db.js";

const router = express.Router();

// Kaba kuvvet (brute-force) saldırılarını engellemek için hız sınırlayıcı
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 dakika
  max: 25,
  message: { error: "Çok fazla deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin." },
  standardHeaders: true,
  legacyHeaders: false,
});

const getJwtSecret = () =>
  process.env.JWT_SECRET || "storyflow_super_secret_jwt_key_2025";

const generateTokens = (user) => {
  const displayName = user.author_name || user.username || user.name || "Okur";
  const accessToken = jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role || "user",
      authorName: displayName,
    },
    getJwtSecret(),
    { expiresIn: "30d" }
  );

  const refreshToken = jwt.sign(
    { id: user.id },
    process.env.JWT_REFRESH_SECRET || getJwtSecret() + "_refresh",
    { expiresIn: "30d" }
  );

  return { accessToken, refreshToken };
};

/* REGISTER (Web + Mobil Ortak Kullanıcı Tablosu) */
router.post("/register", authLimiter, async (req, res) => {
  try {
    const { email, username, name, authorName, password } = req.body;
    const displayName = (username || authorName || name || "").trim();

    if (!email || !displayName || !password) {
      return res.status(400).json({ error: "E-posta, kullanıcı adı ve şifre zorunludur." });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Şifre en az 6 karakter olmalıdır." });
    }

    const lowercaseEmail = email.toLowerCase().trim();

    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [lowercaseEmail]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "Bu e-posta adresiyle zaten bir hesap mevcut." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (email, password_hash, password, name, author_name, username)
       VALUES ($1, $2, $2, $3, $3, $3)
       RETURNING id, email, name, author_name, username, avatar_url, bio, role`,
      [lowercaseEmail, hashedPassword, displayName]
    );

    const newUser = result.rows[0];
    const { accessToken, refreshToken } = generateTokens(newUser);

    res.status(201).json({
      user: {
        id: newUser.id,
        email: newUser.email,
        username: newUser.author_name || newUser.username || displayName,
        name: newUser.name || displayName,
        authorName: newUser.author_name || displayName,
        avatarUrl: newUser.avatar_url || null,
        role: newUser.role || "user",
      },
      token: accessToken,
      refreshToken,
    });
  } catch (err) {
    console.error("WEB REGISTER ERROR:", err);
    if (err.code === "23505") {
      return res.status(409).json({ error: "Bu e-posta veya kullanıcı adı zaten kullanımda." });
    }
    res.status(500).json({ error: "Kayıt işlemi başarısız oldu." });
  }
});

/* LOGIN (Hem Web hem Mobil hesaplarını kabul eder) */
router.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "E-posta ve şifre zorunludur." });
    }

    const lowercaseEmail = email.toLowerCase().trim();

    const result = await pool.query(
      "SELECT * FROM users WHERE LOWER(email) = $1",
      [lowercaseEmail]
    );

    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: "Geçersiz e-posta veya şifre." });
    }

    const storedHash = user.password_hash || user.password;
    if (!storedHash) {
      return res.status(401).json({ error: "Geçersiz e-posta veya şifre." });
    }

    const valid = await bcrypt.compare(password, storedHash);
    if (!valid) {
      return res.status(401).json({ error: "Geçersiz e-posta veya şifre." });
    }

    const displayName = user.author_name || user.username || user.name || "Okur";
    const { accessToken, refreshToken } = generateTokens(user);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        username: displayName,
        name: user.name || displayName,
        authorName: displayName,
        avatarUrl: user.avatar_url || null,
        role: user.role || "user",
      },
      token: accessToken,
      refreshToken,
    });
  } catch (err) {
    console.error("WEB LOGIN ERROR:", err);
    res.status(500).json({ error: "Giriş işlemi başarısız oldu." });
  }
});

/* REFRESH TOKEN */
router.post("/refresh", async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: "Refresh token zorunludur." });
    }

    const refreshSecret = process.env.JWT_REFRESH_SECRET || getJwtSecret() + "_refresh";

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, refreshSecret);
    } catch (err) {
      console.error("REFRESH TOKEN VERIFICATION ERROR:", err);
      return res.status(401).json({ error: "Geçersiz veya süresi dolmuş refresh token." });
    }

    const userRes = await pool.query("SELECT * FROM users WHERE id = $1", [decoded.id]);
    const user = userRes.rows[0] || { id: decoded.id };
    const tokens = generateTokens(user);

    res.json({
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (err) {
    console.error("REFRESH ERROR:", err);
    res.status(500).json({ error: "Token yenileme işlemi başarısız oldu." });
  }
});

export default router;
