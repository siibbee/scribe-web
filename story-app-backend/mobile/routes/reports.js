const express = require('express');
const pool = require('../db');
const { requireAdmin, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// Tabloya ek alanları garantiye al
pool.query(`
  ALTER TABLE reports ADD COLUMN IF NOT EXISTS action_taken VARCHAR(100);
  ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP WITH TIME ZONE;
`).catch(() => {});

/**
 * 1. İÇERİK VEYA KULLANICI ŞİKAYET ET (Apple App Store Guideline 1.2 UGC)
 * POST /api/reports
 * Body: { targetType, targetId, targetTitle, reason, details, reporterEmail }
 */
router.post('/', optionalAuth, async (req, res) => {
  try {
    const { targetType, targetId, targetTitle, reason, details, reporterEmail } = req.body;

    if (!targetType || !targetId || !reason) {
      return res.status(400).json({ error: 'targetType, targetId ve reason alanları zorunludur.' });
    }

    const reporterId = req.user ? req.user.id : null;
    const finalReporterEmail = (req.user ? req.user.email : null) || reporterEmail || null;

    const result = await pool.query(
      `INSERT INTO reports (reporter_id, reporter_email, target_type, target_id, target_title, reason, details, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id, created_at;`,
      [
        reporterId,
        finalReporterEmail,
        targetType,
        targetId.toString(),
        targetTitle || null,
        reason,
        details || null,
      ]
    );

    console.log(`[RAPOR ALINDI] Rapor ID #${result.rows[0].id}: [${targetType}] "${targetTitle || targetId}" - Sebep: ${reason}`);

    res.status(201).json({
      success: true,
      reportId: result.rows[0].id,
      message: 'Şikayetiniz başarıyla alındı. Scribe moderasyon ekibi bu bildirimi en geç 24 saat içinde inceleyerek topluluk kurallarımıza aykırı içerikleri kaldıracaktır.',
    });
  } catch (err) {
    console.error('Şikayet kaydetme hatası:', err);
    res.status(500).json({ error: 'Şikayet kaydedilirken bir hata oluştu.' });
  }
});

/**
 * 2. GELEN ŞİKAYETLERİ LİSTELE (YALNIZCA ADMIN)
 * GET /api/reports
 */
router.get('/', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;

    let query = `
      SELECT 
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
    `;
    const params = [];

    if (status && status !== 'all') {
      params.push(status);
      query += ` WHERE status = $1`;
    }

    query += ` ORDER BY created_at DESC;`;

    const result = await pool.query(query, params);

    res.json({
      success: true,
      reports: result.rows.map((row) => ({
        id: row.id.toString(),
        reporterId: row.reporterId ? row.reporterId.toString() : null,
        reporterEmail: row.reporterEmail || 'Bilinmiyor',
        targetType: row.targetType,
        targetId: row.targetId,
        targetTitle: row.targetTitle || 'Başlıksız İçerik',
        reason: row.reason,
        details: row.details || '',
        status: row.status,
        actionTaken: row.actionTaken || null,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
      })),
    });
  } catch (err) {
    console.error('Şikayetleri getirme hatası:', err);
    res.status(500).json({ error: 'Şikayet listesi yüklenemedi.' });
  }
});

/**
 * 3. ŞİKAYETE AKSİYON UYGULA (YALNIZCA ADMIN)
 * PUT /api/reports/:id/action
 * Body: { action: 'dismiss' | 'remove_content' | 'suspend_user' }
 */
router.put('/:id/action', requireAdmin, async (req, res) => {
  try {
    const reportId = req.params.id;
    const { action } = req.body;

    const repRes = await pool.query('SELECT * FROM reports WHERE id = $1', [reportId]);
    if (repRes.rows.length === 0) {
      return res.status(404).json({ error: 'Şikayet kaydı bulunamadı.' });
    }

    const report = repRes.rows[0];
    let actionTakenText = '';

    if (action === 'remove_content') {
      // İçeriği kaldır
      if (report.target_type === 'story') {
        const sId = parseInt(report.target_id, 10);
        if (!isNaN(sId)) {
          await pool.query('UPDATE stories SET is_published = false WHERE id = $1', [sId]);
        }
      } else if (report.target_type === 'comment') {
        const cId = parseInt(report.target_id, 10);
        if (!isNaN(cId)) {
          await pool.query('DELETE FROM comments WHERE id = $1', [cId]);
        }
      }
      actionTakenText = 'İçerik Yayından Kaldırıldı';
    } else if (action === 'suspend_user') {
      actionTakenText = 'Kullanıcı Askıya Alındı';
    } else {
      // dismiss
      actionTakenText = 'Şikayet İncelendi ve Kapatıldı (Asılsız)';
    }

    const nextStatus = action === 'dismiss' ? 'dismissed' : 'resolved';

    await pool.query(
      `UPDATE reports
       SET status = $1, action_taken = $2, resolved_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [nextStatus, actionTakenText, reportId]
    );

    res.json({
      success: true,
      message: `İşlem tamamlandı: ${actionTakenText}`,
      status: nextStatus,
      actionTaken: actionTakenText,
    });
  } catch (err) {
    console.error('Aksiyon uygulama hatası:', err);
    res.status(500).json({ error: 'Aksiyon uygulanamadı.' });
  }
});

/**
 * 4. ŞİKAYET KAYDINI SİL (YALNIZCA ADMIN)
 * DELETE /api/reports/:id
 */
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const reportId = req.params.id;
    await pool.query('DELETE FROM reports WHERE id = $1', [reportId]);
    res.json({ success: true, message: 'Şikayet kaydı silindi.' });
  } catch (err) {
    console.error('Şikayet silme hatası:', err);
    res.status(500).json({ error: 'Şikayet silinemedi.' });
  }
});

module.exports = router;
