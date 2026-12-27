import { useEffect, useRef, useState, useCallback } from "react";
import {
  deserializeToEditorHtml,
  serializeEditorDom,
  escapeHtml,
  countChapterImages,
  MAX_CHAPTER_IMAGES,
  getChapterTextStats,
} from "../utils/richText";
import { uploadCover } from "../services/bookService";
import { formatUploadError } from "../utils/coverHelper";
import "./chapterRichEditor.css";

const DEFAULT_ACTIVE = {
  align: "left",
  heading: false,
  bold: false,
  italic: false,
  underline: false,
};

export default function ChapterRichEditor({
  value = "",
  onChange,
  placeholder = "Bölüm içeriğini buraya yazın…",
}) {
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  const lastSerializedRef = useRef("");
  const [active, setActive] = useState(DEFAULT_ACTIVE);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [editorFontSize, setEditorFontSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("scribe_editor_font_size"));
      if (Number.isFinite(saved) && saved >= 13 && saved <= 24) return saved;
    } catch {
      // ignore storage errors
    }
    return 16;
  });
  const imageCount = countChapterImages(value);
  const textStats = getChapterTextStats(value);

  const changeEditorFontSize = (delta) => {
    setEditorFontSize((prev) => {
      const next = Math.min(24, Math.max(13, prev + delta));
      try {
        localStorage.setItem("scribe_editor_font_size", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Dışarıdan gelen değer değişimlerini (ör. EditChapter async yükleme) güvenli yansıt
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastSerializedRef.current) {
      el.innerHTML = deserializeToEditorHtml(value);
      lastSerializedRef.current = value || "";
    }
  }, [value]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const serialized = serializeEditorDom(el);
    lastSerializedRef.current = serialized;
    if (onChange) onChange(serialized);
  }, [onChange]);

  const getClosestBlock = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return null;
    let node = sel.anchorNode;
    if (!node || !el.contains(node)) return null;
    if (node.nodeType === 3) node = node.parentNode;
    while (node && node !== el) {
      const tag = node.tagName?.toUpperCase();
      if (tag && /^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(tag)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }, []);

  const refreshToolbarState = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.anchorNode || !el.contains(sel.anchorNode)) {
      return;
    }

    const block = getClosestBlock();
    let align = "left";
    const blockAlign = (block?.style?.textAlign || "").toLowerCase();
    if (blockAlign === "center" || document.queryCommandState("justifyCenter")) {
      align = "center";
    } else if (blockAlign === "right" || document.queryCommandState("justifyRight")) {
      align = "right";
    } else if (blockAlign === "justify" || document.queryCommandState("justifyFull")) {
      align = "justify";
    }

    const heading = Boolean(block && /^H[1-6]$/.test(block.tagName.toUpperCase()));

    setActive({
      align,
      heading,
      bold: Boolean(document.queryCommandState("bold")),
      italic: Boolean(document.queryCommandState("italic")),
      underline: Boolean(document.queryCommandState("underline")),
    });
  }, [getClosestBlock]);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshToolbarState);
    return () => document.removeEventListener("selectionchange", refreshToolbarState);
  }, [refreshToolbarState]);

  const ensureFocusInsideEditor = () => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !el.contains(sel.anchorNode)) {
      el.focus();
    }
  };

  const runExec = (cmd, arg = null) => {
    ensureFocusInsideEditor();
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
      document.execCommand(cmd, false, arg);
    } catch (e) {
      console.warn("Format command error:", cmd, e);
    }
    emitChange();
    refreshToolbarState();
  };

  const toggleHeading = () => {
    ensureFocusInsideEditor();
    const block = getClosestBlock();
    const isCurrentlyHeading = Boolean(block && /^H[1-6]$/.test(block.tagName.toUpperCase()));
    try {
      if (isCurrentlyHeading) {
        document.execCommand("formatBlock", false, "P");
        document.execCommand("justifyLeft", false, null);
      } else {
        document.execCommand("formatBlock", false, "H3");
        document.execCommand("justifyCenter", false, null);
      }
    } catch (e) {
      console.warn("Heading toggle error:", e);
    }
    emitChange();
    refreshToolbarState();
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const plain = e.clipboardData?.getData("text/plain") || "";
    if (!plain) return;

    const lines = plain.replace(/\r\n/g, "\n").split("\n");
    const html = lines
      .map((line) => escapeHtml(line))
      .join("<br>");

    try {
      document.execCommand("insertHTML", false, html);
    } catch {
      document.execCommand("insertText", false, plain);
    }
    emitChange();
  };

  const preventFocusLoss = (e) => {
    e.preventDefault();
  };

  const handleEditorClick = (e) => {
    const removeBtn = e.target?.closest?.('[data-remove-img="true"]');
    if (removeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const fig = removeBtn.closest("figure");
      if (fig) {
        fig.remove();
        emitChange();
        setUploadError("");
      }
    }
  };

  const handleImagePick = async (e) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;

    const currentCount = countChapterImages(lastSerializedRef.current || value);
    if (currentCount >= MAX_CHAPTER_IMAGES) {
      setUploadError(`Bir bölüme en fazla ${MAX_CHAPTER_IMAGES} görsel eklenebilir.`);
      return;
    }

    setUploadError("");
    setUploadingImg(true);
    try {
      const { data } = await uploadCover(file);
      const imageUrl = data?.url;
      if (!imageUrl) throw new Error("Görsel adresi alınamadı.");

      const el = editorRef.current;
      if (!el) return;

      const figure = document.createElement("figure");
      figure.className = "cre-img-block";
      figure.setAttribute("contenteditable", "false");
      figure.setAttribute("data-img-url", imageUrl);

      const img = document.createElement("img");
      img.src = imageUrl;
      img.alt = "Bölüm görseli";
      img.draggable = false;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cre-img-remove";
      btn.setAttribute("data-remove-img", "true");
      btn.title = "Görseli kaldır";
      btn.textContent = "Görseli Kaldır";

      figure.appendChild(img);
      figure.appendChild(btn);

      const afterPara = document.createElement("p");
      afterPara.innerHTML = "<br>";

      el.appendChild(figure);
      el.appendChild(afterPara);
      emitChange();

      figure.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      setUploadError(formatUploadError(err, "Görsel yüklenemedi. Lütfen tekrar deneyin."));
    } finally {
      setUploadingImg(false);
    }
  };

  return (
    <div className="cre-wrap">
      <div className="cre-toolbar" role="toolbar" aria-label="Metin biçimlendirme araçları">
        {/* Hizalama Grubu */}
        <div className="cre-group">
          <button
            type="button"
            className={`cre-btn ${active.align === "left" ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("justifyLeft")}
            title="Sola Yasla"
            aria-label="Sola Yasla"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="15" y2="12" />
              <line x1="3" y1="18" x2="18" y2="18" />
            </svg>
          </button>

          <button
            type="button"
            className={`cre-btn ${active.align === "center" ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("justifyCenter")}
            title="Ortala"
            aria-label="Ortala"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="6" y1="12" x2="18" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
          </button>

          <button
            type="button"
            className={`cre-btn ${active.align === "right" ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("justifyRight")}
            title="Sağa Yasla"
            aria-label="Sağa Yasla"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="9" y1="12" x2="21" y2="12" />
              <line x1="6" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <button
            type="button"
            className={`cre-btn ${active.align === "justify" ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("justifyFull")}
            title="İki Yana Yasla"
            aria-label="İki Yana Yasla"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        </div>

        <span className="cre-sep" aria-hidden="true" />

        {/* Başlık ve Yazı Stili Grubu */}
        <div className="cre-group">
          <button
            type="button"
            className={`cre-btn ${active.heading ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={toggleHeading}
            title="Bölüm İçi Başlık (Ortalanmış)"
            aria-label="Bölüm İçi Başlık"
          >
            <span>H</span>
            <span className="cre-btn-label">Başlık</span>
          </button>

          <button
            type="button"
            className={`cre-btn cre-btn-bold ${active.bold ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("bold")}
            title="Kalın (Ctrl+B)"
            aria-label="Kalın"
          >
            B
          </button>

          <button
            type="button"
            className={`cre-btn cre-btn-italic ${active.italic ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("italic")}
            title="İtalik (Ctrl+I)"
            aria-label="İtalik"
          >
            I
          </button>

          <button
            type="button"
            className={`cre-btn cre-btn-underline ${active.underline ? "active" : ""}`}
            onMouseDown={preventFocusLoss}
            onClick={() => runExec("underline")}
            title="Altı Çizili (Ctrl+U)"
            aria-label="Altı Çizili"
          >
            U
          </button>
        </div>

        <span className="cre-sep" aria-hidden="true" />

        {/* Yazı Boyutu Grubu */}
        <div className="cre-group" aria-label="Editör yazı boyutu">
          <button
            type="button"
            className="cre-btn"
            onMouseDown={preventFocusLoss}
            onClick={() => changeEditorFontSize(-1)}
            disabled={editorFontSize <= 13}
            title="Yazı boyutunu küçült"
            aria-label="Yazı boyutunu küçült"
          >
            A-
          </button>
          <span className="cre-font-size-val">{editorFontSize}px</span>
          <button
            type="button"
            className="cre-btn"
            onMouseDown={preventFocusLoss}
            onClick={() => changeEditorFontSize(1)}
            disabled={editorFontSize >= 24}
            title="Yazı boyutunu büyüt"
            aria-label="Yazı boyutunu büyüt"
          >
            A+
          </button>
        </div>

        <span className="cre-sep" aria-hidden="true" />

        <div className="cre-group">
          <button
            type="button"
            className="cre-btn cre-btn-img"
            onMouseDown={preventFocusLoss}
            onClick={() => {
              if (imageCount >= MAX_CHAPTER_IMAGES) {
                setUploadError(`Bir bölüme en fazla ${MAX_CHAPTER_IMAGES} görsel eklenebilir.`);
                return;
              }
              setUploadError("");
              fileInputRef.current?.click();
            }}
            disabled={uploadingImg}
            title={`Bölüme resim ekle (${imageCount}/${MAX_CHAPTER_IMAGES})`}
            aria-label="Resim Ekle"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <span className="cre-btn-label">
              {uploadingImg ? "Yükleniyor..." : `Resim (${imageCount}/${MAX_CHAPTER_IMAGES})`}
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleImagePick}
          />
        </div>
      </div>

      <div
        ref={editorRef}
        className="cre-editor"
        style={{ fontSize: `${editorFontSize}px` }}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        onPaste={handlePaste}
        onClick={handleEditorClick}
        onKeyUp={refreshToolbarState}
        onMouseUp={refreshToolbarState}
      />

      {uploadError && <div className="cre-upload-error">{uploadError}</div>}

      <div className="cre-stats-bar" aria-live="polite">
        <span className="cre-stat-pill">
          <strong>{textStats.words.toLocaleString("tr-TR")}</strong> kelime
        </span>
        <span className="cre-stat-dot" aria-hidden="true">·</span>
        <span className="cre-stat-pill">
          <strong>{textStats.characters.toLocaleString("tr-TR")}</strong> harf
        </span>
        <span className="cre-stat-dot" aria-hidden="true">·</span>
        <span
          className="cre-stat-pill"
          title="Standart kitap sayfası yaklaşık 250 kelime üzerinden hesaplanır"
        >
          <strong>~{textStats.estimatedPages.toLocaleString("tr-TR")}</strong> sayfa
        </span>
        <span className="cre-stat-dot" aria-hidden="true">·</span>
        <span className="cre-stat-pill">
          <strong>{textStats.readMinutes} dk</strong> tahmini okuma
        </span>
      </div>

      <div className="cre-hint">
        İpucu: Bir satırı ortalamak veya başlık yapmak için imleci o satıra getirip butonlara tıklayın. Bölüm başına en fazla {MAX_CHAPTER_IMAGES} sahne görseli ekleyebilirsiniz.
      </div>
    </div>
  );
}
