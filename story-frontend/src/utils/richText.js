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
  let text = String(rawBlock || "")
    .replace(/\[(center|right|left|justify|h)\]\s*\[\/\1\]/gi, "")
    .trim();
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
    // Bold + Italic birlikte açılıp kapanma: ***
    if (text[i] === "*" && text[i + 1] === "*" && text[i + 2] === "*") {
      if (bold && italic) {
        flush();
        bold = false;
        italic = false;
        i += 3;
        continue;
      }
      if (!bold && !italic) {
        const closeTriple = text.indexOf("***", i + 3);
        if (closeTriple !== -1 && closeTriple > i + 3) {
          flush();
          bold = true;
          italic = true;
          i += 3;
          continue;
        }
      }
    }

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
      // Sonraki tekli '*' karakterini bul (çift '**' olmayan, '***' ise 3. '*' geçerli kapanıştır)
      let closeIdx = -1;
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === "\n") break;
        if (text[j] === "*") {
          if (text[j + 1] === "*" && text[j + 2] === "*") {
            closeIdx = j + 2;
            break;
          }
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

// ===========================================================
// TIPTAP / PROSEMIRROR JSON DÖNÜŞTÜRÜCÜLERİ (FAZ 1)
// ===========================================================

function tokenToTiptapNodes(tok) {
  const marks = [];
  if (tok.bold) marks.push({ type: "bold" });
  if (tok.italic) marks.push({ type: "italic" });
  if (tok.underline) marks.push({ type: "underline" });

  const parts = String(tok.text || "").split(/\r?\n/);
  const nodes = [];
  for (let i = 0; i < parts.length; i++) {
    const segment = parts[i];
    if (segment) {
      const node = { type: "text", text: segment };
      if (marks.length > 0) node.marks = marks;
      nodes.push(node);
    }
    if (i < parts.length - 1) {
      nodes.push({ type: "hardBreak" });
    }
  }
  return nodes;
}

export function deserializeToTiptapDoc(content) {
  if (!content || typeof content !== "string" || !content.trim()) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  const blocks = content.replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  const docContent = [];

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    const { text, align, isHeading, imageUrl } = parseParagraphMeta(trimmed);
    if (imageUrl) {
      docContent.push({
        type: "chapterImage",
        attrs: { src: imageUrl },
      });
      continue;
    }

    const tokens = parseInlineTokens(text);
    const inlineNodes = [];
    for (const tok of tokens) {
      inlineNodes.push(...tokenToTiptapNodes(tok));
    }

    if (inlineNodes.length === 0) continue;

    if (isHeading) {
      docContent.push({
        type: "heading",
        attrs: { level: 3, textAlign: align || "center" },
        content: inlineNodes,
      });
    } else {
      docContent.push({
        type: "paragraph",
        attrs: { textAlign: align || "left" },
        content: inlineNodes,
      });
    }
  }

  if (docContent.length === 0) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  return { type: "doc", content: docContent };
}

function getMarkFlags(marks) {
  let bold = false;
  let italic = false;
  let underline = false;
  if (Array.isArray(marks)) {
    for (const m of marks) {
      if (m?.type === "bold") bold = true;
      else if (m?.type === "italic") italic = true;
      else if (m?.type === "underline") underline = true;
    }
  }
  return { bold, italic, underline };
}

function wrapInlineRun(rawText, flags) {
  if (!rawText) return "";
  if (!flags.bold && !flags.italic && !flags.underline) return rawText;
  // Sadece boşluk içeren parçaları işaretlerle sarmalama
  if (!rawText.trim()) return rawText;

  // Baştaki ve sondaki boşlukları işaretlerin dışına çıkar
  const match = rawText.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const lead = match ? match[1] : "";
  const core = match ? match[2] : rawText;
  const trail = match ? match[3] : "";
  if (!core) return rawText;

  let wrapped = core;
  if (flags.underline) wrapped = `__${wrapped}__`;
  if (flags.italic) wrapped = `*${wrapped}*`;
  if (flags.bold) wrapped = `**${wrapped}**`;
  return lead + wrapped + trail;
}

function serializeTiptapLine(runs) {
  // Ardışık aynı mark setine sahip run'ları birleştir
  const merged = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.bold === r.bold &&
      prev.italic === r.italic &&
      prev.underline === r.underline
    ) {
      prev.text += r.text;
    } else {
      merged.push({ ...r });
    }
  }

  return merged
    .map((r) => wrapInlineRun(r.text, r))
    .join("")
    .replace(/[ \t]+$/g, "");
}

