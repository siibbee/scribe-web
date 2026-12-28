// src/utils/shareCardCanvas.js — Scribe Stories Saf HTML5 Canvas Paylaşım Kartı Motoru (V2)
import { getCoverUrl } from "./coverHelper";

export const SHARE_CARD_FORMATS = {
  story: { id: "story", label: "Hikâye (9:16)", width: 1080, height: 1920 },
  post: { id: "post", label: "Gönderi (4:5)", width: 1080, height: 1350 },
};

export const BOOK_LAYOUT_PRESETS = [
  { id: "classic", label: "Vitrin" },
  { id: "cinematic", label: "Sinematik" },
  { id: "quote_focus", label: "Alıntı Odaklı" },
];

export const QUOTE_SCALE_PRESETS = [
  { id: "sm", label: "Küçük", factor: 0.88 },
  { id: "md", label: "Orta", factor: 1.0 },
  { id: "lg", label: "Büyük", factor: 1.18 },
];

const SHARE_CARD_GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Cormorant+Garamond:ital,wght@0,600;0,700;1,500;1,600&family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=Fraunces:ital,opsz,wght@0,9..144,700;0,9..144,800;1,9..144,500;1,9..144,600&family=Lora:ital,wght@0,500;0,600;1,500&family=Playfair+Display:ital,wght@0,700;0,800;1,500;1,600&family=Plus+Jakarta+Sans:ital,wght@0,500;0,600;0,700;0,800;1,500&display=swap";

