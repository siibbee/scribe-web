import { useEffect, useRef, useState, useCallback } from "react";
import { deserializeToEditorHtml, serializeEditorDom, escapeHtml } from "../utils/richText";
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
  const lastSerializedRef = useRef("");
  const [active, setActive] = useState(DEFAULT_ACTIVE);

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
      </div>

      <div
        ref={editorRef}
        className="cre-editor"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        onPaste={handlePaste}
        onKeyUp={refreshToolbarState}
        onMouseUp={refreshToolbarState}
      />

      <div className="cre-hint">
        İpucu: Bir satırı ortalamak veya başlık yapmak için imleci o satıra getirip yukarıdaki butonlara tıklayın.
      </div>
    </div>
  );
}
