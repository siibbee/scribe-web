import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./bookHoverPreview.css";

export function useBookHoverPreview() {
  const [preview, setPreview] = useState(null);
  const enterTimerRef = useRef(null);
  const leaveTimerRef = useRef(null);

  const clearTimers = useCallback(() => {
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const closePreview = useCallback(() => {
    clearTimers();
    setPreview(null);
  }, [clearTimers]);

  const handleCardEnter = useCallback((book, event) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(hover: none), (pointer: coarse)").matches
    ) {
      return;
    }

    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }

    const rect = event.currentTarget.getBoundingClientRect();

    enterTimerRef.current = setTimeout(() => {
      const cardWidth = 312;
      const gap = 14;
      const estHeight = 295;
      const margin = 16;
      const navSafeTop = 84;

      let side = "right";
      let left = rect.right + gap;

      if (rect.right + gap + cardWidth > window.innerWidth - margin) {
        side = "left";
        left = Math.max(margin, rect.left - gap - cardWidth);
      }

      const rawTop = rect.top - 6;
      const top = Math.min(
        Math.max(navSafeTop, rawTop),
        Math.max(navSafeTop, window.innerHeight - estHeight - margin)
      );

      const arrowTop = Math.min(Math.max(28, rect.top + 68 - top), 180);

      setPreview({ book, left, top, side, arrowTop });
    }, 140);
  }, []);

  const handleCardLeave = useCallback(() => {
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    leaveTimerRef.current = setTimeout(() => {
      setPreview(null);
    }, 130);
  }, []);

  const handlePopoverEnter = useCallback(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const handlePopoverLeave = useCallback(() => {
    leaveTimerRef.current = setTimeout(() => {
      setPreview(null);
    }, 110);
  }, []);

  useEffect(() => {
    const onScrollOrResize = () => {
      closePreview();
    };

    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      clearTimers();
    };
  }, [closePreview, clearTimers]);

  return {
    preview,
    handleCardEnter,
    handleCardLeave,
    handlePopoverEnter,
    handlePopoverLeave,
    closePreview,
  };
}

export default function BookHoverPreview({
  preview,
  onMouseEnter,
  onMouseLeave,
  onNavigate,
}) {
  if (!preview || !preview.book) return null;

  const { book, left, top, side, arrowTop } = preview;
  const synopsis = book.description?.trim() || "";
  const genreLabel = book.category ? book.category.split("/")[0].trim() : "";

  const statsParts = [];
  const READ_COUNT_VISIBILITY_THRESHOLD = 50;
  if (book.chapter_count !== undefined && book.chapter_count !== null) {
    statsParts.push(`${book.chapter_count} Bölüm`);
  }
  if (
    book.read_count !== undefined &&
    book.read_count !== null &&
    (Number(book.read_count) || 0) >= READ_COUNT_VISIBILITY_THRESHOLD
  ) {
    statsParts.push(`${book.read_count} Okunma`);
  }

  return createPortal(
    <div
      className={`bhp-card bhp-card--${side}`}
      style={{
        left: `${left}px`,
        top: `${top}px`,
        "--bhp-arrow-top": `${arrowTop}px`,
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      role="dialog"
      aria-label={`${book.title} konusu`}
    >
      <span className="bhp-arrow" aria-hidden="true" />
      <div className="bhp-accent-bar" aria-hidden="true" />

      <div className="bhp-body">
        {(genreLabel || statsParts.length > 0) && (
          <div className="bhp-top-row">
            {genreLabel ? <span className="bhp-genre">{genreLabel}</span> : <span />}
            {statsParts.length > 0 && (
              <span className="bhp-stats">{statsParts.join(" · ")}</span>
            )}
          </div>
        )}

        <h4 className="bhp-title">{book.title}</h4>
        <p className="bhp-author">{book.author_username || "Anonim"}</p>

        <div className="bhp-divider" />

        <div className="bhp-synopsis-wrap">
          <span className="bhp-synopsis-label">KONUSU</span>
          <p className={`bhp-synopsis-text ${!synopsis ? "is-empty" : ""}`}>
            {synopsis || "Bu hikâyenin detaylarını ve bölümlerini incelemek için tıklayın."}
          </p>
        </div>

        <button
          type="button"
          className="bhp-cta"
          onClick={() => onNavigate(book.id)}
        >
          <span>Kitabı İncele</span>
        </button>
      </div>
    </div>,
    document.body
  );
}
