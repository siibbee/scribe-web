import "./googlePlayBadge.css";

export const GOOGLE_PLAY_BASE_URL =
  "https://play.google.com/store/apps/details?id=com.scribeapp.reader";

export function getGooglePlayUrl(campaign = "hero") {
  const referrer = encodeURIComponent(
    `utm_source=scribetr&utm_medium=website&utm_campaign=${campaign}`
  );
  return `${GOOGLE_PLAY_BASE_URL}&referrer=${referrer}`;
}

export default function GooglePlayBadge({ variant = "hero" }) {
  return (
    <a
      href={getGooglePlayUrl(variant)}
      target="_blank"
      rel="noopener noreferrer"
      className={`gplay-badge gplay-badge--${variant}`}
      aria-label="Scribe Stories uygulamasını Google Play'den indir"
      title="Google Play'den İndir — Scribe Stories"
    >
      <svg
        className="gplay-icon"
        viewBox="0 0 24 24"
        width="22"
        height="22"
        aria-hidden="true"
      >
        <path
          fill="#4285F4"
          d="M3.609 1.814L13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.334V3.148c0-.517.224-.998.609-1.334z"
        />
        <path
          fill="#34A853"
          d="M17.209 8.583L13.792 12l3.417 3.417 3.854-2.18c.774-.438.774-1.554 0-1.992l-3.854-2.662z"
        />
        <path
          fill="#FBBC04"
          d="M3.609 22.186L13.792 12l3.417 3.417-12.165 6.883a1.75 1.75 0 0 1-1.435-.114z"
        />
        <path
          fill="#EA4335"
          d="M17.209 8.583L5.044 1.7a1.75 1.75 0 0 0-1.435.114L13.792 12l3.417-3.417z"
        />
      </svg>
      <span className="gplay-text">
        <span className="gplay-eyebrow">ANDROİD UYGULAMASI</span>
        <span className="gplay-title">Google Play&apos;den İndir</span>
      </span>
    </a>
  );
}
