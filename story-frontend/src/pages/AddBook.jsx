import { useState, useRef, useContext } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { createBook, uploadCover } from "../services/bookService";
import { formatUploadError } from "../utils/coverHelper";
import "./addBook.css";

const CATEGORIES = [
  "Romantizm",
  "Genç Kurgu",
  "Fantastik",
  "Bilim Kurgu",
  "Gizem / Gerilim",
  "Korku",
  "Aksiyon / Macera",
  "Tarihi Kurgu",
  "Hayran Kurgu (Fanfiction)",
  "Mizah",
  "Kısa Hikaye / Şiir",
  "Rastgele / Diğer"
];

export default function AddBook() {
  const { user } = useContext(AuthContext);
  const currentUser = user?.user;
  const navigate = useNavigate();

  const [form, setForm] = useState({ title: "", description: "", category: "" });
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, type: "", msg: "" });
  const fileInputRef = useRef();

  const showToast = (type, msg) => {
    setToast({ show: true, type, msg });
    setTimeout(() => setToast((t) => ({ ...t, show: false })), 3500);
  };

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = "Kitap adı zorunludur.";
    if (!form.description.trim()) e.description = "Açıklama zorunludur.";
    if (!form.category) e.category = "Kategori seçiniz.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleChange = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: "" }));
  };

  const handleCoverChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleRemoveCover = () => {
    setCoverFile(null);
    setCoverPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (asDraft = false) => {
    if (!validate()) return;
    setLoading(true);
    try {
      let cover_url = null;
      if (coverFile) {
        const { data } = await uploadCover(coverFile);
        cover_url = data.url;
      }
      const { data } = await createBook({
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        status: asDraft ? "draft" : "active",
        author_id: currentUser?.id,
        cover_url,
      });
      showToast(
        "success",
        asDraft
          ? "Taslak kaydedildi, ilk bölüm ekranına yönlendiriliyorsunuz..."
          : "Kitap oluşturuldu, 1. bölümü yazabilirsiniz!"
      );
      setTimeout(() => {
        if (data?.id) {
          navigate(`/books/${data.id}/add-chapter?welcome=1&draft=${asDraft ? "1" : "0"}`);
        } else {
          navigate("/profile");
        }
      }, 450);
    } catch (err) {
      console.error(err);
      showToast("error", formatUploadError(err, "Bir hata oluştu, tekrar deneyin"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="addbook-page">
      <div className="addbook-card">
        <button className="addbook-back-btn" onClick={() => navigate("/profile")}>
          Yazar Profiline Dön
        </button>

        <div className="addbook-steps" aria-label="Kitap oluşturma adımları">
          <div className="addbook-step active">
            <span className="addbook-step-num">1</span>
            <span>Kitap Bilgileri</span>
          </div>
          <span className="addbook-step-line" aria-hidden="true" />
          <div className="addbook-step">
            <span className="addbook-step-num">2</span>
            <span>İlk Bölümü Yaz</span>
          </div>
        </div>

        <span className="addbook-eyebrow">YENİ KİTAP</span>
        <h1 className="addbook-title">Yeni Kitap Ekle</h1>
        <p className="addbook-subtitle">
          Önce kitabının temel bilgilerini gir; kaydettiğin anda seni 1. bölüm yazma ekranına aktaracağız.
        </p>

        {/* Kapak Görseli */}
        <div className="addbook-field">
          <label className="addbook-label">Kapak Görseli</label>
          <div
            className={`addbook-cover-zone ${coverPreview ? "has-preview" : ""}`}
            onClick={() => !coverPreview && fileInputRef.current.click()}
          >
            {coverPreview ? (
              <>
                <img src={coverPreview} alt="Kapak önizleme" className="addbook-cover-preview" />
                <button
                  type="button"
                  className="addbook-cover-remove"
                  onClick={(e) => { e.stopPropagation(); handleRemoveCover(); }}
                >
                  ✕ Kaldır
                </button>
              </>
            ) : (
              <div className="addbook-cover-placeholder">
                <span className="addbook-cover-icon">S.</span>
                <p>Kapak görseli yükle</p>
                <span>PNG, JPG veya WEBP — otomatik küçültülür</span>
              </div>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleCoverChange}
          />
        </div>

        {/* Kitap Adı */}
        <div className="addbook-field">
          <label className="addbook-label">Kitap Adı</label>
          <input
            className="addbook-input"
            placeholder="örn. Gece Yarısı Kütüphanesi"
            value={form.title}
            onChange={handleChange("title")}
            maxLength={120}
          />
          {errors.title && <p className="addbook-field-err">{errors.title}</p>}
        </div>

        {/* Kategori */}
        <div className="addbook-field">
          <label className="addbook-label">Kategori</label>
          <div className="addbook-select-wrap">
            <select
              className="addbook-select"
              value={form.category}
              onChange={handleChange("category")}
            >
              <option value="">Kategori seçin…</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {errors.category && <p className="addbook-field-err">{errors.category}</p>}
        </div>

        {/* Açıklama */}
        <div className="addbook-field">
          <label className="addbook-label">Kitap Özeti</label>
          <textarea
            className="addbook-textarea"
            placeholder="Hikayeniz hakkında bir özet yazın…"
            value={form.description}
            onChange={handleChange("description")}
            maxLength={500}
          />
          <p className="addbook-char-count">{form.description.length} / 500</p>
          {errors.description && <p className="addbook-field-err">{errors.description}</p>}
        </div>

        <div className="addbook-divider" />

        <div className="addbook-actions-row">
          <button
            type="button"
            className="addbook-btn addbook-btn-secondary"
            onClick={() => handleSubmit(true)}
            disabled={loading}
          >
            {loading ? "Kaydediliyor…" : "Taslak Olarak Kaydet"}
          </button>
          <button
            type="button"
            className="addbook-btn"
            onClick={() => handleSubmit(false)}
            disabled={loading}
          >
            {loading ? <><span className="addbook-spinner" /> Kaydediliyor…</> : "Yayınla ve 1. Bölümü Yaz"}
          </button>
        </div>
      </div>

      <div className={`addbook-toast ${toast.type} ${toast.show ? "show" : ""}`}>
        {toast.msg}
      </div>
    </div>
  );
}
