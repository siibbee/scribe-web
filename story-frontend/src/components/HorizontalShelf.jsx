import { useCallback, useEffect, useRef, useState } from "react";
import "./horizontalShelf.css";

export default function HorizontalShelf({
  children,
  trackClassName = "",
  surface = "primary",
  compact = false,
  ariaLabel = "Raf",
  watchKey,
}) {
  const trackRef = useRef(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateScrollState();
    const rafId = window.requestAnimationFrame(updateScrollState);

    el.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);

    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateScrollState);
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [updateScrollState, watchKey]);

  const scrollByStep = useCallback(
    (direction) => {
      const el = trackRef.current;
      if (!el) return;
      const step = Math.max(compact ? 220 : 280, Math.round(el.clientWidth * 0.72));
      el.scrollBy({ left: direction * step, behavior: "smooth" });
    },
    [compact]
  );

  const rootClasses = [
    "hshelf",
    `hshelf--${surface}`,
    compact ? "hshelf--compact" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClasses} role="region" aria-label={ariaLabel}>
      <span
        className={`hshelf-fade hshelf-fade--left ${canLeft ? "visible" : ""}`}
        aria-hidden="true"
      />
      <span
        className={`hshelf-fade hshelf-fade--right ${canRight ? "visible" : ""}`}
        aria-hidden="true"
      />

      <button
        type="button"
        className={`hshelf-btn hshelf-btn--left ${canLeft ? "visible" : ""}`}
        onClick={() => scrollByStep(-1)}
        aria-label={`${ariaLabel}: sola kaydır`}
        tabIndex={canLeft ? 0 : -1}
      >
        <svg
          width={compact ? "16" : "18"}
          height={compact ? "16" : "18"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>

      <div ref={trackRef} className={`hshelf-track ${trackClassName}`.trim()}>
        {children}
      </div>

      <button
        type="button"
        className={`hshelf-btn hshelf-btn--right ${canRight ? "visible" : ""}`}
        onClick={() => scrollByStep(1)}
        aria-label={`${ariaLabel}: sağa kaydır`}
        tabIndex={canRight ? 0 : -1}
      >
        <svg
          width={compact ? "16" : "18"}
          height={compact ? "16" : "18"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    </div>
  );
}