export const SHARE_CARD_FONTS = {
  classic: {
    id: "classic",
    label: "Klasik Roman",
    previewFamily: '"Playfair Display", Georgia, serif',
    titleFamily: '"Playfair Display", Georgia, serif',
    quoteFamily: '"Lora", Georgia, serif',
    uiFamily: '"Inter", "Plus Jakarta Sans", sans-serif',
    titleWeight: 800,
    quoteWeight: 500,
    quoteItalic: true,
    quoteSizeBonus: 0,
    loadSpecs: ['800 56px "Playfair Display"', 'italic 500 32px "Lora"'],
  },
  editorial: {
    id: "editorial",
    label: "Modern Dergi",
    previewFamily: '"Fraunces", Georgia, serif',
    titleFamily: '"Fraunces", Georgia, serif',
    quoteFamily: '"Lora", Georgia, serif',
    uiFamily: '"Plus Jakarta Sans", sans-serif',
    titleWeight: 800,
    quoteWeight: 500,
    quoteItalic: true,
    quoteSizeBonus: 0,
    loadSpecs: ['800 56px "Fraunces"', 'italic 500 32px "Lora"', '700 22px "Plus Jakarta Sans"'],
  },
  modern: {
    id: "modern",
    label: "Sade Modern",
    previewFamily: '"Plus Jakarta Sans", sans-serif',
    titleFamily: '"Plus Jakarta Sans", sans-serif',
    quoteFamily: '"Plus Jakarta Sans", sans-serif',
    uiFamily: '"Plus Jakarta Sans", sans-serif',
    titleWeight: 800,
    quoteWeight: 600,
    quoteItalic: false,
    quoteSizeBonus: -2,
    loadSpecs: ['800 54px "Plus Jakarta Sans"', '600 30px "Plus Jakarta Sans"'],
  },
  poetic: {
    id: "poetic",
    label: "Şiirsel",
    previewFamily: '"Caveat", cursive',
    titleFamily: '"Cormorant Garamond", Georgia, serif',
    quoteFamily: '"Caveat", cursive',
    uiFamily: '"Plus Jakarta Sans", sans-serif',
    titleWeight: 700,
    quoteWeight: 600,
    quoteItalic: false,
    quoteSizeBonus: 11,
    loadSpecs: ['700 62px "Cormorant Garamond"', '600 42px "Caveat"', '700 22px "Plus Jakarta Sans"'],
  },
  typewriter: {
    id: "typewriter",
    label: "Daktilo",
    previewFamily: '"Courier Prime", monospace',
    titleFamily: '"Courier Prime", monospace',
    quoteFamily: '"Courier Prime", monospace',
    uiFamily: '"Plus Jakarta Sans", sans-serif',
    titleWeight: 700,
    quoteWeight: 400,
    quoteItalic: false,
    quoteSizeBonus: -3,
    loadSpecs: ['700 52px "Courier Prime"', '400 28px "Courier Prime"', '700 22px "Plus Jakarta Sans"'],
  },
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
    isLight: false,
    cinematicScrim: ["rgba(74, 26, 16, 0.60)", "rgba(116, 40, 24, 0.72)", "rgba(32, 13, 9, 0.88)"],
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
    isLight: true,
    cinematicScrim: ["rgba(252, 249, 243, 0.78)", "rgba(246, 238, 226, 0.82)", "rgba(235, 220, 200, 0.90)"],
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
    isLight: false,
    cinematicScrim: ["rgba(15, 23, 42, 0.64)", "rgba(26, 40, 74, 0.74)", "rgba(9, 14, 28, 0.90)"],
  },
  emerald: {
    id: "emerald",
    label: "Zümrüt Orman",
    swatch: "#1E4D3F",
    bgStops: ["#0E2720", "#1E4D3F", "#0A1A15"],
    ink: "#F6F4EC",
    inkMuted: "rgba(246, 244, 236, 0.78)",
    accent: "#E8CFA0",
    accentSoft: "rgba(232, 207, 160, 0.15)",
    border: "rgba(232, 207, 160, 0.26)",
    cardBg: "rgba(10, 26, 21, 0.52)",
    markBg: "#E8CFA0",
    markInk: "#0E2720",
    pillBg: "#E8CFA0",
    pillInk: "#0E2720",
    glowA: "rgba(232, 207, 160, 0.14)",
    glowB: "rgba(44, 122, 98, 0.22)",
    isLight: false,
    cinematicScrim: ["rgba(14, 39, 32, 0.62)", "rgba(24, 68, 55, 0.74)", "rgba(8, 22, 18, 0.90)"],
  },
  plum: {
    id: "plum",
    label: "Mürdüm Gül",
    swatch: "#7A334E",
    bgStops: ["#3A1326", "#7A334E", "#210A15"],
    ink: "#FDF7F9",
    inkMuted: "rgba(253, 247, 249, 0.78)",
    accent: "#F5C6D3",
    accentSoft: "rgba(245, 198, 211, 0.16)",
    border: "rgba(245, 198, 211, 0.26)",
    cardBg: "rgba(33, 10, 21, 0.48)",
    markBg: "#F5C6D3",
    markInk: "#3A1326",
    pillBg: "#F5C6D3",
    pillInk: "#3A1326",
    glowA: "rgba(245, 198, 211, 0.16)",
    glowB: "rgba(164, 68, 106, 0.22)",
    isLight: false,
    cinematicScrim: ["rgba(58, 19, 38, 0.60)", "rgba(104, 41, 66, 0.72)", "rgba(28, 8, 18, 0.88)"],
  },
  pastel: {
    id: "pastel",
    label: "Canlı Defter",
    swatch: "linear-gradient(135deg, #CCE0FF 0%, #FFD6CE 55%, #FFE47A 100%)",
    bgStops: ["#FCFBF7", "#FCFBF7", "#F7F4EC"],
    ink: "#172546",
    inkMuted: "#546078",
    accent: "#21469A",
    accentSecondary: "#E3646C",
    accentSoft: "rgba(33, 70, 154, 0.10)",
    border: "rgba(33, 70, 154, 0.20)",
    cardBg: "rgba(230, 240, 255, 0.88)",
    markBg: "#172546",
    markInk: "#FFFFFF",
    pillBg: "#FFE47A",
    pillInk: "#172546",
    glowA: "rgba(204, 224, 255, 0.72)",
    glowB: "rgba(255, 214, 206, 0.62)",
    isNotebook: true,
    isLight: true,
    cinematicScrim: ["rgba(252, 251, 247, 0.80)", "rgba(234, 242, 255, 0.82)", "rgba(255, 238, 232, 0.90)"],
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

export const BOOK_HOOK_PRESETS = [
  { id: "tonight", label: "Bir gecede bitir", text: "Bir gecede bitireceğin o hikâye." },
  { id: "unforgettable", label: "Akılda kalıcı", text: "Bu satırlar aklından çıkmayacak." },
  { id: "new_ch", label: "Yeni bölüm", text: "Yeni bölüm geldi, hazır mısın?" },
  { id: "discover", label: "Keşif", text: "Henüz keşfedilmemiş bir kalem." },
  { id: "none", label: "Başlıksız", text: "" },
];

export function extractShortHook(text, maxLen = 118) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;

  // Split into sentences preserving punctuation
  const sentences = clean.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [clean];
  let result = "";
  for (const rawS of sentences) {
    const s = rawS.trim();
    if (!s) continue;
    const candidate = result ? `${result} ${s}` : s;
    if (candidate.length <= maxLen) {
      result = candidate;
    } else if (!result) {
      // First sentence alone is longer than maxLen: trim cleanly at a word boundary
      let trimmed = s.slice(0, maxLen).trim();
      const lastSpace = trimmed.lastIndexOf(" ");
      if (lastSpace > maxLen * 0.55) trimmed = trimmed.slice(0, lastSpace).trim();
      return `${trimmed.replace(/[,;:\s]+$/, "")}…`;
    } else {
      break;
    }
  }
  return result;
}

