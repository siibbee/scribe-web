// src/utils/coverHelper.js

/**
 * Kitap kapak URL'sini web ortamında doğru şekilde çözümler.
 * - Cloudinary veya harici tam URL'leri olduğu gibi döndürür.
 * - Mobil uygulamadan gelen hazır şablon kapak yollarını ('covers/zamanin_aynasi.jpg' vb.)
 *   web public klasöründeki statik dosyalara ('/covers/zamanin_aynasi.jpg') yönlendirir.
 */
export function getCoverUrl(coverUrl) {
  if (!coverUrl || typeof coverUrl !== "string") return null;
  const trimmed = coverUrl.trim();
  if (!trimmed) return null;

  // Tam URL ise (Cloudinary, Unsplash, http/https)
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  // Ters bölüleri düz bölüye çevirip baştaki slash'ları temizle
  const normalized = trimmed.replace(/\\/g, "/").replace(/^\/+/, "");

  // covers/ ile başlıyorsa başına / ekle
  if (normalized.startsWith("covers/")) {
    return `/${normalized}`;
  }

  // Sadece dosya adı verilmişse (ör: zamanin_aynasi.jpg)
  if (
    normalized.endsWith(".jpg") ||
    normalized.endsWith(".jpeg") ||
    normalized.endsWith(".png") ||
    normalized.endsWith(".webp")
  ) {
    return `/covers/${normalized}`;
  }

  return `/${normalized}`;
}

/**
 * Kapak görselini yüklemeden önce tarayıcıda otomatik olarak yeniden boyutlandırıp
 * kaliteli JPG formatına (~150-300 KB) dönüştürür.
 * - 15 MB gibi büyük telefon/Canva görsellerini saniyeler içinde yüklenebilir hale getirir.
 * - Tarayıcı dosyayı decode edemezse (nadir formatlar) orijinal dosyayı geri döner.
 */
export async function optimizeCoverFile(file, options = {}) {
  if (!file || typeof window === "undefined") return file;

  const {
    maxWidth = 1000,
    maxHeight = 1500,
    quality = 0.86,
  } = options;

  const loadImage = (inputFile) =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(inputFile);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      };
      img.src = objectUrl;
    });

  const canvasToBlob = (canvas, q) =>
    new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", q));

  try {
    const img = await loadImage(file);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) return file;

    const scale = Math.min(1, maxWidth / origW, maxHeight / origH);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // Şeffaf PNG arka planlarını siyah yerine temiz beyaz yap
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToBlob(canvas, quality);
    if (!blob) return file;

    // Hâlâ 1.5 MB üzerindeyse kaliteyi biraz daha düşür
    if (blob.size > 1.5 * 1024 * 1024) {
      const smallerBlob = await canvasToBlob(canvas, 0.72);
      if (smallerBlob) blob = smallerBlob;
    }

    const baseName = (file.name || "cover").replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch (err) {
    console.warn("Kapak optimizasyonu atlandı, orijinal dosya yüklenecek:", err);
    return file;
  }
}

/**
 * Kapak yükleme hatalarını kullanıcı dostu Türkçe mesaja çevirir.
 */
export function formatUploadError(err, fallback = "Bir hata oluştu, lütfen tekrar deneyin.") {
  const raw = err?.response?.data?.message || err?.response?.data?.error || err?.message || "";
  if (/file too large/i.test(raw)) {
    return "Görsel boyutu çok büyük. Lütfen daha küçük bir kapak veya ekran görüntüsü deneyin.";
  }
  if (/network error/i.test(raw)) {
    return "Bağlantı hatası oluştu. İnternetinizi kontrol edip tekrar deneyin.";
  }
  return raw || fallback;
}


