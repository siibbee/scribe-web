import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import {
  getAuthorCountdowns,
  getStoryCountdown,
  upsertChapterCountdown,
  deleteChapterCountdown,
  toggleCountdownReminder,
  getMyBooks,
} from "../services/bookService";
import { getCoverUrl } from "../utils/coverHelper";
import { containsProfanity } from "../utils/contentFilter";
import "./chapterCountdown.css";

function getTimeParts(targetAt, nowMs) {
  const targetMs = new Date(targetAt).getTime();
  const diff = targetMs - nowMs;
  if (!Number.isFinite(targetMs) || diff <= 0) {
    return { isOverdue: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { isOverdue: false, days, hours, minutes, seconds };
}

function pad2(num) {
  return String(Math.max(0, num)).padStart(2, "0");
}

function toLocalInputValue(dateObj) {
  const d = new Date(dateObj);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  const hh = pad2(d.getHours());
  const min = pad2(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function getPresetTarget(kind) {
  const d = new Date();
  if (kind === "tomorrow") {
    d.setDate(d.getDate() + 1);
    d.setHours(21, 0, 0, 0);
  } else if (kind === "twoDays") {
    d.setDate(d.getDate() + 2);
    d.setHours(21, 0, 0, 0);
  } else if (kind === "sunday") {
    const day = d.getDay(); // 0 = Sunday
    const diff = day === 0 ? 7 : 7 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(20, 0, 0, 0);
  }
  return toLocalInputValue(d);
}

function formatTargetLabel(targetAt) {
  try {
    return new Date(targetAt).toLocaleString("tr-TR", {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function ChapterCountdownWidget({
  mode = "board", // "board" | "compact" | "book"
  authorId,
  storyId,
  storyTitle = "",
  isOwner = false,
  onNotify,
}) {
  const { user, requireAuth } = useContext(AuthContext);
  const currentUser = user?.user || user;
  const navigate = useNavigate();

  const [countdowns, setCountdowns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [formOpen, setFormOpen] = useState(false);
  const [editingStoryId, setEditingStoryId] = useState("");
  const [chapterLabel, setChapterLabel] = useState("");
  const [targetInput, setTargetInput] = useState(() => getPresetTarget("tomorrow"));
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [authorBooks, setAuthorBooks] = useState([]);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const [remBusy, setRemBusy] = useState({});
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [localNotice, setLocalNotice] = useState(null);

  const notify = useCallback(
    (type, message) => {
      if (typeof onNotify === "function") {
        onNotify(type, message);
      } else {
        setLocalNotice({ type, message });
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (!localNotice) return undefined;
    const t = setTimeout(() => setLocalNotice(null), 4000);
    return () => clearTimeout(t);
  }, [localNotice]);

  const loadCountdowns = useCallback(async () => {
    if (mode === "book") {
      if (!storyId) {
        setCountdowns([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const { data } = await getStoryCountdown(storyId);
        setCountdowns(data ? [data] : []);
      } catch {
        setCountdowns([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!authorId) {
      setCountdowns([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await getAuthorCountdowns(authorId);
      setCountdowns(Array.isArray(data) ? data : []);
    } catch {
      setCountdowns([]);
    } finally {
      setLoading(false);
    }
  }, [mode, authorId, storyId]);

  useEffect(() => {
    loadCountdowns();
  }, [loadCountdowns, currentUser?.id]);

  const hasActive = useMemo(
    () => countdowns.some((cd) => cd.status === "active"),
    [countdowns]
  );

  useEffect(() => {
    if (!hasActive) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasActive]);

  const ensureBooksLoaded = useCallback(async () => {
    if (mode !== "board" || !isOwner || !authorId || booksLoaded) return;
    try {
      const { data } = await getMyBooks(authorId);
      const list = Array.isArray(data) ? data : [];
      setAuthorBooks(list);
      if (list.length > 0 && !editingStoryId) {
        setEditingStoryId(String(list[0].id));
      }
    } catch {
      setAuthorBooks([]);
    } finally {
      setBooksLoaded(true);
    }
  }, [mode, isOwner, authorId, booksLoaded, editingStoryId]);

  const openCreateForm = async (prefill = null) => {
    setFormError("");
    if (mode === "board") {
      await ensureBooksLoaded();
    }
    if (prefill) {
      setEditingStoryId(String(prefill.story_id));
      setChapterLabel(prefill.chapter_label || "");
      setNote(prefill.note || "");
      const existingDate = new Date(prefill.target_at);
      if (prefill.status === "active" && existingDate.getTime() > Date.now() + 5 * 60 * 1000) {
        setTargetInput(toLocalInputValue(existingDate));
      } else {
        setTargetInput(getPresetTarget("tomorrow"));
      }
    } else {
      setEditingStoryId(
        mode === "book"
          ? String(storyId || "")
          : authorBooks[0]?.id
          ? String(authorBooks[0].id)
          : ""
      );
      setChapterLabel("");
      setNote("");
      setTargetInput(getPresetTarget("tomorrow"));
    }
    setFormOpen(true);
  };

  const handleCloseForm = () => {
    setFormOpen(false);
    setFormError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");

    const selectedStoryId = mode === "book" ? Number(storyId) : Number(editingStoryId);
    if (!Number.isInteger(selectedStoryId) || selectedStoryId <= 0) {
      setFormError("Lütfen geri sayım kurmak istediğiniz kitabı seçin.");
      return;
    }

    if (!targetInput) {
      setFormError("Lütfen yayın tarihi ve saatini seçin.");
      return;
    }
    const parsedTarget = new Date(targetInput);
    if (Number.isNaN(parsedTarget.getTime())) {
      setFormError("Lütfen geçerli bir tarih ve saat girin.");
      return;
    }
    if (parsedTarget.getTime() < Date.now() + 2 * 60 * 1000) {
      setFormError("Geri sayım en az 2 dakika sonrası için ayarlanmalıdır.");
      return;
    }

    const cleanLabel = chapterLabel.trim();
    const cleanNote = note.trim();
    if (cleanLabel && containsProfanity(cleanLabel)) {
      setFormError("Bölüm etiketi topluluk kurallarına aykırı ifadeler içeriyor.");
      return;
    }
    if (cleanNote && containsProfanity(cleanNote)) {
      setFormError("Notunuz topluluk kurallarına aykırı ifadeler içeriyor.");
      return;
    }

    setSaving(true);
    try {
      const { data } = await upsertChapterCountdown({
        storyId: selectedStoryId,
        targetAt: parsedTarget.toISOString(),
        chapterLabel: cleanLabel,
        note: cleanNote,
      });

      setCountdowns((prev) => {
        const filtered = prev.filter((item) => Number(item.story_id) !== Number(data.story_id));
        const next = [data, ...filtered];
        return next.sort((a, b) => {
          if (a.status !== b.status) return a.status === "active" ? -1 : 1;
          return new Date(a.target_at) - new Date(b.target_at);
        });
      });

      setFormOpen(false);
      notify("success", "Yeni bölüm geri sayım sayacı kaydedildi.");
    } catch (err) {
      setFormError(
        err.response?.data?.error || "Geri sayım kaydedilemedi. Lütfen tekrar deneyin."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cd) => {
    setDeletingId(cd.id);
    try {
      await deleteChapterCountdown(cd.id);
      setCountdowns((prev) => prev.filter((item) => item.id !== cd.id));
      setDeleteConfirmId(null);
      notify("success", "Geri sayım sayacı kaldırıldı.");
    } catch (err) {
      notify("error", err.response?.data?.error || "Geri sayım kaldırılamadı.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleReminder = (cd) => {
    requireAuth({
      type: "read",
      title: "Hatırlatıcı Açmak İçin Giriş Yapın",
      message: "Yeni bölüm yayınlandığında haber almak için ücretsiz hesabınızla giriş yapın.",
      onAuthorized: async () => {
        if (remBusy[cd.id]) return;
        setRemBusy((prev) => ({ ...prev, [cd.id]: true }));
        const prevRem = cd.is_reminded;
        const prevCount = cd.reminder_count;
        setCountdowns((prev) =>
          prev.map((item) =>
            item.id === cd.id
              ? {
                  ...item,
                  is_reminded: !prevRem,
                  reminder_count: prevRem ? Math.max(0, prevCount - 1) : prevCount + 1,
                }
              : item
          )
        );
        try {
          const { data } = await toggleCountdownReminder(cd.id);
          setCountdowns((prev) =>
            prev.map((item) =>
              item.id === cd.id
                ? {
                    ...item,
                    is_reminded: Boolean(data.is_reminded),
                    reminder_count: Number(data.reminder_count) || 0,
                  }
                : item
            )
          );
          notify(
            "success",
            data.is_reminded
              ? "Hatırlatıcı açıldı. Bölüm yayınlandığında sana haber vereceğiz."
              : "Hatırlatıcı kapatıldı."
          );
        } catch (err) {
          setCountdowns((prev) =>
            prev.map((item) =>
              item.id === cd.id
                ? { ...item, is_reminded: prevRem, reminder_count: prevCount }
                : item
            )
          );
          notify("error", err.response?.data?.error || "Hatırlatıcı güncellenemedi.");
        } finally {
          setRemBusy((prev) => ({ ...prev, [cd.id]: false }));
        }
      },
    });
  };

  const handleReadPublished = (cd) => {
    if (cd.published_chapter_id) {
      const targetPath = `/books/${cd.story_id}/read/${cd.published_chapter_id}`;
      requireAuth({
        type: "read",
        title: "Kitabı Okumak İçin Giriş Yapın",
        message: `"${cd.story_title || "Bu"}" kitabının yeni bölümünü okuyabilmek için giriş yapın veya ücretsiz üye olun.`,
        targetPath,
        onAuthorized: () => navigate(targetPath),
      });
    } else {
      navigate(`/books/${cd.story_id}`);
    }
  };

  // Boş durumda compact ve ziyaretçi book modları hiçbir şey render etmesin
  if (loading) {
    return null;
  }

  if (mode === "compact" && countdowns.length === 0) {
    return null;
  }

  if (mode === "book" && !isOwner && countdowns.length === 0) {
    return null;
  }

  if (mode === "board" && !isOwner && countdowns.length === 0) {
    return null;
  }

  const renderCard = (cd) => {
    const isPublished = cd.status === "published";
    const time = getTimeParts(cd.target_at, nowMs);
    const coverSrc = getCoverUrl(cd.story_cover);
    const showCover = mode !== "book";

    return (
      <div
        key={cd.id}
        className={`ccd-card ${isPublished ? "ccd-card-published" : time.isOverdue ? "ccd-card-overdue" : ""}`}
      >
        <div className="ccd-card-main">
          {showCover && (
            <button
              type="button"
              className="ccd-cover-btn"
              onClick={() => navigate(`/books/${cd.story_id}`)}
              title={cd.story_title}
            >
              {coverSrc ? (
                <img src={coverSrc} alt={cd.story_title} className="ccd-cover-img" />
              ) : (
                <div className="ccd-cover-placeholder">S.</div>
              )}
            </button>
          )}

          <div className="ccd-card-body">
            <div className="ccd-eyebrow-row">
              <span
                className={`ccd-badge ${
                  isPublished ? "ccd-badge-live" : time.isOverdue ? "ccd-badge-soft" : "ccd-badge-active"
                }`}
              >
                {isPublished
                  ? "Yeni Bölüm Yayında"
                  : time.isOverdue
                  ? "Son Dokunuşlar"
                  : "Yeni Bölüm Geri Sayımı"}
              </span>
              {cd.chapter_label && <span className="ccd-label-chip">{cd.chapter_label}</span>}
              {!isPublished && cd.reminder_count > 0 && (
                <span className="ccd-waiting-chip">
                  {cd.reminder_count} okur bekliyor
                </span>
              )}
            </div>

            {mode !== "book" && (
              <button
                type="button"
                className="ccd-story-title"
                onClick={() => navigate(`/books/${cd.story_id}`)}
              >
                {cd.story_title}
              </button>
            )}

            {isPublished ? (
              <p className="ccd-status-text">
                {cd.chapter_label
                  ? `${cd.chapter_label} yayınlandı! Hemen okumaya başlayabilirsin.`
                  : "Beklediğin yeni bölüm yayınlandı! Hemen okumaya başlayabilirsin."}
              </p>
            ) : time.isOverdue ? (
              <div className="ccd-overdue-box">
                <div className="ccd-overdue-title">
                  Son dokunuşlar yapılıyor — çok yakında yayında
                </div>
                <p className="ccd-overdue-text">
                  Yazarımız yeni bölüm üzerinde son düzenlemeleri yapıyor. Bölüm yayınlandığında
                  hatırlatıcı açan okurlara anında haber verilecek.
                </p>
              </div>
            ) : (
              <>
                <div className="ccd-timer-grid" aria-label="Kalan süre">
                  <div className="ccd-time-tile">
                    <span className="ccd-time-num">{pad2(time.days)}</span>
                    <span className="ccd-time-lbl">Gün</span>
                  </div>
                  <div className="ccd-time-tile">
                    <span className="ccd-time-num">{pad2(time.hours)}</span>
                    <span className="ccd-time-lbl">Saat</span>
                  </div>
                  <div className="ccd-time-tile">
                    <span className="ccd-time-num">{pad2(time.minutes)}</span>
                    <span className="ccd-time-lbl">Dakika</span>
                  </div>
                  <div className="ccd-time-tile">
                    <span className="ccd-time-num">{pad2(time.seconds)}</span>
                    <span className="ccd-time-lbl">Saniye</span>
                  </div>
                </div>
                <div className="ccd-target-date">
                  Tahmini yayın: <strong>{formatTargetLabel(cd.target_at)}</strong>
                </div>
              </>
            )}

            {cd.note && <p className="ccd-note">“{cd.note}”</p>}

            <div className="ccd-actions">
              {isPublished ? (
                <button
                  type="button"
                  className="ccd-btn ccd-btn-primary"
                  onClick={() => handleReadPublished(cd)}
                >
                  Hemen Oku
                </button>
              ) : (
                !isOwner && (
                  <button
                    type="button"
                    className={`ccd-btn ${cd.is_reminded ? "ccd-btn-reminded" : "ccd-btn-primary"}`}
                    onClick={() => handleToggleReminder(cd)}
                    disabled={Boolean(remBusy[cd.id])}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill={cd.is_reminded ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    <span>{cd.is_reminded ? "Hatırlatıcı Açık" : "Hatırlat"}</span>
                  </button>
                )
              )}

              {isOwner && (mode === "board" || mode === "book") && (
                <>
                  {isPublished ? (
                    <button
                      type="button"
                      className="ccd-btn ccd-btn-secondary"
                      onClick={() => openCreateForm({ ...cd, note: "", chapter_label: "" })}
                    >
                      Yeni Sayaç Kur
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ccd-btn ccd-btn-secondary"
                      onClick={() => openCreateForm(cd)}
                    >
                      {time.isOverdue ? "Tarihi Ertele" : "Düzenle / Ertele"}
                    </button>
                  )}

                  {deleteConfirmId === cd.id ? (
                    <div className="ccd-confirm-inline">
                      <span>Kaldırılsın mı?</span>
                      <button
                        type="button"
                        className="ccd-btn ccd-btn-danger"
                        onClick={() => handleDelete(cd)}
                        disabled={deletingId === cd.id}
                      >
                        {deletingId === cd.id ? "Siliniyor..." : "Evet"}
                      </button>
                      <button
                        type="button"
                        className="ccd-btn ccd-btn-ghost"
                        onClick={() => setDeleteConfirmId(null)}
                        disabled={deletingId === cd.id}
                      >
                        Vazgeç
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="ccd-btn ccd-btn-ghost"
                      onClick={() => setDeleteConfirmId(cd.id)}
                    >
                      Kaldır
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`ccd-wrap ccd-mode-${mode}`}>
      {localNotice && (
        <div className={`ccd-local-notice ccd-notice-${localNotice.type}`}>
          {localNotice.message}
        </div>
      )}

      {/* Yazar için boş kitap sayfası daveti */}
      {mode === "book" && isOwner && countdowns.length === 0 && !formOpen && (
        <div className="ccd-invite-strip">
          <div className="ccd-invite-text">
            <strong>Yeni bölüm ne zaman geliyor?</strong>
            <span>Okurların için geri sayım sayacı kur; bölüm yayınlandığında otomatik haber verelim.</span>
          </div>
          <button
            type="button"
            className="ccd-btn ccd-btn-secondary"
            onClick={() => openCreateForm(null)}
          >
            Sayaç Kur
          </button>
        </div>
      )}

      {/* Pano üst aksiyon çubuğu (sadece yazarın kendi panosunda) */}
      {mode === "board" && isOwner && !formOpen && (
        <div className="ccd-board-bar">
          <div>
            <h4 className="ccd-board-title">Yeni Bölüm Geri Sayım Sayacı</h4>
            <p className="ccd-board-sub">
              Okurların sıradaki bölümü beklerken hatırlatıcı açabilsin; bölümü yayınladığında otomatik haber verelim.
            </p>
          </div>
          <button
            type="button"
            className="ccd-btn ccd-btn-primary"
            onClick={() => openCreateForm(null)}
          >
            Yeni Bölüm Sayacı Kur
          </button>
        </div>
      )}

      {/* Yazar Formu */}
      {isOwner && (mode === "board" || mode === "book") && formOpen && (
        <form className="ccd-form" onSubmit={handleSubmit}>
          <div className="ccd-form-head">
            <h4>
              {mode === "book" && storyTitle
                ? `"${storyTitle}" İçin Geri Sayım`
                : "Yeni Bölüm Geri Sayımı"}
            </h4>
            <button
              type="button"
              className="ccd-form-close"
              onClick={handleCloseForm}
              disabled={saving}
              aria-label="Formu kapat"
            >
              ✕
            </button>
          </div>

          {mode === "board" && booksLoaded && authorBooks.length === 0 ? (
            <div className="ccd-no-books">
              Sayaç kurmak için önce bir kitap oluşturmalısınız.
            </div>
          ) : (
            <>
              {mode === "board" && (
                <div className="ccd-field">
                  <label htmlFor="ccd-story-select">Kitap</label>
                  <select
                    id="ccd-story-select"
                    value={editingStoryId}
                    onChange={(e) => setEditingStoryId(e.target.value)}
                    required
                  >
                    {authorBooks.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="ccd-form-row">
                <div className="ccd-field">
                  <label htmlFor="ccd-label-input">Bölüm Etiketi (isteğe bağlı)</label>
                  <input
                    id="ccd-label-input"
                    type="text"
                    value={chapterLabel}
                    onChange={(e) => setChapterLabel(e.target.value)}
                    maxLength={120}
                    placeholder="Örn: 5. Bölüm"
                  />
                </div>

                <div className="ccd-field">
                  <label htmlFor="ccd-target-input">Yayın Tarihi ve Saati</label>
                  <input
                    id="ccd-target-input"
                    type="datetime-local"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="ccd-presets">
                <span className="ccd-presets-lbl">Hızlı seç:</span>
                <button
                  type="button"
                  className="ccd-preset-pill"
                  onClick={() => setTargetInput(getPresetTarget("tomorrow"))}
                >
                  Yarın 21:00
                </button>
                <button
                  type="button"
                  className="ccd-preset-pill"
                  onClick={() => setTargetInput(getPresetTarget("twoDays"))}
                >
                  2 Gün Sonra 21:00
                </button>
                <button
                  type="button"
                  className="ccd-preset-pill"
                  onClick={() => setTargetInput(getPresetTarget("sunday"))}
                >
                  Bu Pazar 20:00
                </button>
              </div>

              <div className="ccd-field">
                <label htmlFor="ccd-note-input">Kısa İpucu / Not (isteğe bağlı)</label>
                <textarea
                  id="ccd-note-input"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={240}
                  placeholder="Örn: Bu bölümde Aslıhan’ı büyük bir sürpriz bekliyor..."
                />
                <div className="ccd-char-count">{note.length} / 240</div>
              </div>

              {formError && <div className="ccd-form-error">{formError}</div>}

              <div className="ccd-form-foot">
                <button
                  type="button"
                  className="ccd-btn ccd-btn-ghost"
                  onClick={handleCloseForm}
                  disabled={saving}
                >
                  Vazgeç
                </button>
                <button type="submit" className="ccd-btn ccd-btn-primary" disabled={saving}>
                  {saving ? "Kaydediliyor..." : "Sayacı Kaydet"}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* Sayaç Kartları */}
      {countdowns.length > 0 && (
        <div className="ccd-list">{countdowns.map(renderCard)}</div>
      )}
    </div>
  );
}
