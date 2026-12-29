// Ortak Çapraz Platform Bölüm Biçimlendirme Yardımcısı (Web + Mobil)
// Desteklenen blok etiketleri: [center]...[/center], [right]...[/right], [left]...[/left], [justify]...[/justify], [h]...[/h], [img]URL[/img]
// Desteklenen satır içi işaretler: **kalın**, *italik*, __altı çizili__

export const MAX_CHAPTER_IMAGES = 5;

const ALIGN_TAGS = ["center", "right", "left", "justify"];
const BLOCK_TAG_RE = /^\[(center|right|left|justify|h)\]([\s\S]*)\[\/\1\]$/i;
const IMG_TAG_RE = /^\[img\](https?:\/\/[^\s\[\]]+)\[\/img\]$/i;
const ABBREVS = ["dr", "prof", "av", "vb", "vs", "al"];

export function isSafeImageUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function countChapterImages(content) {
  if (!content || typeof content !== "string") return 0;
  const matches = content.match(/\[img\]https?:\/\/[^\s\[\]]+\[\/img\]/gi);
  return matches ? matches.length : 0;
}

export function parseMusicEmbed(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;

  const host = parsed.hostname.toLowerCase();

  // YouTube
  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be"
  ) {
    let videoId = "";
    if (host === "youtu.be") {
      videoId = parsed.pathname.replace(/^\//, "").split("/")[0];
    } else if (parsed.pathname.startsWith("/shorts/")) {
      videoId = parsed.pathname.split("/shorts/")[1]?.split("/")[0] || "";
    } else if (parsed.pathname.startsWith("/embed/")) {
      videoId = parsed.pathname.split("/embed/")[1]?.split("/")[0] || "";
    } else {
      videoId = parsed.searchParams.get("v") || "";
    }

    if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    return {
      provider: "youtube",
      label: "YouTube",
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      openUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  // Spotify
  if (host === "open.spotify.com") {
    const match = parsed.pathname.match(/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode)\/([a-zA-Z0-9]+)/i);
    if (!match) return null;
    const type = match[1].toLowerCase();
    const id = match[2];
    return {
      provider: "spotify",
      label: "Spotify",
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator`,
      openUrl: `https://open.spotify.com/${type}/${id}`,
    };
  }

  return null;
}

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function stripRichFormatting(text) {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/\[img\][\s\S]*?\[\/img\]/gi, "")
    .replace(/\[\/?(center|right|left|justify|h)\]/gi, "")
    .replace(/\*\*([\s\S]*?)\*\*/g, "$1")
    .replace(/__([\s\S]*?)__/g, "$1")
    .replace(/\*([^*\n]+?)\*/g, "$1");
}

export function parseParagraphMeta(rawBlock) {
  let text = String(rawBlock || "").trim();
  const imgMatch = text.match(IMG_TAG_RE);
  if (imgMatch && isSafeImageUrl(imgMatch[1])) {
    return { text: "", align: "center", isHeading: false, imageUrl: imgMatch[1].trim() };
  }

  let align = null;
  let isHeading = false;

  // İç içe blok etiketlerini soy (ör. [center][h]...[/h][/center] veya [h][center]...[/center][/h])
  for (let i = 0; i < 4; i++) {
    const match = text.match(BLOCK_TAG_RE);
    if (!match) break;
    const tag = match[1].toLowerCase();
    if (tag === "h") {
      isHeading = true;
    } else if (ALIGN_TAGS.includes(tag) && !align) {
      align = tag;
    }
    text = match[2].trim();
  }

  return { text, align, isHeading, imageUrl: null };
}

export function parseInlineTokens(input) {
  const text = String(input || "");
  if (!text) return [];

  const tokens = [];
  let i = 0;
  let bold = false;
  let italic = false;
  let underline = false;
  let buf = "";

  const flush = () => {
    if (buf) {
      tokens.push({ text: buf, bold, italic, underline });
      buf = "";
    }
  };

  while (i < text.length) {
    // Bold: **
    if (text[i] === "*" && text[i + 1] === "*") {
      if (bold) {
        flush();
        bold = false;
        i += 2;
        continue;
      }
      const closeIdx = text.indexOf("**", i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        flush();
        bold = true;
        i += 2;
        continue;
      }
    }

    // Underline: __
    if (text[i] === "_" && text[i + 1] === "_") {
      if (underline) {
        flush();
        underline = false;
        i += 2;
        continue;
      }
      const closeIdx = text.indexOf("__", i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        flush();
        underline = true;
        i += 2;
        continue;
      }
    }

    // Italic: *
    if (text[i] === "*" && text[i + 1] !== "*") {
      if (italic) {
        flush();
        italic = false;
        i += 1;
        continue;
      }
      // Sonraki tekli '*' karakterini bul (çift '**' olmayan)
      let closeIdx = -1;
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === "\n") break;
        if (text[j] === "*") {
          if (text[j + 1] === "*") {
            j += 1; // '**' atla
          } else {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx !== -1 && closeIdx > i + 1) {
        flush();
        italic = true;
        i += 1;
        continue;
      }
    }

    buf += text[i];
    i += 1;
  }

  flush();
  return tokens;
}