export function ensureShareCardFontsLoaded() {
  if (typeof document === "undefined") return;
  if (document.getElementById("scribe-share-card-fonts")) return;
  const link = document.createElement("link");
  link.id = "scribe-share-card-fonts";
  link.rel = "stylesheet";
  link.href = SHARE_CARD_GOOGLE_FONTS_URL;
  document.head.appendChild(link);
}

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

function getEffectiveTheme(theme, cinematic) {
  if (!cinematic) return theme;
  return {
    ...theme,
    cardBg: theme.isLight ? "rgba(255, 255, 255, 0.84)" : theme.cardBg,
  };
}

function drawBookCover3D(ctx, img, x, y, w, h, theme, fontPack) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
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
    ctx.font = `800 ${Math.round(w * 0.3)}px ${fontPack.titleFamily}`;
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

function drawBackgroundAndFrame(ctx, W, H, theme, coverForCinematic = null) {
  if (coverForCinematic) {
    ctx.save();
    ctx.filter = "blur(28px)";
    drawImageCoverFit(ctx, coverForCinematic, -80, -80, W + 160, H + 160);
    ctx.restore();

    const stops = theme.cinematicScrim || [
      "rgba(12, 9, 10, 0.62)",
      "rgba(16, 11, 10, 0.72)",
      "rgba(10, 8, 8, 0.88)",
    ];
    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, stops[0]);
    scrim.addColorStop(0.5, stops[1]);
    scrim.addColorStop(1, stops[2]);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);

    if (theme.isNotebook) {
      ctx.save();
      ctx.fillStyle = "rgba(204, 224, 255, 0.42)";
      ctx.beginPath();
      ctx.arc(W - 60, 40, 220, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 214, 206, 0.38)";
      ctx.beginPath();
      ctx.arc(40, H - 60, 200, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(231, 221, 255, 0.40)";
      ctx.beginPath();
      ctx.arc(W - 10, H - 310, 140, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, theme.bgStops[0]);
    bg.addColorStop(0.55, theme.bgStops[1]);
    bg.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (theme.isNotebook) {
      // Subtle ruled notebook paper lines
      ctx.save();
      ctx.strokeStyle = "rgba(33, 70, 154, 0.065)";
      ctx.lineWidth = 1.5;
      for (let y = 44; y < H; y += 46) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      // Subtle coral margin rule
      ctx.strokeStyle = "rgba(227, 100, 108, 0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(68, 0);
      ctx.lineTo(68, H);
      ctx.stroke();

      // Soft luminous pastel corner orbs
      ctx.fillStyle = "rgba(204, 224, 255, 0.68)";
      ctx.beginPath();
      ctx.arc(W - 60, 40, 210, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 214, 206, 0.58)";
      ctx.beginPath();
      ctx.arc(40, H - 60, 195, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(231, 221, 255, 0.58)";
      ctx.beginPath();
      ctx.arc(W - 10, H - 310, 130, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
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
    }
  }

  // Outer editorial hairline frame
  ctx.save();
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 30);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawTopBar(ctx, W, topY, theme, fontPack, labelText, pillText) {
  const padX = 86;

  drawRoundedRect(ctx, padX, topY, 56, 56, 15);
  ctx.fillStyle = theme.markBg;
  ctx.fill();

  ctx.fillStyle = theme.markInk;
  ctx.font = `900 30px ${fontPack.titleFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("S.", padX + 28, topY + 30);

  ctx.fillStyle = theme.ink;
  ctx.font = `800 22px ${fontPack.uiFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(labelText, padX + 74, topY + 29);

  if (pillText) {
    ctx.font = `800 18px ${fontPack.uiFamily}`;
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

function wrapRawLines(ctx, text, maxWidth) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitTitleLines(ctx, text, maxWidth, startSize, minSize, weight, family, maxLines = 2) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return { fontSize: startSize, lines: [] };

  for (let size = startSize; size >= minSize; size -= 3) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrapRawLines(ctx, clean, maxWidth);
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    if (lines.length <= maxLines && widest <= maxWidth) {
      return { fontSize: size, lines };
    }
  }

  ctx.font = `${weight} ${minSize}px ${family}`;
  const fallbackLines = wrapRawLines(ctx, clean, maxWidth);
  return {
    fontSize: minSize,
    lines: fallbackLines.slice(0, maxLines + 1),
  };
}

function drawProminentFooter(ctx, W, H, theme, fontPack, isStory, ctaLabel, socialHandle = "") {
  const padX = 86;
  const pillW = W - padX * 2;
  const pillH = isStory ? 76 : 62;
  const pillY = isStory ? H - 196 : H - 156;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, padX, pillY, pillW, pillH, 999);
  ctx.fillStyle = theme.pillBg;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = theme.pillInk;
  ctx.font = `800 ${isStory ? 28 : 24}px ${fontPack.uiFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ctaLabel, W / 2, pillY + pillH / 2 + 1);

  const cleanHandle = String(socialHandle || "").trim();
  const metaParts = ["Google Play: Scribe Stories", "Reklamsız & VPN'siz"];
  if (cleanHandle) metaParts.push(cleanHandle);

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `700 ${isStory ? 19 : 17}px ${fontPack.uiFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(metaParts.join(" · "), W / 2, pillY + pillH + (isStory ? 38 : 30));
}

function normalizeHandle(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export async function renderShareCardToCanvas(canvas, options) {
  if (!canvas) return;
  const {
    mode = "book",
    format = "story",
    themeId = "terracotta",
    fontId = "classic",
    bookLayout = "classic",
    quoteScale = "md",
    showChapterCount = true,
    socialHandle = "",
    book = null,
    books = [],
    author = {},
    quoteText = "",
    hookText = "",
    badgeText = "SCRIBE'DA YAYINDA",
    authorMotto = "Kelimelerimle dünyalar kuruyorum.",
  } = options;

  ensureShareCardFontsLoaded();

  const fmt = SHARE_CARD_FORMATS[format] || SHARE_CARD_FORMATS.story;
  const baseTheme = SHARE_CARD_THEMES[themeId] || SHARE_CARD_THEMES.terracotta;
  const fontPack = SHARE_CARD_FONTS[fontId] || SHARE_CARD_FONTS.classic;
  const scaleObj = QUOTE_SCALE_PRESETS.find((q) => q.id === quoteScale) || QUOTE_SCALE_PRESETS[1];
  const isStory = fmt.id === "story";
  const W = fmt.width;
  const H = fmt.height;
  const formattedHandle = normalizeHandle(socialHandle);

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (typeof document !== "undefined" && document.fonts) {
    try {
      await Promise.race([
        Promise.allSettled([
          ...fontPack.loadSpecs.map((spec) => document.fonts.load(spec)),
          document.fonts.ready,
        ]),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch {
      // ignore font wait errors
    }
  }

  if (mode === "book") {
    const activeBook = book || books[0] || {};
    const coverImg = await loadImageForCanvas(activeBook.cover_url || activeBook.cover_image);
    const useCinematic = bookLayout === "cinematic" && Boolean(coverImg);
    const theme = getEffectiveTheme(baseTheme, useCinematic);

    drawBackgroundAndFrame(ctx, W, H, theme, useCinematic ? coverImg : null);
    drawTopBar(ctx, W, isStory ? 92 : 84, theme, fontPack, "SCRIBE STORIES", badgeText);

    const rawGenre = (activeBook.category || activeBook.genre || "").split("/")[0].trim();
    const chCount = Number(activeBook.chapter_count) || 0;
    const authorLabel = activeBook.author_username || author.username || "Scribe Yazarı";
    const titleStr = (activeBook.title || "Scribe Hikâyesi").trim();
    const effectiveQuote =
      quoteText.trim() ||
      extractShortHook(activeBook.description || "", 118) ||
      "Scribe’da seni bekleyen bu yeni hikâyenin ilk bölümünü hemen keşfet.";
    const cleanHook = String(hookText || "").trim();
    const ctaBottomReserved = isStory ? 236 : 190;

    // LAYOUT: ALINTI ODAKLI (QUOTE FOCUS)
    if (bookLayout === "quote_focus") {
      const padX = 96;
      let topContentY = isStory ? 210 : 178;

      if (cleanHook) {
        ctx.fillStyle = theme.accent;
        ctx.font = `italic 600 ${isStory ? 30 : 25}px ${fontPack.titleFamily}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        const hookLines = wrapLines(ctx, cleanHook, W - padX * 2, 1);
        if (hookLines[0]) {
          ctx.fillText(hookLines[0], padX, topContentY);
          topContentY += isStory ? 54 : 44;
        }
      }

      // Decorative oversized quote glyph
      ctx.save();
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.24;
      ctx.font = `800 ${isStory ? 210 : 160}px ${fontPack.titleFamily}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("“", padX - 10, topContentY - 30);
      ctx.restore();

      const baseQSize = (isStory ? 58 : 46) + fontPack.quoteSizeBonus;
      const qSize = Math.round(baseQSize * scaleObj.factor);
      const qLineH = Math.round(qSize * 1.36);
      const qPrefix = fontPack.quoteItalic ? "italic " : "";
      ctx.font = `${qPrefix}${fontPack.quoteWeight} ${qSize}px ${fontPack.quoteFamily}`;
      const maxQLines = isStory ? 6 : 4;
      const quoteLines = wrapLines(ctx, effectiveQuote, W - padX * 2, maxQLines);

      const quoteBlockH = quoteLines.length * qLineH;
      const bottomCardH = isStory ? 296 : 248;
      const bottomCardY = H - ctaBottomReserved - bottomCardH;
      const availableTop = bottomCardY - topContentY - 36;
      const quoteStartY = topContentY + Math.max(46, (availableTop - quoteBlockH) / 2);

      ctx.fillStyle = theme.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      quoteLines.forEach((line, idx) => {
        ctx.fillText(line, padX, quoteStartY + idx * qLineH);
      });

      // Thin accent line under quote
      const divY = Math.min(bottomCardY - 40, quoteStartY + quoteBlockH + 30);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(padX, divY);
      ctx.lineTo(padX + 92, divY);
      ctx.stroke();

      // Horizontal book card at bottom
      drawRoundedRect(ctx, padX, bottomCardY, W - padX * 2, bottomCardH, 28);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      const miniW = isStory ? 156 : 128;
      const miniH = Math.round(miniW * 1.5);
      const miniX = padX + 32;
      const miniY = bottomCardY + (bottomCardH - miniH) / 2;
      drawBookCover3D(ctx, coverImg, miniX, miniY, miniW, miniH, theme, fontPack);

      const textX = miniX + miniW + 36;
      const textMaxW = W - padX - 34 - textX;
      let ty = miniY + 8;

      const metaBits = [];
      if (rawGenre) metaBits.push(rawGenre.toLocaleUpperCase("tr-TR"));
      if (showChapterCount && chCount > 0) metaBits.push(`${chCount} BÖLÜM`);
      if (metaBits.length > 0) {
        ctx.fillStyle = theme.accent;
        ctx.font = `800 17px ${fontPack.uiFamily}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(metaBits.join(" · "), textX, ty);
        ty += 32;
      }

      const fittedMiniTitle = fitTitleLines(
        ctx,
        titleStr,
        textMaxW,
        isStory ? 44 : 36,
        24,
        fontPack.titleWeight,
        fontPack.titleFamily,
        2
      );
      ctx.fillStyle = theme.ink;
      ctx.font = `${fontPack.titleWeight} ${fittedMiniTitle.fontSize}px ${fontPack.titleFamily}`;
      const tLineH = Math.round(fittedMiniTitle.fontSize * 1.16);
      fittedMiniTitle.lines.forEach((line, i) => {
        ctx.fillText(line, textX, ty + i * tLineH);
      });
      ty += fittedMiniTitle.lines.length * tLineH + 12;

      ctx.fillStyle = theme.inkMuted;
      ctx.font = `700 ${isStory ? 24 : 20}px ${fontPack.uiFamily}`;
      ctx.fillText(`— ${authorLabel}`, textX, ty);

      drawProminentFooter(
        ctx,
        W,
        H,
        theme,
        fontPack,
        isStory,
        "Scribe'da Ücretsiz Oku · scribetr.com",
        formattedHandle
      );
      return;
    }

    // LAYOUT: CLASSIC (VITRIN) OR CINEMATIC
    let topCursorY = isStory ? 186 : 162;

    if (cleanHook) {
      ctx.fillStyle = theme.accent;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const hookSize = isStory ? 35 : 27;
      ctx.font = `italic 600 ${hookSize}px ${fontPack.titleFamily}`;
      const hookLines = wrapLines(ctx, cleanHook, W - 180, 1);
      if (hookLines[0]) {
        ctx.fillText(hookLines[0], W / 2, topCursorY);
        topCursorY += isStory ? 64 : 46;
      }
    } else {
      topCursorY += isStory ? 24 : 16;
    }

    const coverW = isStory ? (cleanHook ? 496 : 520) : (cleanHook ? 336 : 360);
    const coverH = Math.round(coverW * 1.5);
    const coverX = (W - coverW) / 2;
    const coverY = topCursorY;
    drawBookCover3D(ctx, coverImg, coverX, coverY, coverW, coverH, theme, fontPack);

    let cursorY = coverY + coverH + (isStory ? 44 : 28);

    // Genre + optional chapter count pill
    const pillParts = [];
    if (rawGenre) pillParts.push(rawGenre.toLocaleUpperCase("tr-TR"));
    if (showChapterCount && chCount > 0) pillParts.push(`${chCount} BÖLÜM`);
    if (pillParts.length > 0) {
      const pillLabel = pillParts.join(" · ");
      ctx.font = `800 17px ${fontPack.uiFamily}`;
      const gw = ctx.measureText(pillLabel).width + 40;
      const gh = 38;
      drawRoundedRect(ctx, (W - gw) / 2, cursorY, gw, gh, 999);
      ctx.fillStyle = theme.accentSoft;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pillLabel, W / 2, cursorY + gh / 2 + 1);
      cursorY += gh + (isStory ? 22 : 16);
    }

    // Auto-fitting book title (ZERO ellipsis truncation!)
    const fittedTitle = fitTitleLines(
      ctx,
      titleStr,
      W - 180,
      isStory ? 62 : 48,
      30,
      fontPack.titleWeight,
      fontPack.titleFamily,
      2
    );
    ctx.fillStyle = theme.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = `${fontPack.titleWeight} ${fittedTitle.fontSize}px ${fontPack.titleFamily}`;
    const titleLineH = Math.round(fittedTitle.fontSize * 1.14);
    fittedTitle.lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, cursorY + i * titleLineH);
    });
    cursorY += fittedTitle.lines.length * titleLineH + (isStory ? 12 : 8);

    // Author
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isStory ? 27 : 22}px ${fontPack.uiFamily}`;
    ctx.fillText(`— ${authorLabel}`, W / 2, cursorY);
    cursorY += isStory ? 56 : 42;

    // Larger, punchier quote card dynamically fitted above prominent CTA pill
    const maxCardBottom = H - ctaBottomReserved;
    const availH = maxCardBottom - cursorY;
    if (availH >= 104) {
      const cardX = 96;
      const cardW = W - 192;
      const baseQSize = (isStory ? 37 : 29) + fontPack.quoteSizeBonus;
      const qFontSize = Math.round(baseQSize * scaleObj.factor);
      const qLineH = Math.round(qFontSize * 1.4);
      const qPrefix = fontPack.quoteItalic ? "italic " : "";
      ctx.font = `${qPrefix}${fontPack.quoteWeight} ${qFontSize}px ${fontPack.quoteFamily}`;
      const maxQLines = isStory ? 4 : 3;
      const quoteLines = wrapLines(ctx, `“${effectiveQuote}”`, cardW - 92, maxQLines);
      const padV = isStory ? 34 : 22;
      const cardH = Math.min(availH, Math.max(104, quoteLines.length * qLineH + padV * 2));

      drawRoundedRect(ctx, cardX, cursorY, cardW, cardH, 26);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawRoundedRect(ctx, cardX, cursorY + 20, 7, cardH - 40, 4);
      ctx.fillStyle = theme.accentSecondary || theme.accent;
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

    drawProminentFooter(
      ctx,
      W,
      H,
      theme,
      fontPack,
      isStory,
      "Scribe'da Ücretsiz Oku · scribetr.com",
      formattedHandle
    );
    return;
  }

  // AUTHOR CARD MODE
  drawBackgroundAndFrame(ctx, W, H, baseTheme, null);
  drawTopBar(ctx, W, isStory ? 92 : 84, baseTheme, fontPack, "SCRIBE YAZARI", "YAZAR KARTI");

  const authorName = (author.username || "Scribe Yazarı").trim();
  const avatarImg = await loadImageForCanvas(author.avatarUrl || author.avatar_url);

  const centerX = W / 2;
  const avatarR = isStory ? 116 : 92;
  const avatarCY = isStory ? 404 : 318;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, avatarCY, avatarR + 12, 0, Math.PI * 2);
  ctx.strokeStyle = baseTheme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, avatarCY, avatarR, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    drawImageCoverFit(ctx, avatarImg, centerX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
  } else {
    ctx.fillStyle = baseTheme.accentSoft;
    ctx.fillRect(centerX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
    ctx.fillStyle = baseTheme.accent;
    ctx.font = `800 ${Math.round(avatarR * 0.88)}px ${fontPack.titleFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((authorName[0] || "S").toLocaleUpperCase("tr-TR"), centerX, avatarCY + 4);
  }
  ctx.restore();

  let cursorY = avatarCY + avatarR + (isStory ? 66 : 46);

  ctx.fillStyle = baseTheme.accent;
  ctx.font = `800 ${isStory ? 24 : 20}px ${fontPack.uiFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("BEN BİR SCRIBE YAZARIYIM", centerX, cursorY);
  cursorY += isStory ? 54 : 42;

  const fittedAuthorName = fitTitleLines(
    ctx,
    authorName,
    W - 180,
    isStory ? 74 : 58,
    36,
    fontPack.titleWeight,
    fontPack.titleFamily,
    2
  );
  ctx.fillStyle = baseTheme.ink;
  ctx.font = `${fontPack.titleWeight} ${fittedAuthorName.fontSize}px ${fontPack.titleFamily}`;
  const nameLineH = Math.round(fittedAuthorName.fontSize * 1.12);
  fittedAuthorName.lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, cursorY + idx * nameLineH);
  });
  cursorY += fittedAuthorName.lines.length * nameLineH + (isStory ? 34 : 26);

  ctx.strokeStyle = baseTheme.accentSecondary || baseTheme.accent;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(centerX - 64, cursorY);
  ctx.lineTo(centerX + 64, cursorY);
  ctx.stroke();
  cursorY += isStory ? 44 : 32;

  const finalMotto = (authorMotto || "Kelimelerimle dünyalar kuruyorum.").trim();
  const baseMottoSize = (isStory ? 38 : 31) + Math.round(fontPack.quoteSizeBonus * 0.8);
  const mottoSize = Math.round(baseMottoSize * scaleObj.factor);
  ctx.fillStyle = baseTheme.inkMuted;
  const mPrefix = fontPack.quoteItalic ? "italic " : "";
  ctx.font = `${mPrefix}${fontPack.quoteWeight} ${mottoSize}px ${fontPack.quoteFamily}`;
  const mottoLines = wrapLines(ctx, `“${finalMotto}”`, W - 210, 3);
  const mottoLineH = Math.round(mottoSize * 1.38);
  mottoLines.forEach((line, idx) => {
    ctx.fillText(line, centerX, cursorY + idx * mottoLineH);
  });
  cursorY += mottoLines.length * mottoLineH + (isStory ? 76 : 48);

  const shelfBooks = (books || []).slice(0, 3);
  if (shelfBooks.length > 0) {
    ctx.fillStyle = baseTheme.accent;
    ctx.font = `800 18px ${fontPack.uiFamily}`;
    ctx.fillText(
      books.length === 1 ? "YAYINDAKİ ESERİM" : `YAYINDAKİ ESERLERİM (${books.length})`,
      centerX,
      cursorY
    );
    cursorY += 44;

    const loadedCovers = await Promise.all(
      shelfBooks.map((b) => loadImageForCanvas(b.cover_url || b.cover_image))
    );

    const thumbW =
      shelfBooks.length === 1
        ? isStory ? 250 : 196
        : shelfBooks.length === 2
        ? isStory ? 210 : 172
        : isStory ? 186 : 154;
    const thumbH = Math.round(thumbW * 1.5);
    const gap = shelfBooks.length === 3 ? 34 : 42;
    const totalW = shelfBooks.length * thumbW + (shelfBooks.length - 1) * gap;
    const startX = (W - totalW) / 2;

    shelfBooks.forEach((b, i) => {
      const bx = startX + i * (thumbW + gap);
      drawBookCover3D(ctx, loadedCovers[i], bx, cursorY, thumbW, thumbH, baseTheme, fontPack);

      ctx.fillStyle = baseTheme.ink;
      ctx.font = `700 ${isStory ? 20 : 17}px ${fontPack.titleFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const captionLines = wrapLines(ctx, b.title || "", thumbW + 14, 1);
      if (captionLines[0]) {
        ctx.fillText(captionLines[0], bx + thumbW / 2, cursorY + thumbH + 18);
      }
    });
  }

  drawProminentFooter(
    ctx,
    W,
    H,
    baseTheme,
    fontPack,
    isStory,
    "Scribe'da Eserlerimi Oku · scribetr.com",
    formattedHandle
  );
}