function serializeTiptapInlineNodes(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return "";
  const lines = [[]];

  for (const node of nodes) {
    if (!node) continue;
    if (node.type === "hardBreak") {
      lines.push([]);
      continue;
    }
    if (node.type === "text" && typeof node.text === "string") {
      const cleanText = node.text.replace(/\u00a0/g, " ");
      const flags = getMarkFlags(node.marks);
      const segments = cleanText.split(/\r?\n/);
      for (let i = 0; i < segments.length; i++) {
        if (segments[i]) {
          lines[lines.length - 1].push({ text: segments[i], ...flags });
        }
        if (i < segments.length - 1) {
          lines.push([]);
        }
      }
    }
  }

  return lines.map(serializeTiptapLine).join("\n");
}

export function serializeTiptapDoc(doc) {
  if (!doc || !Array.isArray(doc.content)) return "";

  const blocks = [];

  for (const node of doc.content) {
    if (!node) continue;

    if (node.type === "chapterImage") {
      const src = node.attrs?.src || "";
      if (isSafeImageUrl(src)) {
        blocks.push(`[img]${src.trim()}[/img]`);
      }
      continue;
    }

    if (node.type === "heading" || node.type === "paragraph") {
      const isHeading = node.type === "heading";
      const rawAlign = String(node.attrs?.textAlign || "").toLowerCase().trim();
      const align = ALIGN_TAGS.includes(rawAlign) ? rawAlign : null;
      const inner = serializeTiptapInlineNodes(node.content);
      const wrapped = wrapBlockText(inner, align, isHeading);
      if (wrapped) blocks.push(wrapped);
    }
  }

  return blocks.join("\n\n");
}

// ===========================================================
// WORD / GOOGLE DOCS / WEB GÜVENLİ YAPIŞTIRMA TEMİZLEYİCİ
// ===========================================================

const DROP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "META",
  "LINK",
  "TITLE",
  "NOSCRIPT",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "SVG",
  "IMG",
  "VIDEO",
  "AUDIO",
  "CANVAS",
  "FORM",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
  "HEAD",
]);

const PASTE_BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "LI",
  "PRE",
]);

function readStyleProp(styleStr, propName) {
  if (!styleStr) return "";
  const re = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, "i");
  const match = styleStr.match(re);
  return match ? match[1].trim().toLowerCase() : "";
}

function readPasteAlign(el) {
  if (!el || el.nodeType !== 1) return null;
  const styleAttr = el.getAttribute?.("style") || "";
  const raw = (
    el.style?.textAlign ||
    readStyleProp(styleAttr, "text-align") ||
    el.getAttribute?.("align") ||
    ""
  )
    .toLowerCase()
    .trim();
  if (raw === "center" || raw === "right" || raw === "left" || raw === "justify") {
    return raw;
  }
  return null;
}

function computeStyleState(el, parentState) {
  const tag = (el.tagName || "").toUpperCase();
  const styleAttr = el.getAttribute?.("style") || "";
  const fw = (
    el.style?.fontWeight ||
    readStyleProp(styleAttr, "font-weight") ||
    readStyleProp(styleAttr, "mso-bidi-font-weight") ||
    ""
  )
    .toString()
    .toLowerCase()
    .trim();
  const fs = (el.style?.fontStyle || readStyleProp(styleAttr, "font-style") || "")
    .toLowerCase()
    .trim();
  const td = (
    el.style?.textDecoration ||
    el.style?.textDecorationLine ||
    readStyleProp(styleAttr, "text-decoration") ||
    readStyleProp(styleAttr, "text-decoration-line") ||
    ""
  )
    .toLowerCase()
    .trim();

  const next = { ...parentState };

  // Google Docs <b style="font-weight:normal"> korumasını sağla!
  if (fw === "normal" || fw === "lighter" || (fw && /^\d+$/.test(fw) && Number(fw) < 600)) {
    next.bold = false;
  } else if (
    fw === "bold" ||
    fw === "bolder" ||
    (fw && /^\d+$/.test(fw) && Number(fw) >= 600) ||
    tag === "STRONG" ||
    tag === "B"
  ) {
    next.bold = true;
  }

  if (fs === "normal") {
    next.italic = false;
  } else if (fs === "italic" || fs === "oblique" || tag === "EM" || tag === "I") {
    next.italic = true;
  }

  if (td === "none") {
    next.underline = false;
  } else if (td.includes("underline") || tag === "U") {
    next.underline = true;
  }

  return next;
}

