import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { createChapter, getBookById, getChaptersByBook } from "../services/bookService";
import ChapterRichEditor from "../components/ChapterRichEditor";
import { parseMusicEmbed } from "../utils/richText";
import "./addChapter.css";

function countPlainWords(html) {
  if (!html) return 0;
  const plain = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export default function AddChapter() {
  const { bookId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isWelcome = searchParams.get("welcome") === "1";
  const draftKey = `@scribe_chapter_draft_${bookId}`;

  const [bookTitle, setBookTitle] = useState("");
  const [form, setForm] = useState({
    title: "",
    content: "",
    order_number: "",
    music_url: "",
    music_title: "",
  });
  const [musicOpen, setMusicOpen] = useState(false);
  const [recoverableDraft, setRecoverableDraft] = useState(null);
  const [autoSaveTime, setAutoSaveTime] = useState("");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [lastSavedOrder, setLastSavedOrder] = useState(1);

  const musicPreview = form.music_url.trim() ? parseMusicEmbed(form.music_url) : null;
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, type: "", msg: "" });

  const wordCount = useMemo(() => countPlainWords(form.content), [form.content]);
  const readMinutes = wordCount > 0 ? Math.max(1, Math.round(wordCount / 200)) : 0;

  // Kitap başlığını ve sonraki bölüm sıra numarasını otomatik getir
  useEffect(() => {
    let active = true;
    Promise.all([
      getBookById(bookId).catch(() => ({ data: null })),
      getChaptersByBook(bookId).catch(() => ({ data: [] })),
    ]).then(([bookRes, chRes]) => {
      if (!active) return;
      if (bookRes?.data?.title) {
        setBookTitle(bookRes.data.title);
      }
      const list = Array.isArray(chRes?.data) ? chRes.data : [];
      const maxOrder = list.reduce(
        (max, ch) => Math.max(max, Number(ch.order_number || ch.chapter_number) || 0),
        0
      );
      setForm((prev) =>
        prev.order_number ? prev : { ...prev, order_number: String(maxOrder + 1) }
      );
    });
    return () => {
      active = false;
    };
  }, [bookId]);

  // Kayıtlı yerel taslak kontrolü
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.title?.trim() || countPlainWords(parsed.content) > 0)) {
        setRecoverableDraft(parsed);
      }
    } catch {}
  }, [draftKey]);

  // Otomatik taslak kaydı (1.2 sn debounce)
  useEffect(() => {
    if (savedSuccess) return;
    if (!form.title.trim() && countPlainWords(form.content) === 0 && !form.music_url.trim()) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        localStorage.setItem(
          draftKey,
          JSON.stringify({ ...form, savedAt: `${hh}:${mm}` })
        );
        setAutoSaveTime(`${hh}:${mm}`);
      } catch {}
    }, 1200);
    return () => clearTimeout(timer);
  }, [form, draftKey, savedSuccess]);

  const handleRestoreDraft = () => {
    if (!recoverableDraft) return;
    setForm((prev) => ({
      ...prev,
      title: recoverableDraft.title || prev.title,
      content: recoverableDraft.content || prev.content,
      order_number: recoverableDraft.order_number || prev.order_number,
      music_url: recoverableDraft.music_url || "",
      music_title: recoverableDraft.music_title || "",
    }));
    if (recoverableDraft.music_url) setMusicOpen(true);
    setRecoverableDraft(null);
    showToast("success", "Yarım kalan taslağın geri yüklendi");
  };

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {}
    setRecoverableDraft(null);
  };

  const showToast = (type, msg) => {
    setToast({ show: true, type, msg });
    setTimeout(() => setToast((t) => ({ ...t, show: false })), 3000);
  };

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = "Bölüm adı zorunludur.";
    if (!form.order_number || isNaN(form.order_number) || Number(form.order_number) < 1) {
      e.order_number = "Geçerli bir sıra numarası girin.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleChange = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: "" }));
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const savedOrder = Number(form.order_number);
      await createChapter({
        book_id: Number(bookId),
        title: form.title.trim(),
        content: form.content.trim(),
        order_number: savedOrder,
        music_url: musicPreview ? form.music_url.trim() : null,
        music_title: form.music_title.trim() || null,
      });
      try {
        localStorage.removeItem(draftKey);
      } catch {}
      setLastSavedOrder(savedOrder);
      setAutoSaveTime("");
      setSavedSuccess(true);
      showToast("success", "Bölüm kaydedildi");
    } catch (err) {
      console.error(err);
      showToast("error", "Bölüm eklenemedi, lütfen tekrar deneyin");
    } finally {
      setLoading(false);
    }
  };

  const handleWriteAnother = () => {
    setSavedSuccess(false);
    setForm({
      title: "",
      content: "",
      order_number: String(lastSavedOrder + 1),
      music_url: "",
      music_title: "",
    });
    setMusicOpen(false);
    setErrors({});
  };

  return (
    <div className="ac-page">
      <div className="ac-card">
        <div className="ac-top-meta">
          <button className="ac-back" onClick={() => navigate("/profile")}>
            Profile Dön
          </button>
          {autoSaveTime && !savedSuccess && (
            <span className="ac-autosave-pill">Taslak kaydedildi · {autoSaveTime}</span>
          )}
        </div>

        {isWelcome && !savedSuccess && (
          <div className="ac-steps" aria-label="Kitap oluşturma adımları">
            <div className="ac-step done">
              <span className="ac-step-num">✓</span>
              <span>Kitap Bilgileri</span>
            </div>
            <span className="ac-step-line" aria-hidden="true" />
            <div className="ac-step active">
              <span className="ac-step-num">2</span>
              <span>İlk Bölümü Yaz</span>
            </div>
          </div>
        )}

        {savedSuccess ? (
          <div className="ac-success-card">
            <div className="ac-success-monogram">S.</div>
            <h2>Bölümün Yayınlandı</h2>
            <p>
              {bookTitle ? `"${bookTitle}"` : "Kitabın"} için {lastSavedOrder}. bölüm başarıyla kaydedildi. Şimdi ne yapmak istersin?
            </p>
            <div className="ac-success-actions">
              <button
                type="button"
                className="ac-btn"
                onClick={() => navigate(`/books/${bookId}`)}
              >
                Kitabımı Gör
              </button>
              <button
                type="button"
                className="ac-btn ac-btn-outline"
                onClick={handleWriteAnother}
              >
                + Yeni Bölüm Yaz
              </button>
              <button
                type="button"
                className="ac-btn ac-btn-outline"
                onClick={() => navigate("/profile")}
              >
                Profilime Dön
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="ac-eyebrow">{bookTitle || "YENİ BÖLÜM"}</p>
            <h1 className="ac-title">{isWelcome ? "İlk Bölümünü Yaz" : "Yeni Bölüm Ekle"}</h1>
            <p className="ac-subtitle">
              {isWelcome
                ? "Kitabın hazır! İlk bölümü şimdi yazabilir veya daha sonra Profilimden ekleyebilirsin."
                : "Sıra numarası otomatik dolduruldu; yazdıkların cihazında güvenle yedeklenir."}
            </p>

            {recoverableDraft && (
              <div className="ac-draft-banner">
                <span>
                  Yarım kalan bölüm taslağın bulundu
                  {recoverableDraft.savedAt ? ` (${recoverableDraft.savedAt})` : ""}.
                </span>
                <div className="ac-draft-banner-actions">
                  <button type="button" className="ac-draft-restore-btn" onClick={handleRestoreDraft}>
                    Geri Yükle
                  </button>
                  <button type="button" className="ac-draft-discard-btn" onClick={handleDiscardDraft}>
                    Temizle
                  </button>
                </div>
              </div>
            )}

            <div className="ac-title-row">
              <div className="ac-field ac-order-field">
                <label className="ac-label">Sıra No</label>
                <input
                  className="ac-input"
                  type="number"
                  min="1"
                  placeholder="1"
                  value={form.order_number}
                  onChange={handleChange("order_number")}
                />
                {errors.order_number && <p className="ac-field-err">{errors.order_number}</p>}
              </div>

              <div className="ac-field ac-title-field">
                <label className="ac-label">Bölüm Adı</label>
                <input
                  className="ac-input"
                  placeholder="örn. Birinci Bölüm: Başlangıç"
                  value={form.title}
                  onChange={handleChange("title")}
                  maxLength={150}
                />
                {errors.title && <p className="ac-field-err">{errors.title}</p>}
              </div>
            </div>

            <div className="ac-field">
              <label className="ac-label">Bölüm İçeriği</label>
              <ChapterRichEditor
                value={form.content}
                onChange={(val) => setForm((f) => ({ ...f, content: val }))}
                placeholder="Bölüm içeriğini buraya yazın…"
              />
              <div className="ac-word-stats">
                {wordCount} kelime{readMinutes > 0 ? ` · ~${readMinutes} dk okuma` : ""}
              </div>
            </div>

            {musicOpen || form.music_url.trim() ? (
              <div className="ac-music-box">
                <div className="ac-music-head">
                  <label className="ac-label" style={{ marginBottom: 0 }}>
                    Bölüm Müziği (İsteğe Bağlı)
                  </label>
                  <div className="ac-music-head-right">
                    {form.music_url.trim() && (
                      <span className={`ac-music-badge ${musicPreview ? "ok" : "err"}`}>
                        {musicPreview ? `${musicPreview.label} bağlantısı hazır` : "Geçersiz link"}
                      </span>
                    )}
                    <button
                      type="button"
                      className="ac-music-collapse-btn"
                      onClick={() => setMusicOpen(false)}
                    >
                      Gizle
                    </button>
                  </div>
                </div>
                <div className="ac-music-grid">
                  <input
                    className="ac-input"
                    placeholder="YouTube veya Spotify şarkı linki yapıştırın"
                    value={form.music_url}
                    onChange={handleChange("music_url")}
                  />
                  <input
                    className="ac-input"
                    placeholder="Şarkı adı (isteğe bağlı)"
                    value={form.music_title}
                    onChange={handleChange("music_title")}
                    maxLength={120}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="ac-music-toggle"
                onClick={() => setMusicOpen(true)}
              >
                + Bölüm Müziği Ekle (İsteğe Bağlı)
              </button>
            )}

            <div className="ac-divider" />

            <button className="ac-btn" onClick={handleSubmit} disabled={loading}>
              {loading ? <><span className="ac-spinner" /> Kaydediliyor…</> : "Bölümü Kaydet"}
            </button>
          </>
        )}
      </div>

      <div className={`ac-toast ${toast.type} ${toast.show ? "show" : ""}`}>
        {toast.msg}
      </div>
    </div>
  );
}