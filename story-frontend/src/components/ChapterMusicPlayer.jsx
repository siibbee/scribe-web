import { useState } from "react";
import { parseMusicEmbed } from "../utils/richText";
import "./chapterMusicPlayer.css";

export default function ChapterMusicPlayer({ musicUrl, musicTitle }) {
  const [expanded, setExpanded] = useState(false);
  const embed = parseMusicEmbed(musicUrl);

  if (!embed) return null;

  const displayTitle =
    (musicTitle || "").trim() ||
    (embed.provider === "spotify" ? "Spotify Parçası" : "YouTube Şarkısı");

  return (
    <div className="cmp-card" aria-label="Bölüm müziği">
      <div className="cmp-bar">
        <div className="cmp-left">
          <span className={`cmp-icon-box ${embed.provider}`} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </span>
          <div className="cmp-meta">
            <div className="cmp-eyebrow-row">
              <span className="cmp-eyebrow">BÖLÜM MÜZİĞİ</span>
              <span className="cmp-provider">• {embed.label}</span>
            </div>
            <h4 className="cmp-title">{displayTitle}</h4>
          </div>
        </div>

        <div className="cmp-actions">
          <a
            href={embed.openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="cmp-ext-link"
          >
            Aç
          </a>
          <button
            type="button"
            className={`cmp-toggle-btn ${expanded ? "open" : ""}`}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Gizle" : "Oynat"}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="cmp-embed-wrap">
          <iframe
            className="cmp-iframe"
            src={embed.embedUrl}
            title={displayTitle}
            height={embed.provider === "spotify" ? "152" : "210"}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
        </div>
      )}
    </div>
  );
}
