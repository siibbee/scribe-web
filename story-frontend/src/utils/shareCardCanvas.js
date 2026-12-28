// src/utils/shareCardCanvas.js — Scribe Stories Saf HTML5 Canvas Paylaşım Kartı Motoru
import { getCoverUrl } from "./coverHelper";

export const SHARE_CARD_FORMATS = {
  story: { id: "story", label: "Hikâye (9:16)", width: 1080, height: 1920 },
  post: { id: "post", label: "Gönderi (4:5)", width: 1080, height: 1350 },
};

export const SHARE_CARD_THEMES = {
  terracotta: {
    id: "terracotta",
    label: "Kiremit Espresso",
    swatch: "#8F3420",
    bgStops: ["#4A1A10", "#8F3420", "#24100B"],
    ink: "#FAF6F0",
    inkMuted: "rgba(250, 246, 240, 0.78)",
    accent: "#F2C6A0",
    accentSoft: "rgba(242, 198, 160, 0.16)",
    border: "rgba(250, 246, 240, 0.22)",
    cardBg: "rgba(28, 11, 7, 0.42)",
    markBg: "#FAF6F0",
    markInk: "#782B19",
    pillBg: "rgba(250, 246, 240, 0.94)",
    pillInk: "#782B19",
    glowA: "rgba(242, 198, 160, 0.18)",
    glowB: "rgba(200, 100, 62, 0.22)",
  },
  cream: {
    id: "cream",
    label: "Sıcak Krem",
    swatch: "#F2E7D8",
    bgStops: ["#FCF9F3", "#F6EEE2", "#EDE0CE"],
    ink: "#1E1511",
    inkMuted: "#65544B",
    accent: "#9E3E28",
    accentSoft: "rgba(158, 62, 40, 0.10)",
    border: "rgba(158, 62, 40, 0.22)",
    cardBg: "rgba(255, 255, 255, 0.86)",
    markBg: "#9E3E28",
    markInk: "#FAF6F0",
    pillBg: "#9E3E28",
    pillInk: "#FAF6F0",
    glowA: "rgba(158, 62, 40, 0.08)",
    glowB: "rgba(218, 178, 134, 0.22)",
  },
  midnight: {
    id: "midnight",
    label: "Gece Mürekkebi",
    swatch: "#16223C",
    bgStops: ["#0F172A", "#1E2A47", "#0B1120"],
    ink: "#F8FAFC",
    inkMuted: "rgba(226, 232, 240, 0.78)",
    accent: "#F4C87A",
    accentSoft: "rgba(244, 200, 122, 0.15)",
    border: "rgba(244, 200, 122, 0.28)",
    cardBg: "rgba(15, 23, 42, 0.56)",
    markBg: "#F4C87A",
    markInk: "#0F172A",
    pillBg: "#F4C87A",
    pillInk: "#0F172A",
    glowA: "rgba(244, 200, 122, 0.12)",
    glowB: "rgba(96, 130, 210, 0.16)",
  },
};

export const BOOK_BADGE_PRESETS = [
  { id: "live", label: "Scribe'da Yayında", text: "SCRIBE'DA YAYINDA" },
  { id: "new_ch", label: "Yeni Bölüm Yayında", text: "YENİ BÖLÜM YAYINDA" },
  { id: "rec", label: "Okuma Önerisi", text: "OKUMA ÖNERİSİ" },
  { id: "none", label: "Etiketsiz", text: "" },
];

export const AUTHOR_MOTTO_PRESETS = [
  "Kelimelerimle dünyalar kuruyorum.",
  "Her hikâye bir satırla başlar.",
  "Yeni dünyalarda buluşalım.",
];

const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif';
const SANS = '"Inter", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const imageCache = new Map();