function sanitizeInlineChildren(node, state = { bold: false, italic: false, underline: false }) {
  if (!node) return "";

  if (node.nodeType === 3) {
    const raw = (node.nodeValue || "").replace(/\u00a0/g, " ");
    if (!raw) return "";
    let html = escapeHtml(raw);
    if (!raw.trim()) return html;
    if (state.underline) html = `<u>${html}</u>`;
    if (state.italic) html = `<em>${html}</em>`;
    if (state.bold) html = `<strong>${html}</strong>`;
    return html;
  }

  if (node.nodeType !== 1) return "";
  const tag = (node.tagName || "").toUpperCase();
  if (DROP_TAGS.has(tag)) return "";
  if (tag === "BR") return "<br>";

  const nextState = computeStyleState(node, state);
  let inner = "";
  for (const child of node.childNodes || []) {
    inner += sanitizeInlineChildren(child, nextState);
  }
  return inner;
}

function hasVisibleHtmlText(html) {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, "").length > 0;
}

export function sanitizePastedHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  if (typeof DOMParser === "undefined") {
    // Non-DOM fallback: güvenli etiket temizleme
    return rawHtml
      .replace(/<(script|style|iframe|object|embed|head|title)[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(?!\/?(p|h[1-6]|br|strong|b|em|i|u)\b)[^>]+>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  }

  const cleanedSource = rawHtml
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<o:p>\s*<\/o:p>/gi, "")
    .replace(/<\/?o:p>/gi, "");

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedSource, "text/html");
  const outBlocks = [];

  const pushBlock = (innerHtml, align, isHeading) => {
    const cleaned = innerHtml.replace(/^(<br>\s*)+|(<br>\s*)+$/gi, "").trim();
    if (!hasVisibleHtmlText(cleaned)) return;
    const alignAttr = align ? ` style="text-align: ${align};"` : "";
    if (isHeading) {
      outBlocks.push(`<h3${alignAttr}>${cleaned}</h3>`);
    } else {
      outBlocks.push(`<p${alignAttr}>${cleaned}</p>`);
    }
  };

  let looseInline = "";
  const flushLoose = () => {
    if (hasVisibleHtmlText(looseInline)) {
      pushBlock(looseInline, null, false);
    }
    looseInline = "";
  };

  const walkContainer = (container, inheritedAlign = null, inheritedState = { bold: false, italic: false, underline: false }) => {
    for (const child of container.childNodes || []) {
      if (child.nodeType === 3) {
        looseInline += sanitizeInlineChildren(child, inheritedState);
        continue;
      }
      if (child.nodeType !== 1) continue;

      const tag = (child.tagName || "").toUpperCase();
      if (DROP_TAGS.has(tag)) continue;

      if (tag === "BR") {
        looseInline += "<br>";
        continue;
      }

      if (tag === "UL" || tag === "OL" || tag === "TABLE" || tag === "TBODY" || tag === "THEAD" || tag === "TR" || tag === "SECTION" || tag === "ARTICLE" || tag === "MAIN") {
        flushLoose();
        walkContainer(child, readPasteAlign(child) || inheritedAlign, inheritedState);
        continue;
      }

      if (tag === "TD" || tag === "TH") {
        flushLoose();
        walkContainer(child, readPasteAlign(child) || inheritedAlign, inheritedState);
        continue;
      }

      if (PASTE_BLOCK_TAGS.has(tag)) {
        // İç içe blok elemanları varsa (ör. Google Docs <div><p>...</p></div>) inerek gez
        const hasChildBlock = Array.from(child.childNodes || []).some(
          (c) =>
            c.nodeType === 1 &&
            (PASTE_BLOCK_TAGS.has((c.tagName || "").toUpperCase()) ||
              ["UL", "OL", "TABLE", "SECTION", "ARTICLE"].includes((c.tagName || "").toUpperCase()))
        );
        const align = readPasteAlign(child) || inheritedAlign;
        const blockState = computeStyleState(child, inheritedState);

        if (hasChildBlock) {
          flushLoose();
          walkContainer(child, align, blockState);
        } else {
          flushLoose();
          const isHeading = /^H[1-6]$/.test(tag);
          let inner = "";
          for (const grand of child.childNodes || []) {
            inner += sanitizeInlineChildren(grand, blockState);
          }
          pushBlock(inner, align, isHeading);
        }
        continue;
      }

      // Google Docs bazen tüm paragrafları <b style="font-weight:normal">...</b> içine sarar!
      const hasNestedBlock = Array.from(child.querySelectorAll?.("p, div, h1, h2, h3, h4, h5, h6, li, blockquote") || []).length > 0;
      const nextState = computeStyleState(child, inheritedState);
      if (hasNestedBlock) {
        flushLoose();
        walkContainer(child, readPasteAlign(child) || inheritedAlign, nextState);
      } else {
        looseInline += sanitizeInlineChildren(child, inheritedState);
      }
    }
  };

  walkContainer(doc.body);
  flushLoose();

  return outBlocks.join("");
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
