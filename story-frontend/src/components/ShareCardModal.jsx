import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  SHARE_CARD_FORMATS,
  SHARE_CARD_THEMES,
  SHARE_CARD_FONTS,
  BOOK_LAYOUT_PRESETS,
  QUOTE_SCALE_PRESETS,
  BOOK_BADGE_PRESETS,
  BOOK_HOOK_PRESETS,
  AUTHOR_MOTTO_PRESETS,
  extractShortHook,
  ensureShareCardFontsLoaded,
  renderShareCardToCanvas,
} from "../utils/shareCardCanvas";
import "./shareCardModal.css";

export default function ShareCardModal({
  isOpen,
  onClose,
  initialMode = "book",
  book = null,
  books = [],
  author = {},
}) {
  const allBooks = book
    ? [book, ...(books || []).filter((b) => String(b.id) !== String(book.id))]
    : books || [];

  const hasBooks = allBooks.length > 0;
  const resolvedInitialMode =
    initialMode === "book" && !hasBooks ? "author" : initialMode;

  const [mode, setMode] = useState(resolvedInitialMode);
  const [selectedBookId, setSelectedBookId] = useState(allBooks[0]?.id ?? "");
  const [format, setFormat] = useState("story");
  const [bookLayout, setBookLayout] = useState("cinematic");
  const [themeId, setThemeId] = useState("terracotta");
  const [fontId, setFontId] = useState("classic");
  const [quoteScale, setQuoteScale] = useState("md");
  const [showChapterCount, setShowChapterCount] = useState(true);
  const [badgeId, setBadgeId] = useState("live");
  const [hookText, setHookText] = useState(BOOK_HOOK_PRESETS[0].text);
  const [quoteText, setQuoteText] = useState("");
  const [authorMotto, setAuthorMotto] = useState(AUTHOR_MOTTO_PRESETS[0]);
  const [socialHandle, setSocialHandle] = useState("");
  const [rendering, setRendering] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  const canvasRef = useRef(null);

  const activeBook =
    allBooks.find((b) => String(b.id) === String(selectedBookId)) ||
    allBooks[0] ||
    null;

  useEffect(() => {
    if (!isOpen) return;
    ensureShareCardFontsLoaded();
    const nextMode = initialMode === "book" && !hasBooks ? "author" : initialMode;
    setMode(nextMode);
    const first = book || books?.[0] || null;
    if (first) {
      setSelectedBookId(first.id);
      setQuoteText(extractShortHook(first.description || "", 118));
    } else {
      setQuoteText("");
    }
  }, [isOpen, initialMode, book?.id]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const dummyFile = new File(["x"], "scribe.png", { type: "image/png" });
      setCanShareFiles(
        typeof navigator !== "undefined" &&
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [dummyFile] })
      );
    } catch {
      setCanShareFiles(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);

    const badgePreset = BOOK_BADGE_PRESETS.find((b) => b.id === badgeId);

    renderShareCardToCanvas(canvasRef.current, {
      mode,
      format,
      themeId,
      fontId,
      bookLayout,
      quoteScale,
      showChapterCount,
      socialHandle,
      book: activeBook,
      books: allBooks,
      author,
      quoteText,
      hookText,
      badgeText: badgePreset ? badgePreset.text : "",
      authorMotto,
    }).finally(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    mode,
    format,
    themeId,
    fontId,
    bookLayout,
    quoteScale,
    showChapterCount,
    socialHandle,
    badgeId,
    hookText,
    quoteText,
    authorMotto,
    activeBook?.id,
    activeBook?.cover_url,
    author?.username,
    author?.avatarUrl,
  ]);

  if (!isOpen) return null;

  const handleBookSelect = (newId) => {
    setSelectedBookId(newId);
    const chosen = allBooks.find((b) => String(b.id) === String(newId));
    if (chosen) {
      setQuoteText(extractShortHook(chosen.description || "", 118));
    }
  };

  const getFilename = () => {
    const base =
      mode === "book"
        ? activeBook?.title || "scribe-kitap"
        : author?.username || "scribe-yazar";
    const slug = base
      .toLowerCase()
      .replace(/[^a-z0-9ğüşıöç]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    return `scribe-${slug || "kart"}-${format}.png`;
  };

  const getCanvasBlob = () =>
    new Promise((resolve, reject) => {
      const canvas = canvasRef.current;
      if (!canvas) return reject(new Error("Canvas not ready"));
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Görsel oluşturulamadı."));
        }, "image/png");
      } catch (err) {
        reject(err);
      }
    });

  const handleDownload = async () => {
    setActionBusy(true);
    try {
      const blob = await getCanvasBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = getFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error("Share card download error:", err);
      alert("Görsel indirilemedi. Lütfen tekrar deneyin.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleNativeShare = async () => {
    setActionBusy(true);
    try {
      const blob = await getCanvasBlob();
      const file = new File([blob], getFilename(), { type: "image/png" });
      await navigator.share({
        title: mode === "book" ? activeBook?.title || "Scribe Stories" : "Scribe Yazar Kartı",
        text: "Scribe Stories'de ücretsiz, reklamsız oku — scribetr.com",
        files: [file],
      });
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Native share error:", err);
      }
    } finally {
      setActionBusy(false);
    }
  };

  return createPortal(
    <div
      className="scm-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Scribe Paylaşım Kartı Stüdyosu"
    >
      <div className="scm-modal">
        <div className="scm-header">
          <div>
            <span className="scm-eyebrow">SCRIBE KART STÜDYOSU</span>
            <h2 className="scm-title">Paylaşım Kartı Oluştur</h2>
          </div>
          <button
            type="button"
            className="scm-close-btn"
            onClick={onClose}
            aria-label="Kapat"
          >
            ✕
          </button>
        </div>

        <div className="scm-body">
          {/* Sol: Canlı Önizleme */}
          <div className="scm-preview-col">
            <div className={`scm-canvas-frame is-${format}`}>
              <canvas ref={canvasRef} className="scm-canvas" />
              {rendering && <div className="scm-preview-loader">Hazırlanıyor...</div>}
            </div>
            <p className="scm-preview-note">
              {format === "story"
                ? "Instagram & TikTok Hikâye boyutu (1080×1920)"
                : "Instagram Gönderi boyutu (1080×1350)"}
            </p>
          </div>

          {/* Sağ: Ayarlar */}
          <div className="scm-controls-col">
            <div className="scm-controls-scroll">
              {hasBooks && (
                <div className="scm-field">
                  <span className="scm-label">Kart Türü</span>
                  <div className="scm-segmented">
                    <button
                      type="button"
                      className={`scm-seg-btn ${mode === "book" ? "active" : ""}`}
                      onClick={() => setMode("book")}
                    >
                      Kitap &amp; Alıntı Kartı
                    </button>
                    <button
                      type="button"
                      className={`scm-seg-btn ${mode === "author" ? "active" : ""}`}
                      onClick={() => setMode("author")}
                    >
                      Scribe Yazar Kartı
                    </button>
                  </div>
                </div>
              )}

              {mode === "book" && allBooks.length > 1 && (
                <div className="scm-field">
                  <label className="scm-label" htmlFor="scm-book-select">Kitap Seç</label>
                  <select
                    id="scm-book-select"
                    className="scm-select"
                    value={activeBook?.id ?? ""}
                    onChange={(e) => handleBookSelect(e.target.value)}
                  >
                    {allBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode === "book" && (
                <div className="scm-field">
                  <span className="scm-label">Düzen</span>
                  <div className="scm-segmented scm-segmented--3">
                    {BOOK_LAYOUT_PRESETS.map((layout) => (
                      <button
                        key={layout.id}
                        type="button"
                        className={`scm-seg-btn ${bookLayout === layout.id ? "active" : ""}`}
                        onClick={() => setBookLayout(layout.id)}
                      >
                        {layout.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="scm-field">
                <span className="scm-label">Boyut</span>
                <div className="scm-segmented">
                  {Object.values(SHARE_CARD_FORMATS).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      className={`scm-seg-btn ${format === fmt.id ? "active" : ""}`}
                      onClick={() => setFormat(fmt.id)}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="scm-field">
                <span className="scm-label">Yazı Tipi</span>
                <div className="scm-chips">
                  {Object.values(SHARE_CARD_FONTS).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`scm-font-btn ${fontId === f.id ? "active" : ""}`}
                      style={{ fontFamily: f.previewFamily }}
                      onClick={() => setFontId(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="scm-field">
                <span className="scm-label">Tema</span>
                <div className="scm-themes">
                  {Object.values(SHARE_CARD_THEMES).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`scm-theme-btn ${themeId === t.id ? "active" : ""}`}
                      onClick={() => setThemeId(t.id)}
                    >
                      <span
                        className="scm-swatch"
                        style={{ background: t.swatch }}
                        aria-hidden="true"
                      />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {mode === "book" ? (
                <>
                  <div className="scm-field">
                    <span className="scm-label">Üst Etiket &amp; Ek</span>
                    <div className="scm-chips">
                      {BOOK_BADGE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`scm-chip ${badgeId === preset.id ? "active" : ""}`}
                          onClick={() => setBadgeId(preset.id)}
                        >
                          {preset.label}
                        </button>
                      ))}
                      {(Number(activeBook?.chapter_count) || 0) > 0 && (
                        <button
                          type="button"
                          className={`scm-chip ${showChapterCount ? "active" : ""}`}
                          onClick={() => setShowChapterCount((v) => !v)}
                        >
                          {showChapterCount ? "✓ " : ""}Bölüm Sayısı
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="scm-field">
                    <div className="scm-label-row">
                      <label className="scm-label" htmlFor="scm-hook-input">
                        Dikkat Çeken Başlık (Üst Cümle)
                      </label>
                      <span className="scm-char-count">{hookText.length}/54</span>
                    </div>
                    <input
                      id="scm-hook-input"
                      type="text"
                      className="scm-input"
                      maxLength={54}
                      value={hookText}
                      onChange={(e) => setHookText(e.target.value)}
                      placeholder="Bir gecede bitireceğin o hikâye."
                    />
                    <div className="scm-chips">
                      {BOOK_HOOK_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`scm-chip ${hookText === preset.text ? "active" : ""}`}
                          onClick={() => setHookText(preset.text)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="scm-field">
                    <div className="scm-label-row">
                      <label className="scm-label" htmlFor="scm-quote-input">
                        Kısa Alıntı (Büyük &amp; Vurucu)
                      </label>
                      <span className="scm-char-count">{quoteText.length}/180</span>
                    </div>
                    <textarea
                      id="scm-quote-input"
                      className="scm-textarea"
                      rows={2}
                      maxLength={180}
                      value={quoteText}
                      onChange={(e) => setQuoteText(e.target.value)}
                      placeholder="Kitabından 1-2 çarpıcı cümle yazabilirsin..."
                    />
                  </div>
                </>
              ) : (
                <div className="scm-field">
                  <div className="scm-label-row">
                    <label className="scm-label" htmlFor="scm-motto-input">
                      İmza Cümlen
                    </label>
                    <span className="scm-char-count">{authorMotto.length}/90</span>
                  </div>
                  <input
                    id="scm-motto-input"
                    type="text"
                    className="scm-input"
                    maxLength={90}
                    value={authorMotto}
                    onChange={(e) => setAuthorMotto(e.target.value)}
                    placeholder="Kelimelerimle dünyalar kuruyorum."
                  />
                  <div className="scm-chips">
                    {AUTHOR_MOTTO_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`scm-chip ${authorMotto === preset ? "active" : ""}`}
                        onClick={() => setAuthorMotto(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="scm-inline-row">
                <div className="scm-field">
                  <span className="scm-label">Yazı Boyutu</span>
                  <div className="scm-segmented scm-segmented--3">
                    {QUOTE_SCALE_PRESETS.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        className={`scm-seg-btn scm-seg-btn--sm ${quoteScale === q.id ? "active" : ""}`}
                        onClick={() => setQuoteScale(q.id)}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="scm-field">
                  <label className="scm-label" htmlFor="scm-handle-input">
                    IG / TikTok (İsteğe bağlı)
                  </label>
                  <input
                    id="scm-handle-input"
                    type="text"
                    className="scm-input"
                    maxLength={40}
                    value={socialHandle}
                    onChange={(e) => setSocialHandle(e.target.value)}
                    placeholder="@kullaniciadi"
                  />
                </div>
              </div>
            </div>

            <div className="scm-actions">
              <button
                type="button"
                className="scm-btn-primary"
                onClick={handleDownload}
                disabled={rendering || actionBusy}
              >
                {actionBusy ? "Hazırlanıyor..." : "PNG Olarak İndir"}
              </button>
              {canShareFiles && (
                <button
                  type="button"
                  className="scm-btn-secondary"
                  onClick={handleNativeShare}
                  disabled={rendering || actionBusy}
                >
                  Paylaş
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
