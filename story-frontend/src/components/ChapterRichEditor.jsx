import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useEditor, EditorContent, ReactNodeViewRenderer, NodeViewWrapper } from "@tiptap/react";
import { Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import {
  deserializeToTiptapDoc,
  serializeTiptapDoc,
  splitRichReaderParagraphs,
  parseInlineTokens,
  sanitizePastedHtml,
  isSafeImageUrl,
  countChapterImages,
  MAX_CHAPTER_IMAGES,
  getChapterTextStats,
} from "../utils/richText";
import { uploadCover } from "../services/bookService";
import { formatUploadError } from "../utils/coverHelper";
import "./chapterRichEditor.css";

// Özel Atomik Bölüm Görseli Node'u (Tiptap)
function ChapterImageNodeView({ node, deleteNode, selected }) {
  const src = node.attrs?.src || "";
  if (!isSafeImageUrl(src)) return null;
  return (
    <NodeViewWrapper
      as="figure"
      className={`cre-img-block ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <img src={src} alt="Bölüm görseli" draggable={false} />
      <button
        type="button"
        className="cre-img-remove"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => deleteNode()}
        title="Görseli kaldır"
      >
        Görseli Kaldır
      </button>
    </NodeViewWrapper>
  );
}

const ChapterImage = Node.create({
  name: "chapterImage",
  group: "block",
  atom: true,
  draggable: false,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-img-url") || el.getAttribute("src"),
        renderHTML: (attrs) => (attrs.src ? { "data-img-url": attrs.src } : {}),
      },
    };
  },

  parseHTML() {
    return [
      { tag: "figure[data-img-url]" },
      { tag: "img[src]" },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const src = HTMLAttributes["data-img-url"] || "";
    return [
      "figure",
      mergeAttributes({ class: "cre-img-block", "data-img-url": src }),
      ["img", { src, alt: "Bölüm görseli" }],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChapterImageNodeView);
  },
});

function renderPreviewInline(text) {
  const tokens = parseInlineTokens(text);
  if (tokens.length === 0) return text;
  return tokens.map((tok, idx) => {
    let node = tok.text;
    if (tok.underline) node = <u key={`u-${idx}`}>{node}</u>;
    if (tok.italic) node = <em key={`i-${idx}`}>{node}</em>;
    if (tok.bold) node = <strong key={`b-${idx}`}>{node}</strong>;
    return <span key={idx}>{node}</span>;
  });
}

export default function ChapterRichEditor({
  value = "",
  onChange,
  placeholder = "Bölüm içeriğini buraya yazın…",
}) {
  const fileInputRef = useRef(null);
  const lastSerializedRef = useRef(value || "");
  const onChangeRef = useRef(onChange);
  const [mode, setMode] = useState("write"); // "write" | "preview"
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [, setSelectionTick] = useState(0);
  const [editorFontSize, setEditorFontSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("scribe_editor_font_size"));
      if (Number.isFinite(saved) && saved >= 13 && saved <= 24) return saved;
    } catch {
      // ignore storage errors
    }
    return 16;
  });

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const initialDoc = useMemo(() => deserializeToTiptapDoc(value), []); // eslint-disable-line react-hooks/exhaustive-deps

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        strike: false,
        horizontalRule: false,
        link: false,
        // StarterKit v3 includes Underline and UndoRedo by default
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
        alignments: ["left", "center", "right", "justify"],
        defaultAlignment: "left",
      }),
      Placeholder.configure({
        placeholder,
      }),
      ChapterImage,
    ],
    content: initialDoc,
    enableInputRules: false,
    editorProps: {
      attributes: {
        class: "cre-prosemirror",
        spellcheck: "true",
        "aria-label": "Bölüm metni editörü",
      },
      transformPastedHTML: (html) => sanitizePastedHtml(html),
    },
    onUpdate: ({ editor: ed }) => {
      const serialized = serializeTiptapDoc(ed.getJSON());
      lastSerializedRef.current = serialized;
      if (onChangeRef.current) onChangeRef.current(serialized);
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
    onTransaction: () => {
      setSelectionTick((t) => t + 1);
    },
  });

  // Dışarıdan gelen değer değişimlerini (ör. EditChapter yükleme, taslak geri yükleme) güvenli yansıt
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const incoming = value || "";
    if (incoming !== lastSerializedRef.current) {
      lastSerializedRef.current = incoming;
      editor.commands.setContent(deserializeToTiptapDoc(incoming), { emitUpdate: false });
      setSelectionTick((t) => t + 1);
    }
  }, [value, editor]);

  const imageCount = countChapterImages(value);
  const textStats = getChapterTextStats(value);
  const previewParagraphs = useMemo(
    () => (mode === "preview" ? splitRichReaderParagraphs(value) : []),
    [mode, value]
  );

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

  const preventFocusLoss = useCallback((e) => {
    e.preventDefault();
  }, []);

  const isHeadingActive = Boolean(editor?.isActive("heading", { level: 3 }));
  const activeAlign = editor?.isActive({ textAlign: "center" })
    ? "center"
    : editor?.isActive({ textAlign: "right" })
    ? "right"
    : editor?.isActive({ textAlign: "justify" })
    ? "justify"
    : "left";

  const handleToggleHeading = () => {
    if (!editor) return;
    if (isHeadingActive) {
      editor.chain().focus().setParagraph().setTextAlign("left").run();
    } else {
      editor.chain().focus().setHeading({ level: 3 }).setTextAlign("center").run();
    }
  };

  const handleClearFormatting = () => {
    if (!editor) return;
    editor.chain().focus().unsetAllMarks().setParagraph().setTextAlign("left").run();
  };

  const handleImagePick = async (e) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file || !editor) return;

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
      if (!imageUrl || !isSafeImageUrl(imageUrl)) {
        throw new Error("Görsel adresi alınamadı.");
      }

      editor
        .chain()
        .focus()
        .insertContent([
          { type: "chapterImage", attrs: { src: imageUrl } },
          { type: "paragraph" },
        ])
        .run();
    } catch (err) {
      setUploadError(formatUploadError(err, "Görsel yüklenemedi. Lütfen tekrar deneyin."));
    } finally {
      setUploadingImg(false);
    }
  };

  return (
    <div className="cre-wrap">
      <div className="cre-toolbar" role="toolbar" aria-label="Metin biçimlendirme araçları">
        {mode === "write" && (
          <>
            {/* Geri Al / Yinele */}
            <div className="cre-group" aria-label="Geçmiş">
              <button
                type="button"
                className="cre-btn"
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().undo().run()}
                disabled={!editor?.can().undo()}
                title="Geri Al (Ctrl+Z)"
                aria-label="Geri Al"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 14L4 9l5-5" />
                  <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                </svg>
              </button>

              <button
                type="button"
                className="cre-btn"
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().redo().run()}
                disabled={!editor?.can().redo()}
                title="Yinele (Ctrl+Y)"
                aria-label="Yinele"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 14l5-5-5-5" />
                  <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
                </svg>
              </button>
            </div>

            <span className="cre-sep" aria-hidden="true" />

            {/* Yazı Stili Grubu */}
            <div className="cre-group" aria-label="Yazı stili">
              <button
                type="button"
                className={`cre-btn cre-btn-bold ${editor?.isActive("bold") ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().toggleBold().run()}
                title="Kalın (Ctrl+B)"
                aria-label="Kalın"
                aria-pressed={Boolean(editor?.isActive("bold"))}
              >
                B
              </button>

              <button
                type="button"
                className={`cre-btn cre-btn-italic ${editor?.isActive("italic") ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().toggleItalic().run()}
                title="İtalik (Ctrl+I)"
                aria-label="İtalik"
                aria-pressed={Boolean(editor?.isActive("italic"))}
              >
                I
              </button>

              <button
                type="button"
                className={`cre-btn cre-btn-underline ${editor?.isActive("underline") ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().toggleUnderline().run()}
                title="Altı Çizili (Ctrl+U)"
                aria-label="Altı Çizili"
                aria-pressed={Boolean(editor?.isActive("underline"))}
              >
                U
              </button>

              <button
                type="button"
                className="cre-btn"
                onMouseDown={preventFocusLoss}
                onClick={handleClearFormatting}
                title="Biçimlendirmeyi Temizle"
                aria-label="Biçimlendirmeyi Temizle"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7V4h16v3" />
                  <path d="M5 20h6" />
                  <path d="M13 4L8 20" />
                  <path d="M15 15l5 5" />
                  <path d="M20 15l-5 5" />
                </svg>
              </button>
            </div>

            <span className="cre-sep" aria-hidden="true" />

            {/* Hizalama Grubu */}
            <div className="cre-group" aria-label="Hizalama">
              <button
                type="button"
                className={`cre-btn ${activeAlign === "left" ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().setTextAlign("left").run()}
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
                className={`cre-btn ${activeAlign === "center" ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().setTextAlign("center").run()}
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
                className={`cre-btn ${activeAlign === "right" ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().setTextAlign("right").run()}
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
                className={`cre-btn ${activeAlign === "justify" ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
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

            {/* Başlık & Görsel */}
            <div className="cre-group">
              <button
                type="button"
                className={`cre-btn ${isHeadingActive ? "active" : ""}`}
                onMouseDown={preventFocusLoss}
                onClick={handleToggleHeading}
                title="Bölüm İçi Başlık (Ortalanmış)"
                aria-label="Bölüm İçi Başlık"
              >
                <span>H</span>
                <span className="cre-btn-label">Başlık</span>
              </button>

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
                  {uploadingImg ? "Yükleniyor..." : `${imageCount}/${MAX_CHAPTER_IMAGES}`}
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

            <span className="cre-sep" aria-hidden="true" />
          </>
        )}

        {/* Yazı Boyutu */}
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
          <span className="cre-font-size-val">{editorFontSize}</span>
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

        {/* Yaz / Ön İzle Geçişi */}
        <div className="cre-mode-switch" role="tablist" aria-label="Editör görünümü">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            className={`cre-mode-btn ${mode === "write" ? "active" : ""}`}
            onClick={() => setMode("write")}
          >
            Yaz
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "preview"}
            className={`cre-mode-btn ${mode === "preview" ? "active" : ""}`}
            onClick={() => setMode("preview")}
          >
            Ön İzle
          </button>
        </div>
      </div>

      {mode === "write" ? (
        <div
          className="cre-editor"
          style={{ fontSize: `${editorFontSize}px` }}
          onClick={() => editor?.commands.focus()}
        >
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div className="cre-preview" style={{ fontSize: `${editorFontSize + 1}px` }}>
          {previewParagraphs.length === 0 ? (
            <p className="cre-preview-empty">Ön izlenecek bir içerik henüz yok.</p>
          ) : (
            previewParagraphs.map((para, i) => {
              if (para.imageUrl) {
                return (
                  <figure key={i} className="cre-preview-figure">
                    <img src={para.imageUrl} alt="Bölüm görseli" draggable={false} />
                  </figure>
                );
              }
              const alignClass = para.align ? `align-${para.align}` : "";
              const headingClass = para.isHeading ? "is-heading" : "";
              return (
                <p
                  key={i}
                  className={`cre-preview-para ${alignClass} ${headingClass}`.trim()}
                >
                  {renderPreviewInline(para.text)}
                </p>
              );
            })
          )}
        </div>
      )}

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
        İpucu: Word veya Google Dokümanlar’dan yapıştırdığınız metinlerde kalın, italik, altı çizili ve hizalamalar korunur. Kısayollar: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Z, Ctrl+Y.
      </div>
    </div>
  );
}