function tokensToSafeHtml(text) {
  const tokens = parseInlineTokens(text);
  if (tokens.length === 0) return "";
  return tokens
    .map((tok) => {
      let html = escapeHtml(tok.text).replace(/\r?\n/g, "<br>");
      if (tok.underline) html = `<u>${html}</u>`;
      if (tok.italic) html = `<em>${html}</em>`;
      if (tok.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

export function deserializeToEditorHtml(content) {
  if (!content || typeof content !== "string" || !content.trim()) return "";

  const blocks = content.split(/\r?\n\s*\r?\n/);
  const htmlParts = [];

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    const { text, align, isHeading, imageUrl } = parseParagraphMeta(trimmed);
    if (imageUrl) {
      const safeUrl = escapeHtml(imageUrl);
      htmlParts.push(
        `<figure class="cre-img-block" contenteditable="false" data-img-url="${safeUrl}"><img src="${safeUrl}" alt="Bölüm görseli" draggable="false" /><button type="button" class="cre-img-remove" data-remove-img="true" title="Görseli kaldır">Görseli Kaldır</button></figure>`
      );
      continue;
    }

    const innerHtml = tokensToSafeHtml(text);
    if (!innerHtml) continue;

    if (isHeading) {
      const targetAlign = align || "center";
      htmlParts.push(`<h3 style="text-align: ${targetAlign};">${innerHtml}</h3>`);
    } else if (align) {
      htmlParts.push(`<p style="text-align: ${align};">${innerHtml}</p>`);
    } else {
      htmlParts.push(`<p>${innerHtml}</p>`);
    }
  }

  return htmlParts.join("");
}

function readNodeAlign(el) {
  if (!el || el.nodeType !== 1) return null;
  const raw = (el.style?.textAlign || el.getAttribute?.("align") || "").toLowerCase().trim();
  if (raw === "center" || raw === "right" || raw === "left" || raw === "justify") {
    return raw;
  }
  return null;
}

function serializeInlineNode(node, state = { bold: false, italic: false, underline: false }) {
  if (!node) return "";

  if (node.nodeType === 3) {
    const text = (node.nodeValue || "").replace(/\u00a0/g, " ");
    if (!text) return "";
    let out = text;
    if (state.underline) out = `__${out}__`;
    if (state.italic) out = `*${out}*`;
    if (state.bold) out = `**${out}**`;
    return out;
  }

  if (node.nodeType !== 1) return "";

  const tag = node.tagName.toUpperCase();
  if (tag === "BR") return "\n";

  const nextState = { ...state };
  if (tag === "STRONG" || tag === "B") nextState.bold = true;
  if (tag === "EM" || tag === "I") nextState.italic = true;
  if (tag === "U") nextState.underline = true;

  const fontWeight = (node.style?.fontWeight || "").toString().toLowerCase();
  if (fontWeight === "bold" || fontWeight === "bolder" || Number(fontWeight) >= 600) {
    nextState.bold = true;
  }
  const fontStyle = (node.style?.fontStyle || "").toLowerCase();
  if (fontStyle === "italic" || fontStyle === "oblique") {
    nextState.italic = true;
  }
  const textDeco = (node.style?.textDecoration || node.style?.textDecorationLine || "").toLowerCase();
  if (textDeco.includes("underline")) {
    nextState.underline = true;
  }

  let inner = "";
  for (const child of node.childNodes) {
    inner += serializeInlineNode(child, nextState);
  }
  return inner;
}

function mergeAdjacentMarkers(text) {
  return text
    .replace(/\*\*\*\*/g, "")
    .replace(/____/g, "")
    .replace(/\*\*(\s*)\*\*/g, "$1")
    .replace(/__(\s*)__/g, "$1");
}

function wrapBlockText(text, align, isHeading) {
  const cleaned = mergeAdjacentMarkers(text).replace(/[ \t]+\n/g, "\n").trim();
  if (!cleaned) return "";

  let out = cleaned;
  if (isHeading) {
    out = `[h]${out}[/h]`;
    if (align && align !== "center") {
      out = `[${align}]${out}[/${align}]`;
    }
  } else if (align && align !== "left") {
    out = `[${align}]${out}[/${align}]`;
  }
  return out;
}

const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI"]);

export function serializeEditorDom(rootEl) {
  if (!rootEl) return "";

  const blocks = [];
  let inlineBuffer = "";

  const flushInlineBuffer = () => {
    const trimmed = mergeAdjacentMarkers(inlineBuffer).trim();
    if (trimmed) blocks.push(trimmed);
    inlineBuffer = "";
  };

  for (const child of rootEl.childNodes) {
    if (child.nodeType === 3) {
      inlineBuffer += (child.nodeValue || "").replace(/\u00a0/g, " ");
      continue;
    }

    if (child.nodeType !== 1) continue;
    const tag = child.tagName.toUpperCase();

    if (tag === "FIGURE") {
      flushInlineBuffer();
      const imgUrl =
        child.getAttribute?.("data-img-url") ||
        child.querySelector?.("img")?.getAttribute?.("src") ||
        "";
      if (isSafeImageUrl(imgUrl)) {
        blocks.push(`[img]${imgUrl.trim()}[/img]`);
      }
      continue;
    }

    if (tag === "IMG") {
      flushInlineBuffer();
      const imgUrl = child.getAttribute?.("src") || "";
      if (isSafeImageUrl(imgUrl)) {
        blocks.push(`[img]${imgUrl.trim()}[/img]`);
      }
      continue;
    }

    if (BLOCK_TAGS.has(tag)) {
      flushInlineBuffer();
      const isHeading = /^H[1-6]$/.test(tag);
      const align = readNodeAlign(child);

      let inner = "";
      for (const grand of child.childNodes) {
        if (grand.nodeType === 1 && grand.tagName.toUpperCase() === "FIGURE") {
          const wrappedPrev = wrapBlockText(inner, align, isHeading);
          if (wrappedPrev) blocks.push(wrappedPrev);
          inner = "";
          const imgUrl =
            grand.getAttribute?.("data-img-url") ||
            grand.querySelector?.("img")?.getAttribute?.("src") ||
            "";
          if (isSafeImageUrl(imgUrl)) {
            blocks.push(`[img]${imgUrl.trim()}[/img]`);
          }
        } else if (grand.nodeType === 1 && BLOCK_TAGS.has(grand.tagName.toUpperCase())) {
          const nestedIsHeading = /^H[1-6]$/.test(grand.tagName.toUpperCase());
          const nestedAlign = readNodeAlign(grand) || align;
          const nestedText = serializeInlineNode(grand);
          const wrapped = wrapBlockText(nestedText, nestedAlign, isHeading || nestedIsHeading);
          if (wrapped) blocks.push(wrapped);
        } else {
          inner += serializeInlineNode(grand);
        }
      }

      const wrapped = wrapBlockText(inner, align, isHeading);
      if (wrapped) blocks.push(wrapped);
    } else if (tag === "BR") {
      inlineBuffer += "\n";
    } else {
      inlineBuffer += serializeInlineNode(child);
    }
  }

  flushInlineBuffer();
  return blocks.join("\n\n");
}

function splitPlainBlockIntoSentences(block) {
  const oneLine = block.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
  if (!oneLine) return [];
  const rawSentences = oneLine.split(/(?<=[.!?…]["'”’)]?)\s+/);

  const merged = [];
  for (let i = 0; i < rawSentences.length; i++) {
    const s = rawSentences[i].trim();
    if (!s) continue;

    const lastWord = s.replace(/[.!?…]+$/, "").split(/\s+/).pop()?.toLowerCase() || "";
    if (ABBREVS.includes(lastWord) && i < rawSentences.length - 1) {
      rawSentences[i + 1] = s + " " + rawSentences[i + 1];
    } else {
      merged.push(s);
    }
  }
  return merged;
}

export function splitRichReaderParagraphs(content) {
  if (!content || typeof content !== "string") return [];

  const blocks = content.split(/\r?\n\s*\r?\n/);
  const result = [];

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    const meta = parseParagraphMeta(trimmed);
    if (meta.imageUrl) {
      result.push({
        text: "",
        align: "center",
        isHeading: false,
        imageUrl: meta.imageUrl,
      });
      continue;
    }

    const hasBlockFormatting = Boolean(meta.align || meta.isHeading);

    if (hasBlockFormatting) {
      // Etiketli (ortalanmış/sağa yaslı/başlık) blokları tek parça koru
      result.push({
        text: meta.text,
        align: meta.align || (meta.isHeading ? "center" : null),
        isHeading: meta.isHeading,
        imageUrl: null,
      });
    } else if (blocks.length === 1 && trimmed.length > 500 && !/[*_]/.test(trimmed)) {
      // Yalnızca tek bir dev düz metin duvarı varsa okunabilirlik için cümlelere böl
      const sentences = splitPlainBlockIntoSentences(trimmed);
      for (const s of sentences) {
        result.push({ text: s, align: null, isHeading: false, imageUrl: null });
      }
    } else {
      // Yazarın paragraf bütünlüğünü ve çok cümleli *italik* / **kalın** biçimlendirmesini koru
      result.push({ text: trimmed, align: null, isHeading: false, imageUrl: null });
    }
  }

  if (result.length === 0 && content.trim()) {
    return [{ text: content.trim(), align: null, isHeading: false, imageUrl: null }];
  }

  return result;
}

export function getChapterTextStats(content) {
  const plain = stripRichFormatting(content || "");
  const trimmed = plain.trim();
  const characters = plain.length;
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const estimatedPages = words === 0 ? 0 : Math.max(1, Math.ceil(words / 250));
  const readMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
  return { words, characters, estimatedPages, readMinutes };
}