export function loadImageForCanvas(rawUrl) {
  const resolved = getCoverUrl(rawUrl);
  if (!resolved) return Promise.resolve(null);

  const isExternal = /^https?:\/\//i.test(resolved);
  const fetchUrl = isExternal
    ? `${resolved}${resolved.includes("?") ? "&" : "?"}sc=1`
    : resolved;

  if (imageCache.has(fetchUrl)) {
    return Promise.resolve(imageCache.get(fetchUrl));
  }

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (val) imageCache.set(fetchUrl, val);
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), 6000);
    if (isExternal) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = fetchUrl;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCoverFit(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapLines(ctx, text, maxWidth, maxLines = 4) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const words = clean.split(" ");
  const lines = [];
  let current = "";

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        let rest = [word, ...words.slice(i + 1)].join(" ");
        while (rest.length > 0 && ctx.measureText(`${rest}…`).width > maxWidth) {
          rest = rest.slice(0, -1).trim();
        }
        lines.push(`${rest}…`);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawBookCover3D(ctx, img, x, y, w, h, theme) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = -10;
  ctx.shadowOffsetY = 22;
  drawRoundedRect(ctx, x, y, w, h, 20);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 20);
  ctx.clip();

  if (img) {
    drawImageCoverFit(ctx, img, x, y, w, h);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, theme.bgStops[1]);
    grad.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${Math.round(w * 0.3)}px ${SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("S.", x + w / 2, y + h / 2);
  }

  // Spine shading
  const spineGrad = ctx.createLinearGradient(x, y, x + 22, y);
  spineGrad.addColorStop(0, "rgba(0, 0, 0, 0.36)");
  spineGrad.addColorStop(0.42, "rgba(255, 255, 255, 0.14)");
  spineGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spineGrad;
  ctx.fillRect(x, y, 22, h);

  // Page edge highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
  ctx.fillRect(x + w - 4, y + 6, 4, h - 12);

  ctx.restore();

  // Subtle rim stroke
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 20);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBackgroundAndFrame(ctx, W, H, theme) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bgStops[0]);
  bg.addColorStop(0.55, theme.bgStops[1]);
  bg.addColorStop(1, theme.bgStops[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft ambient radial glows
  const glow1 = ctx.createRadialGradient(W * 0.16, H * 0.14, 10, W * 0.16, H * 0.14, W * 0.56);
  glow1.addColorStop(0, theme.glowA);
  glow1.addColorStop(1, "transparent");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.88, H * 0.86, 10, W * 0.88, H * 0.86, W * 0.62);
  glow2.addColorStop(0, theme.glowB);
  glow2.addColorStop(1, "transparent");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Outer editorial hairline frame
  ctx.save();
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 30);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawTopBar(ctx, W, topY, theme, labelText, pillText) {
  const padX = 86;

  // Monogram mark
  drawRoundedRect(ctx, padX, topY, 56, 56, 15);
  ctx.fillStyle = theme.markBg;
  ctx.fill();

  ctx.fillStyle = theme.markInk;
  ctx.font = `900 30px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("S.", padX + 28, topY + 30);

  // Brand label
  ctx.fillStyle = theme.ink;
  ctx.font = `800 22px ${SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(labelText, padX + 74, topY + 29);

  // Optional right pill
  if (pillText) {
    ctx.font = `800 18px ${SANS}`;
    const textW = ctx.measureText(pillText).width;
    const pillW = textW + 44;
    const pillH = 48;
    const pillX = W - padX - pillW;
    const pillY = topY + 4;

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();

    ctx.fillStyle = theme.pillInk;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 1);
  }
}

function drawFooter(ctx, W, H, theme, isStory) {
  const padX = 86;
  const lineY = isStory ? H - 178 : H - 150;

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, lineY);
  ctx.lineTo(W - padX, lineY);
  ctx.stroke();

  const textY = lineY + 46;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme.ink;
  ctx.font = `800 28px ${SERIF}`;
  ctx.fillText("scribetr.com", padX, textY - 2);

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText("Ücretsiz · Reklamsız · VPN'siz", padX, textY + 30);

  ctx.textAlign = "right";
  ctx.fillStyle = theme.accent;
  ctx.font = `800 20px ${SANS}`;
  ctx.fillText("Google Play", W - padX, textY - 2);

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText("Scribe Stories", W - padX, textY + 30);
}

