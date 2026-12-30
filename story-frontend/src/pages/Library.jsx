import { useState, useEffect, useContext } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { getMySavedBooks, toggleSaveBook } from "../services/bookService";
import { getCoverUrl } from "../utils/coverHelper";
import Footer from "../components/Footer";
import "./library.css";

export default function Library() {
  const { user } = useContext(AuthContext);
  const currentUser = user?.user || user;
  const navigate = useNavigate();

  const [savedBooks, setSavedBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [removingIds, setRemovingIds] = useState({});
  const [lastRead, setLastRead] = useState(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("@scribe_last_read");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.bookId) {
          setLastRead(parsed);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    setLoading(true);
    getMySavedBooks()
      .then(({ data }) => setSavedBooks(Array.isArray(data) ? data : []))
      .catch(() => setSavedBooks([]))
      .finally(() => setLoading(false));
  }, [currentUser?.id]);

  const handleRemove = async (e, bookId) => {
    e.stopPropagation();
    if (removingIds[bookId]) return;
    setRemovingIds((prev) => ({ ...prev, [bookId]: true }));
    const prevList = savedBooks;
    setSavedBooks((prev) => prev.filter((b) => String(b.id) !== String(bookId)));
    try {
      await toggleSaveBook(bookId);
    } catch {
      setSavedBooks(prevList);
    } finally {
      setRemovingIds((prev) => ({ ...prev, [bookId]: false }));
    }
  };

  return (
    <>
      <div className="lib-page">
        <div className="lib-container">
          <header className="lib-header">
            <div>
              <span className="lib-eyebrow">KİTAPLIĞIM</span>
              <h1 className="lib-title">Okuma Listem</h1>
              <p className="lib-subtitle">
                Kaydettiğin kitaplar web ve Android uygulamasında ortak olarak burada durur.
              </p>
            </div>
            {savedBooks.length > 0 && (
              <span className="lib-count">{savedBooks.length} kitap</span>
            )}
          </header>

          {lastRead && lastRead.bookId && (
            <section className="lib-continue-section">
              <div className="lib-section-label">Kaldığın Yerden Devam Et</div>
              <div
                className="lib-continue-card"
                onClick={() =>
                  navigate(
                    lastRead.chapterId
                      ? `/books/${lastRead.bookId}/read/${lastRead.chapterId}`
                      : `/books/${lastRead.bookId}`
                  )
                }
              >
                <div className="lib-continue-cover">
                  {getCoverUrl(lastRead.coverUrl) ? (
                    <img src={getCoverUrl(lastRead.coverUrl)} alt={lastRead.bookTitle} />
                  ) : (
                    <span>S.</span>
                  )}
                </div>
                <div className="lib-continue-meta">
                  <h3>{lastRead.bookTitle}</h3>
                  <p>
                    {lastRead.authorName || "Scribe Yazarı"}
                    {" · "}
                    {lastRead.chapterTitle || `Bölüm ${lastRead.chapterOrder || 1}`}
                  </p>
                </div>
                <span className="lib-continue-btn">Okumaya Devam Et</span>
              </div>
            </section>
          )}

          <section className="lib-saved-section">
            <div className="lib-section-label">Kaydedilen Kitaplar</div>

            {loading ? (
              <div className="lib-empty">
                <div className="lib-spinner" />
              </div>
            ) : savedBooks.length === 0 ? (
              <div className="lib-empty-card">
                <div className="lib-empty-monogram">S.</div>
                <h2>Okuma listen henüz boş</h2>
                <p>
                  Beğendiğin bir kitabın sayfasında &ldquo;Kaydedilenlere Ekle&rdquo; butonuna bastığında burada görünecek.
                </p>
                <button
                  type="button"
                  className="lib-primary-btn"
                  onClick={() => navigate("/")}
                >
                  Kütüphaneyi Keşfet
                </button>
              </div>
            ) : (
              <div className="lib-grid">
                {savedBooks.map((book) => {
                  const coverSrc = getCoverUrl(book.coverImage || book.cover_url);
                  return (
                    <article
                      key={book.id}
                      className="lib-card"
                      onClick={() => navigate(`/books/${book.id}`)}
                    >
                      <div className="lib-card-cover">
                        {coverSrc ? (
                          <img src={coverSrc} alt={book.title} />
                        ) : (
                          <span className="lib-card-fallback">S.</span>
                        )}
                      </div>
                      <div className="lib-card-body">
                        <span className="lib-card-genre">{book.genre || book.category || "Kurgu"}</span>
                        <h3 title={book.title}>{book.title}</h3>
                        <p className="lib-card-author">{book.author || book.author_username || "Scribe Yazarı"}</p>
                        <div className="lib-card-footer">
                          <span>{book.chaptersCount ?? book.chapter_count ?? 0} Bölüm</span>
                          <button
                            type="button"
                            className="lib-remove-btn"
                            disabled={!!removingIds[book.id]}
                            onClick={(e) => handleRemove(e, book.id)}
                          >
                            Çıkar
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <Footer />
    </>
  );
}
