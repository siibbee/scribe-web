// routes/upload.js
require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { optionalAuth } = require('../middleware/auth');

const router = express.Router();

// Cloudinary Yapılandırması
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// Multer Bellek Depolama (Disk yerine RAM'de geçici tutulup doğrudan Cloudinary stream'e aktarılır)
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB maksimum görsel boyutu
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Yalnızca görsel dosyaları (JPEG, PNG, WEBP) yüklenebilir!'), false);
    }
  },
});

/**
 * Buffer verisini Cloudinary stream ile yükleme yardımcısı
 */
const uploadStreamToCloudinary = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'storyflow/covers',
        resource_type: 'image',
        transformation: [
          { width: 600, height: 900, crop: 'fill', gravity: 'auto', quality: 'auto', fetch_format: 'auto' },
        ],
        ...options,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

/**
 * POST /api/upload/cover
 * Hem multipart/form-data (dosya yükleme) hem de base64 JSON yüklemeyi destekler.
 */
router.post('/cover', optionalAuth, upload.single('cover'), async (req, res) => {
  try {
    let uploadResult;

    // 1. Multipart dosya kontrolü
    if (req.file && req.file.buffer) {
      uploadResult = await uploadStreamToCloudinary(req.file.buffer);
    }
    // 2. Base64 veya Data URI kontrolü
    else if (req.body && (req.body.base64 || req.body.image)) {
      const imagePayload = req.body.base64 || req.body.image;
      const dataUri = imagePayload.startsWith('data:image')
        ? imagePayload
        : `data:image/jpeg;base64,${imagePayload}`;

      uploadResult = await cloudinary.uploader.upload(dataUri, {
        folder: 'storyflow/covers',
        resource_type: 'image',
        transformation: [
          { width: 600, height: 900, crop: 'fill', gravity: 'auto', quality: 'auto', fetch_format: 'auto' },
        ],
      });
    } else {
      return res.status(400).json({
        error: 'Lütfen yüklenecek görsel dosyasını (cover) veya base64 verisini iletiniz.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Kapak görseli başarıyla Cloudinary bulutuna yüklendi! ☁️',
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      width: uploadResult.width,
      height: uploadResult.height,
      format: uploadResult.format,
    });
  } catch (err) {
    console.error('Cloudinary yükleme hatası:', err);
    res.status(500).json({
      error: 'Görsel buluta yüklenirken bir hata oluştu: ' + (err.message || 'Sunucu hatası'),
    });
  }
});

/**
 * POST /api/upload/avatar
 * Kullanıcı profil resmi yükleme (kare kırpma ve yüz odaklama ile)
 */
router.post('/avatar', optionalAuth, upload.single('avatar'), async (req, res) => {
  try {
    let uploadResult;

    // 1. Multipart dosya kontrolü
    if (req.file && req.file.buffer) {
      uploadResult = await uploadStreamToCloudinary(req.file.buffer, {
        folder: 'storyflow/avatars',
        transformation: [
          { width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto', fetch_format: 'auto' },
        ],
      });
    }
    // 2. Base64 kontrolü
    else if (req.body && (req.body.base64 || req.body.image)) {
      const imagePayload = req.body.base64 || req.body.image;
      const dataUri = imagePayload.startsWith('data:image')
        ? imagePayload
        : `data:image/jpeg;base64,${imagePayload}`;

      uploadResult = await cloudinary.uploader.upload(dataUri, {
        folder: 'storyflow/avatars',
        resource_type: 'image',
        transformation: [
          { width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto', fetch_format: 'auto' },
        ],
      });
    } else {
      return res.status(400).json({
        error: 'Lütfen yüklenecek profil resmi dosyasını (avatar) veya base64 verisini iletiniz.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Profil resmi başarıyla yüklendi! 📷',
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      width: uploadResult.width,
      height: uploadResult.height,
    });
  } catch (err) {
    console.error('Avatar yükleme hatası:', err);
    res.status(500).json({
      error: 'Profil resmi yüklenirken bir sorun oluştu: ' + (err.message || 'Sunucu hatası'),
    });
  }
});

module.exports = router;