export async function renderShareCardToCanvas(canvas, options) {
  if (!canvas) return;
  const {
    mode = "book",
    format = "story",
    themeId = "terracotta",
    book = null,
    books = [],
    author = {},
    quoteText = "",
    badgeText = "SCRIBE'DA YAYINDA",
    authorMotto = "Kelimelerimle dünyalar kuruyorum.",
  } = options;

  const fmt = SHARE_CARD_FORMATS[format] || SHARE_CARD_FORMATS.story;
  const theme = SHARE_CARD_THEMES[themeId] || SHARE_CARD_THEMES.terracotta;
  const isStory = fmt.id === "story";
  const W = fmt.width;
  const H = fmt.height;

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch {
      // ignore font wait errors
    }
  }

  drawBackgroundAndFrame(ctx, W, H, theme);

  if (mode === "book") {
    const activeBook = book || books[0] || {};
    const coverImg = await loadImageForCanvas(activeBook.cover_url || activeBook.cover_image);

    drawTopBar(ctx, W, isStory ? 92 : 84, theme, "SCRIBE STORIES", badgeText);

    // 3D Cover
    const coverW = isStory ? 440 : 326;
    const coverH = Math.round(coverW * 1.5);
    const coverX = (W - coverW) / 2;
    const coverY = isStory ? 218 : 186;
    drawBookCover3D(ctx, coverImg, coverX, coverY, coverW, coverH, theme);

    let cursorY = coverY + coverH + (isStory ? 68 : 48);

    // Genre pill
    const rawGenre = (activeBook.category || activeBook.genre || "").split("/")[0].trim();
    if (rawGenre) {
      const genreLabel = rawGenre.toLocaleUpperCase("tr-TR");
      ctx.font = `800 18px ${SANS}`;
      const gw = ctx.measureText(genreLabel).width + 38;
      const gh = 42;
      drawRoundedRect(ctx, (W - gw) / 2, cursorY, gw, gh, 999);
      ctx.fillStyle = theme.accentSoft;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(genreLabel, W / 2, cursorY + gh / 2 + 1);
      cursorY += gh + (isStory ? 34 : 24);
    }

    // Book title
    const titleStr = (activeBook.title || "Scribe Hikâyesi").trim();
    ctx.fillStyle = theme.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const titleFontSize = isStory ? 64 : 52;
    ctx.font = `800 ${titleFontSize}px ${SERIF}`;
    const titleLines = wrapLines(ctx, titleStr, W - 180, 2);
    const titleLineH = Math.round(titleFontSize * 1.15);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, W / 2, cursorY + i * titleLineH);
    });
    cursorY += titleLines.length * titleLineH + (isStory ? 18 : 12);

    // Author
    const authorLabel = activeBook.author_username || author.username || "Scribe Yazarı";
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isStory ? 28 : 24}px ${SANS}`;
    ctx.fillText(`— ${authorLabel}`, W / 2, cursorY);
    cursorY += isStory ? 72 : 52;

    // Quote / synopsis card
    const effectiveQuote =
      quoteText.trim() ||
      (activeBook.description || "").trim() ||
      "Scribe’da seni bekleyen bu yeni hikâyenin ilk bölümünü hemen keşfet.";

    const cardX = 96;
    const cardW = W - 192;
    const qFontSize = isStory ? 32 : 27;
    const qLineH = Math.round(qFontSize * 1.48);
    ctx.font = `italic 500 ${qFontSize}px ${SERIF}`;
    const maxQLines = isStory ? 5 : 3;
    const quoteLines = wrapLines(ctx, `“${effectiveQuote}”`, cardW - 92, maxQLines);
    const padV = isStory ? 44 : 30;
    const cardH = Math.min(
      (isStory ? H - 220 : H - 182) - cursorY,
      Math.max(124, quoteLines.length * qLineH + padV * 2)
    );

    if (cardH > 96) {
      drawRoundedRect(ctx, cardX, cursorY, cardW, cardH, 26);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Accent left stripe
      drawRoundedRect(ctx, cardX, cursorY + 20, 7, cardH - 40, 4);
      ctx.fillStyle = theme.accent;
      ctx.fill();

      ctx.fillStyle = theme.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const totalTextH = quoteLines.length * qLineH;
      const startY = cursorY + (cardH - totalTextH) / 2 + qLineH / 2;
      quoteLines.forEach((line, idx) => {
        ctx.fillText(line, cardX + 48, startY + idx * qLineH);
      });
    }

    drawFooter(ctx, W, H, theme, isStory);
    return;
  }

  // AUTHOR CARD MODE
  drawTopBar(ctx, W, isStory ? 92 : 84, theme, "SCRIBE YAZARI", "YAZAR KARTI");

  const authorName = (author.username || "Scribe Yazarı").trim();
  const avatarImg = await loadImageForCanvas(author.avatarUrl || author.avatar_url);

  const centerX = W / 2;
  const avatarR = isStory ? 116 : 92;
  const avatarCY = isStory ? 410 : 322;

  // Outer ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, avatarCY, avatarR + 12, 0, Math.PI * 2);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Avatar fill / image
  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, avatarCY, avatarR, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    drawImageCoverFit(ctx, avatarImg, centerX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
  } else {
    ctx.fillStyle = theme.accentSoft;
    ctx.fillRect(centerX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${Math.round(avatarR * 0.88)}px ${SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((authorName[0] || "S").toLocaleUpperCase("tr-TR"), centerX, avatarCY + 4);
  }
  ctx.restore();

  let cursorY = avatarCY + avatarR + (isStory ? 68 : 48);

  // Eyebrow
  ctx.fillStyle = theme.accent;
  ctx.font = `800 ${isStory ? 24 : 20}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("BEN BİR SCRIBE YAZARIYIM", centerX, cursorY);
  cursorY += isStory ? 54 : 42;

  // Author name
  ctx.fillStyle = theme.ink;
  const nameSize = isStory ? 74 : 60;
  ctx.font = `800 ${nameSize}px ${SERIF}`;
  const nameLines = wrapLines(ctx, authorName, W - 180, 2);
  const nameLineH = Math.round(nameSize * 1.12);
  nameLines.forEach((line, idx) => {
    ctx.fillText(line, centerX, cursorY + idx * nameLineH);
  });
  cursorY += nameLines.length * nameLineH + (isStory ? 34 : 26);

  // Short divider
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(centerX - 64, cursorY);
  ctx.lineTo(centerX + 64, cursorY);
  ctx.stroke();
  cursorY += isStory ? 44 : 32;

  // Motto
  const finalMotto = (authorMotto || "Kelimelerimle dünyalar kuruyorum.").trim();
  const mottoSize = isStory ? 38 : 31;
  ctx.fillStyle = theme.inkMuted;
  ctx.font = `italic 500 ${mottoSize}px ${SERIF}`;
  const mottoLines = wrapLines(ctx, `“${finalMotto}”`, W - 210, 3);
  const mottoLineH = Math.round(mottoSize * 1.38);
  mottoLines.forEach((line, idx) => {
    ctx.fillText(line, centerX, cursorY + idx * mottoLineH);
  });
  cursorY += mottoLines.length * mottoLineH + (isStory ? 78 : 50);

  // Mini book covers shelf if author has books
  const shelfBooks = (books || []).slice(0, 3);
  if (shelfBooks.length > 0) {
    const labelY = cursorY;
    ctx.fillStyle = theme.accent;
    ctx.font = `800 18px ${SANS}`;
    ctx.fillText(
      books.length === 1 ? "YAYINDAKİ ESERİM" : `YAYINDAKİ ESERLERİM (${books.length})`,
      centerX,
      labelY
    );
    cursorY += 44;

    const loadedCovers = await Promise.all(
      shelfBooks.map((b) => loadImageForCanvas(b.cover_url || b.cover_image))
    );

    const thumbW = shelfBooks.length === 1 ? (isStory ? 250 : 196) : shelfBooks.length === 2 ? (isStory ? 210 : 172) : (isStory ? 186 : 154);
    const thumbH = Math.round(thumbW * 1.5);
    const gap = shelfBooks.length === 3 ? 34 : 42;
    const totalW = shelfBooks.length * thumbW + (shelfBooks.length - 1) * gap;
    const startX = (W - totalW) / 2;

    shelfBooks.forEach((b, i) => {
      const bx = startX + i * (thumbW + gap);
      drawBookCover3D(ctx, loadedCovers[i], bx, cursorY, thumbW, thumbH, theme);

      ctx.fillStyle = theme.ink;
      ctx.font = `700 ${isStory ? 20 : 17}px ${SERIF}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const captionLines = wrapLines(ctx, b.title || "", thumbW + 14, 1);
      if (captionLines[0]) {
        ctx.fillText(captionLines[0], bx + thumbW / 2, cursorY + thumbH + 18);
      }
    });
  }

  drawFooter(ctx, W, H, theme, isStory);
}
