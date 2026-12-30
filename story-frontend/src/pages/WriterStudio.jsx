import { useState, useEffect, useContext, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import {
  getMyBooks,
  getChaptersByBook,
  deleteChapter,
  updateBook,
  deleteBook,
  uploadCover,
  toggleBookPublish,
  getAuthorAnalytics,
} from "../services/bookService";
import { getCoverUrl, formatUploadError } from "../utils/coverHelper";
import ChapterCountdownWidget from "../components/ChapterCountdownWidget";
import AuthorAnalyticsWeb from "../components/AuthorAnalyticsWeb";
import AuthorBoard from "../components/AuthorBoard";
import ShareCardModal from "../components/ShareCardModal";
import Footer from "../components/Footer";
import "./writerStudio.css";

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
  "Rastgele / Diğer",
];

function isBookPublished(book) {
  return book?.is_published !== false && book?.status !== "draft";
}

function cleanDisplayName(name) {
  if (!name || typeof name !== "string" || !name.trim()) return "Yazar";
  let cleaned = name.trim();
  if (cleaned.includes("@")) {
    cleaned = cleaned.split("@")[0].replace(/[._-]/g, " ");
  }
  return cleaned;
}

export default function WriterStudio() {
  const { user } = useContext(AuthContext);
  const currentUser = user?.user || user;
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("eserler");
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [openMenuId, setOpenMenuId] = useState(null);
  const [publishBusyIds, setPublishBusyIds] = useState({});

  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Bölüm Yönetimi modalı
  const [chaptersModalBook, setChaptersModalBook] = useState(null);
  const [chaptersList, setChaptersList] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [confirmChapterDelete, setConfirmChapterDelete] = useState(null);
  const [deletingChapter, setDeletingChapter] = useState(false);

  // Kitap Düzenleme modalı
  const [editModalBook, setEditModalBook] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", description: "", category: "", cover_url: "" });
  const [editCoverFile, setEditCoverFile] = useState(null);
  const [editCoverPreview, setEditCoverPreview] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const editFileInputRef = useRef(null);

  // Kitap Silme onay modalı
  const [deleteModalBook, setDeleteModalBook] = useState(null);
  const [deletingBook, setDeletingBook] = useState(false);

  // Paylaşım Kartı Stüdyosu modalı
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBook, setShareBook] = useState(null);

  // Toast
  const [toast, setToast] = useState({ show: false, type: "success", msg: "" });
  const showToast = (type, msg) => {
    setToast({ show: true, type, msg });
    setTimeout(() => setToast((t) => ({ ...t, show: false })), 3200);
  };

  const displayName = cleanDisplayName(currentUser?.authorName || currentUser?.username || currentUser?.name);

  const loadBooks = () => {
    if (!currentUser?.id) return;
    setLoading(true);
    setError("");
    getMyBooks(currentUser.id)
      .then(({ data }) => setBooks(Array.isArray(data) ? data : []))
      .catch(() => setError("Eserlerin yüklenemedi. Lütfen tekrar dene."))
      .finally(() => setLoading(false));
  };

  const loadAnalytics = () => {
    if (!currentUser?.id) return;
    setAnalyticsLoading(true);
    getAuthorAnalytics()
      .then(({ data }) => setAnalytics(data))
      .catch(() => setAnalytics(null))
      .finally(() => setAnalyticsLoading(false));
  };

  useEffect(() => {
    loadBooks();
    loadAnalytics();
  }, [currentUser?.id]);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e) => {
      if (!e.target.closest(".ws-menu-wrap")) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [openMenuId]);

  const stats = useMemo(() => {
    const publishedCount = books.filter(isBookPublished).length;
    const draftCount = books.length - publishedCount;
    const totalChapters = books.reduce((sum, b) => sum + (Number(b.chapter_count) || 0), 0);
    const totalReads = Math.max(
      books.reduce((sum, b) => sum + (Number(b.read_count) || 0), 0),
      Number(analytics?.summary?.totalReaders) || 0
    );
    return { publishedCount, draftCount, totalChapters, totalReads };
  }, [books, analytics]);

  const filteredBooks = books.filter((b) => {
    if (statusFilter === "published") return isBookPublished(b);
    if (statusFilter === "draft") return !isBookPublished(b);
    return true;
  });

  // Yayınla / Taslağa Al
  const handleTogglePublish = async (book) => {
    const currentlyPublished = isBookPublished(book);
    const nextPublished = !currentlyPublished;
    setPublishBusyIds((prev) => ({ ...prev, [book.id]: true }));
    try {
      await toggleBookPublish(book.id, nextPublished);
      setBooks((prev) =>
        prev.map((b) =>
          b.id === book.id
            ? { ...b, is_published: nextPublished, status: nextPublished ? "active" : "draft" }
            : b
        )
      );
      showToast(
        "success",
        nextPublished ? `"${book.title}" yayına alındı.` : `"${book.title}" taslaklara alındı.`
      );
    } catch {
      showToast("error", "Yayın durumu güncellenemedi.");
    } finally {
      setPublishBusyIds((prev) => ({ ...prev, [book.id]: false }));
    }
  };

  // Bölüm Yönetimi
  const handleOpenChapters = (book) => {
    setChaptersModalBook(book);
    setChaptersList([]);
    setChaptersLoading(true);
    setConfirmChapterDelete(null);
    getChaptersByBook(book.id)
      .then(({ data }) => setChaptersList(Array.isArray(data) ? data : []))
      .catch(() => showToast("error", "Bölümler yüklenemedi."))
      .finally(() => setChaptersLoading(false));
  };

  const handleConfirmDeleteChapter = async () => {
    if (!confirmChapterDelete || !chaptersModalBook) return;
    setDeletingChapter(true);
    try {
      await deleteChapter(confirmChapterDelete.id);
      setChaptersList((prev) => prev.filter((c) => c.id !== confirmChapterDelete.id));
      setBooks((prev) =>
        prev.map((b) =>
          b.id === chaptersModalBook.id
            ? { ...b, chapter_count: Math.max(0, (Number(b.chapter_count) || 1) - 1) }
            : b
        )
      );
      showToast("success", "Bölüm silindi.");
      setConfirmChapterDelete(null);
    } catch {
      showToast("error", "Bölüm silinemedi.");
    } finally {
      setDeletingChapter(false);
    }
  };

  // Kitap Düzenleme
  const handleOpenEdit = (book) => {
    setEditModalBook(book);
    setEditForm({
      title: book.title || "",
      description: book.description || book.summary || "",
      category: book.category || book.genre || "Kurgu",
      cover_url: book.cover_url || book.cover_image || "",
    });
    setEditCoverFile(null);
    setEditCoverPreview(getCoverUrl(book.cover_url || book.cover_image));
    setEditError("");
  };

  const handleEditCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditCoverFile(file);
    setEditCoverPreview(URL.createObjectURL(file));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editModalBook) return;
    if (!editForm.title.trim()) {
      setEditError("Kitap adı boş bırakılamaz.");
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      let nextCoverUrl = editForm.cover_url || null;
      if (editCoverFile) {
        const { data: upData } = await uploadCover(editCoverFile);
        nextCoverUrl = upData.url;
      }
      const { data } = await updateBook(editModalBook.id, {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        category: editForm.category,
        cover_url: nextCoverUrl,
      });
      setBooks((prev) =>
        prev.map((b) =>
          b.id === editModalBook.id
            ? {
                ...b,
                ...(data || {}),
                title: editForm.title.trim(),
                description: editForm.description.trim(),
                category: editForm.category,
                cover_url: nextCoverUrl,
              }
            : b
        )
      );
      setEditModalBook(null);
      showToast("success", "Kitap bilgileri güncellendi.");
    } catch (err) {
      setEditError(formatUploadError(err, "Kitap güncellenemedi."));
    } finally {
      setEditSaving(false);
    }
  };

  // Kitap Silme
  const handleConfirmDeleteBook = async () => {
    if (!deleteModalBook) return;
    setDeletingBook(true);
    try {
      await deleteBook(deleteModalBook.id);
      setBooks((prev) => prev.filter((b) => b.id !== deleteModalBook.id));
      showToast("success", `"${deleteModalBook.title}" silindi.`);
      setDeleteModalBook(null);
    } catch {
      showToast("error", "Kitap silinemedi.");
    } finally {
      setDeletingBook(false);
    }
  };

  // Paylaşım Kartı Aç
  const openShareForBook = (bookItem = null) => {
    setShareBook(bookItem);
    setShareOpen(true);
  };

  return (
    <>
      <div className="ws-page">
        <div className="ws-container">
          {/* Çalışma Masası Başlığı */}
          <header className="ws-header">
            <div className="ws-header-left">
              <span className="ws-eyebrow">SCRIBE YAZAR STÜDYOSU</span>
              <h1 className="ws-title">Merhaba, {displayName}</h1>
              <p className="ws-summary">
                <span>{stats.publishedCount} yayında</span>
                <span className="ws-dot">·</span>
                <span>{stats.draftCount} taslak</span>
                <span className="ws-dot">·</span>
                <span>{stats.totalChapters} bölüm</span>
                <span className="ws-dot">·</span>
                <span>{stats.totalReads} okunma</span>
              </p>
            </div>

            <div className="ws-header-actions">
              <button
                type="button"
                className="ws-btn ws-btn-secondary"
                onClick={() => openShareForBook(books[0] || null)}
              >
                Paylaşım Kartı
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-primary"
                onClick={() => navigate("/add-book")}
              >
                + Yeni Kitap
              </button>
            </div>
          </header>

          {/* 4 Odaklanmış Çalışma Masası Sekmesi */}
          <nav className="ws-tabs" aria-label="Yazar Stüdyosu Sekmeleri">
            <button
              type="button"
              className={`ws-tab ${activeTab === "eserler" ? "active" : ""}`}
              onClick={() => setActiveTab("eserler")}
            >
              Eserlerim ({books.length})
            </button>
            <button
              type="button"
              className={`ws-tab ${activeTab === "takvim" ? "active" : ""}`}
              onClick={() => setActiveTab("takvim")}
            >
              Yayın Takvimi
            </button>
            <button
              type="button"
              className={`ws-tab ${activeTab === "istatistikler" ? "active" : ""}`}
              onClick={() => setActiveTab("istatistikler")}
            >
              İstatistikler
            </button>
            <button
              type="button"
              className={`ws-tab ${activeTab === "pano" ? "active" : ""}`}
              onClick={() => setActiveTab("pano")}
            >
              Okur Panosu
            </button>
          </nav>

          {/* İçerik */}
          <main className="ws-content">
            {activeTab === "eserler" && (
              <section>
                {books.length > 0 && (
                  <div className="ws-filter-row" role="tablist" aria-label="Durum filtresi">
                    <button
                      type="button"
                      className={`ws-filter-pill ${statusFilter === "all" ? "active" : ""}`}
                      onClick={() => setStatusFilter("all")}
                    >
                      Tümü ({books.length})
                    </button>
                    <button
                      type="button"
                      className={`ws-filter-pill ${statusFilter === "published" ? "active" : ""}`}
                      onClick={() => setStatusFilter("published")}
                    >
                      Yayında ({stats.publishedCount})
                    </button>
                    <button
                      type="button"
                      className={`ws-filter-pill ${statusFilter === "draft" ? "active" : ""}`}
                      onClick={() => setStatusFilter("draft")}
                    >
                      Taslaklar ({stats.draftCount})
                    </button>
                  </div>
                )}

                {loading ? (
                  <div className="ws-empty">
                    <div className="ws-spinner" />
                  </div>
                ) : error ? (
                  <div className="ws-empty">
                    <p className="ws-error-text">{error}</p>
                    <button type="button" className="ws-btn ws-btn-secondary" onClick={loadBooks}>
                      Tekrar Dene
                    </button>
                  </div>
                ) : books.length === 0 ? (
                  <div className="ws-empty-desk">
                    <div className="ws-empty-monogram">S.</div>
                    <h2>Çalışma masan hazır</h2>
                    <p>
                      İlk hikayeni birkaç adımda başlat; bölümlerini güvenle yaz, taslaklarını sakla ve hazır olduğunda okurlarla buluştur.
                    </p>
                    <button
                      type="button"
                      className="ws-btn ws-btn-primary"
                      onClick={() => navigate("/add-book")}
                    >
                      + İlk Kitabını Oluştur
                    </button>
                  </div>
                ) : filteredBooks.length === 0 ? (
                  <div className="ws-empty">
                    <p>Bu filtrede henüz eser bulunmuyor.</p>
                  </div>
                ) : (
                  <div className="ws-book-list">
                    {filteredBooks.map((book) => {
                      const published = isBookPublished(book);
                      const coverSrc = getCoverUrl(book.cover_url || book.cover_image);
                      return (
                        <article key={book.id} className="ws-book-row">
                          <div
                            className="ws-book-cover"
                            onClick={() => navigate(`/books/${book.id}`)}
                            title={`${book.title} sayfasına git`}
                          >
                            {coverSrc ? (
                              <img src={coverSrc} alt={book.title} />
                            ) : (
                              <span className="ws-cover-fallback">S.</span>
                            )}
                          </div>

                          <div className="ws-book-main">
                            <div className="ws-book-meta-top">
                              <span className={`ws-status-pill ${published ? "published" : "draft"}`}>
                                {published ? "Yayında" : "Taslak"}
                              </span>
                              {book.category && (
                                <span className="ws-category-text">{book.category}</span>
                              )}
                            </div>

                            <h3
                              className="ws-book-title"
                              onClick={() => navigate(`/books/${book.id}`)}
                            >
                              {book.title}
                            </h3>

                            <p className="ws-book-numbers">
                              {book.chapter_count || 0} Bölüm
                              <span className="ws-dot">·</span>
                              {book.read_count || 0} Okunma
                            </p>
                          </div>

                          <div className="ws-book-actions">
                            <button
                              type="button"
                              className="ws-btn ws-btn-primary ws-btn-sm"
                              onClick={() => navigate(`/books/${book.id}/add-chapter`)}
                            >
                              + Bölüm Yaz
                            </button>
                            <button
                              type="button"
                              className="ws-btn ws-btn-secondary ws-btn-sm"
                              onClick={() => handleOpenChapters(book)}
                            >
                              Bölümleri Yönet
                            </button>
                            <button
                              type="button"
                              className="ws-btn ws-btn-ghost ws-btn-sm"
                              onClick={() => openShareForBook(book)}
                            >
                              Paylaşım Kartı
                            </button>

                            <div className="ws-menu-wrap">
                              <button
                                type="button"
                                className="ws-more-btn"
                                aria-label="Diğer işlemler"
                                aria-expanded={openMenuId === book.id}
                                onClick={() =>
                                  setOpenMenuId((prev) => (prev === book.id ? null : book.id))
                                }
                              >
                                ⋯
                              </button>

                              {openMenuId === book.id && (
                                <div className="ws-dropdown" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ws-dropdown-item"
                                    disabled={!!publishBusyIds[book.id]}
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleTogglePublish(book);
                                    }}
                                  >
                                    {published ? "Taslağa Al" : "Yayına Al"}
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ws-dropdown-item"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleOpenEdit(book);
                                    }}
                                  >
                                    Kitabı Düzenle
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ws-dropdown-item"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      navigate(`/books/${book.id}`);
                                    }}
                                  >
                                    Kitabı Gör
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ws-dropdown-item danger"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeleteModalBook(book);
                                    }}
                                  >
                                    Kitabı Sil
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === "takvim" && (
              <section className="ws-panel-clean">
                <div className="ws-panel-intro">
                  <h2>Bölüm Yayın Takvimi</h2>
                  <p>
                    Yeni bölümün geleceği tarihi belirle; profilinde ve kitap sayfanda okurlar için geri sayım ve hatırlatıcı otomatik çalışsın.
                  </p>
                </div>
                <ChapterCountdownWidget
                  mode="board"
                  authorId={currentUser?.id}
                  isOwner={true}
                  onNotify={showToast}
                />
              </section>
            )}

            {activeTab === "istatistikler" && (
              <section>
                {books.length > 0 || analyticsLoading ? (
                  <AuthorAnalyticsWeb
                    analytics={analytics}
                    loading={analyticsLoading}
                    totalReads={stats.totalReads}
                    publishedCount={stats.publishedCount}
                    draftCount={stats.draftCount}
                  />
                ) : (
                  <div className="ws-empty-desk">
                    <div className="ws-empty-monogram">S.</div>
                    <h2>İstatistiklerin burada birikecek</h2>
                    <p>
                      İlk kitabını oluşturduğunda haftalık okunma grafikleri ve bölüm etkileşimlerin otomatik olarak burada görünecek.
                    </p>
                    <button
                      type="button"
                      className="ws-btn ws-btn-primary"
                      onClick={() => navigate("/add-book")}
                    >
                      + İlk Kitabını Oluştur
                    </button>
                  </div>
                )}
              </section>
            )}

            {activeTab === "pano" && (
              <section className="ws-panel-clean">
                <div className="ws-panel-intro">
                  <h2>Okur Panosu &amp; Duyurular</h2>
                  <p>
                    Okurlarına yeni bölüm haberlerini duyurabilir, gelen soru ve yorumları tek yerden yanıtlayabilirsin.
                  </p>
                </div>
                <AuthorBoard
                  ownerId={currentUser?.id}
                  ownerName={displayName}
                  isOwner={true}
                  onNotify={showToast}
                />
              </section>
            )}
          </main>
        </div>
      </div>

      {/* Bölüm Yönetimi Modalı */}
      {chaptersModalBook && (
        <div className="ws-modal-overlay" onClick={() => setChaptersModalBook(null)}>
          <div className="ws-modal ws-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="ws-modal-header">
              <div>
                <h3>Bölümleri Yönet</h3>
                <p>{chaptersModalBook.title}</p>
              </div>
              <button
                type="button"
                className="ws-modal-close"
                onClick={() => setChaptersModalBook(null)}
                aria-label="Kapat"
              >
                ✕
              </button>
            </div>

            <div className="ws-modal-toolbar">
              <span>{chaptersList.length} bölüm</span>
              <button
                type="button"
                className="ws-btn ws-btn-primary ws-btn-sm"
                onClick={() => {
                  const id = chaptersModalBook.id;
                  setChaptersModalBook(null);
                  navigate(`/books/${id}/add-chapter`);
                }}
              >
                + Yeni Bölüm Yaz
              </button>
            </div>

            <div className="ws-modal-body">
              {chaptersLoading ? (
                <div className="ws-empty"><div className="ws-spinner" /></div>
              ) : chaptersList.length === 0 ? (
                <div className="ws-empty">
                  <p>Bu kitapta henüz bölüm yok.</p>
                </div>
              ) : (
                <div className="ws-chapter-list">
                  {chaptersList.map((ch) => (
                    <div key={ch.id} className="ws-chapter-row">
                      <div className="ws-chapter-info">
                        <span className="ws-chapter-num">#{ch.order_number || ch.chapter_number}</span>
                        <span className="ws-chapter-title">{ch.title}</span>
                      </div>
                      <div className="ws-chapter-actions">
                        <button
                          type="button"
                          className="ws-btn ws-btn-secondary ws-btn-xs"
                          onClick={() => {
                            const bid = chaptersModalBook.id;
                            setChaptersModalBook(null);
                            navigate(`/books/${bid}/edit-chapter/${ch.id}`);
                          }}
                        >
                          Düzenle
                        </button>
                        <button
                          type="button"
                          className="ws-btn ws-btn-danger-ghost ws-btn-xs"
                          onClick={() => setConfirmChapterDelete(ch)}
                        >
                          Sil
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {confirmChapterDelete && (
                <div className="ws-inline-confirm">
                  <span>&ldquo;{confirmChapterDelete.title}&rdquo; bölümü silinsin mi?</span>
                  <div className="ws-inline-confirm-btns">
                    <button
                      type="button"
                      className="ws-btn ws-btn-secondary ws-btn-xs"
                      onClick={() => setConfirmChapterDelete(null)}
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      className="ws-btn ws-btn-danger ws-btn-xs"
                      disabled={deletingChapter}
                      onClick={handleConfirmDeleteChapter}
                    >
                      {deletingChapter ? "Siliniyor..." : "Evet, Sil"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kitap Düzenleme Modalı */}
      {editModalBook && (
        <div className="ws-modal-overlay" onClick={() => setEditModalBook(null)}>
          <div className="ws-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ws-modal-header">
              <div>
                <h3>Kitabı Düzenle</h3>
                <p>{editModalBook.title}</p>
              </div>
              <button
                type="button"
                className="ws-modal-close"
                onClick={() => setEditModalBook(null)}
                aria-label="Kapat"
              >
                ✕
              </button>
            </div>

            <form className="ws-modal-form" onSubmit={handleSaveEdit}>
              {editError && <div className="ws-form-error">{editError}</div>}

              <div className="ws-edit-cover-box">
                <div className="ws-edit-cover-preview">
                  {editCoverPreview ? (
                    <img src={editCoverPreview} alt="Kapak önizleme" />
                  ) : (
                    <span className="ws-cover-fallback">S.</span>
                  )}
                </div>
                <div className="ws-edit-cover-controls">
                  <button
                    type="button"
                    className="ws-btn ws-btn-secondary ws-btn-sm"
                    onClick={() => editFileInputRef.current?.click()}
                  >
                    Kapak Değiştir
                  </button>
                  {editCoverPreview && (
                    <button
                      type="button"
                      className="ws-btn ws-btn-ghost ws-btn-sm"
                      onClick={() => {
                        setEditCoverFile(null);
                        setEditCoverPreview(null);
                        setEditForm((prev) => ({ ...prev, cover_url: "" }));
                      }}
                    >
                      Kapağı Kaldır
                    </button>
                  )}
                  <input
                    ref={editFileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleEditCoverChange}
                  />
                </div>
              </div>

              <label className="ws-field">
                <span>Kitap Adı</span>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                  maxLength={120}
                />
              </label>

              <label className="ws-field">
                <span>Kategori</span>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>

              <label className="ws-field">
                <span>Kitap Özeti</span>
                <textarea
                  rows={4}
                  value={editForm.description}
                  onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                  maxLength={500}
                />
              </label>

              <div className="ws-modal-footer">
                <button
                  type="button"
                  className="ws-btn ws-btn-secondary"
                  onClick={() => setEditModalBook(null)}
                >
                  Vazgeç
                </button>
                <button type="submit" className="ws-btn ws-btn-primary" disabled={editSaving}>
                  {editSaving ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Kitap Silme Onay Modalı */}
      {deleteModalBook && (
        <div className="ws-modal-overlay" onClick={() => setDeleteModalBook(null)}>
          <div className="ws-modal ws-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="ws-modal-header">
              <h3>Kitabı Sil</h3>
              <button
                type="button"
                className="ws-modal-close"
                onClick={() => setDeleteModalBook(null)}
                aria-label="Kapat"
              >
                ✕
              </button>
            </div>
            <div className="ws-modal-body">
              <p className="ws-delete-copy">
                <strong>&ldquo;{deleteModalBook.title}&rdquo;</strong> adlı kitabını ve tüm bölümlerini kalıcı olarak silmek istediğine emin misin?
              </p>
              <div className="ws-modal-footer">
                <button
                  type="button"
                  className="ws-btn ws-btn-secondary"
                  onClick={() => setDeleteModalBook(null)}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  className="ws-btn ws-btn-danger"
                  disabled={deletingBook}
                  onClick={handleConfirmDeleteBook}
                >
                  {deletingBook ? "Siliniyor..." : "Evet, Sil"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Paylaşım Kartı Stüdyosu */}
      <ShareCardModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        initialMode={shareBook ? "book" : books.length > 0 ? "book" : "author"}
        book={shareBook}
        books={books}
        author={{
          username: displayName,
          name: displayName,
          avatarUrl: currentUser?.avatar || currentUser?.avatar_url || "",
          bio: currentUser?.bio || "",
        }}
      />

      <div className={`ws-toast ${toast.type} ${toast.show ? "show" : ""}`}>
        {toast.msg}
      </div>

      <Footer />
    </>
  );
}
