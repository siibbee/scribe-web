import { useState, useEffect, useContext } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import {
  getBookById,
  getChaptersByBook,
  getStoryChapterLikes,
  getMySavedBooks,
  toggleSaveBook,
  getUserProfile,
  toggleFollowUser
} from "../services/bookService";
import { getCoverUrl } from "../utils/coverHelper";
import Footer from "../components/Footer";
import ShareCardModal from "../components/ShareCardModal";
import ChapterCountdownWidget from "../components/ChapterCountdownWidget";
import "./bookDetail.css";

export default function BookDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, requireAuth } = useContext(AuthContext);
  const currentUser = user?.user || user;

  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);

  const [isFollowingAuthor, setIsFollowingAuthor] = useState(false);
  const [authorFollowersCount, setAuthorFollowersCount] = useState(0);
  const [followLoading, setFollowLoading] = useState(false);

  const [lastReadForBook, setLastReadForBook] = useState(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const [chapterLikeCounts, setChapterLikeCounts] = useState({});
  const [likedChapterIds, setLikedChapterIds] = useState([]);
  const [totalChapterLikes, setTotalChapterLikes] = useState(0);

  const [isSavedBook, setIsSavedBook] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("@scribe_last_read");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (String(parsed.bookId) === String(id)) {
          setLastReadForBook(parsed);
        }
      }
    } catch {}
  }, [id]);

  useEffect(() => {
    setLoading(true);
    getBookById(id)
      .then(({ data }) => {
        setBook(data);
      })
      .catch(() => setError("Kitap bulunamadı."))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    setChaptersLoading(true);
    getChaptersByBook(id)
      .then(({ data }) => setChapters(data))
      .catch(() => {})
      .finally(() => setChaptersLoading(false));
  }, [id]);

  useEffect(() => {
    let active = true;
    getStoryChapterLikes(id)
      .then(({ data }) => {
        if (!active) return;
        setChapterLikeCounts(data?.counts && typeof data.counts === "object" ? data.counts : {});
        setLikedChapterIds(Array.isArray(data?.likedIds) ? data.likedIds.map(String) : []);
        setTotalChapterLikes(Number(data?.totalChapterLikes) || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) {
      setIsSavedBook(false);
      return;
    }
    let active = true;
    getMySavedBooks()
      .then(({ data }) => {
        if (!active) return;
        const found = Array.isArray(data) && data.some((s) => String(s.id) === String(id));
        setIsSavedBook(found);
      })
      .catch(() => {
        if (active) setIsSavedBook(false);
      });
    return () => {
      active = false;
    };
  }, [id, currentUser?.id]);

  const handleToggleSaveBook = () => {
    if (saveLoading) return;
    requireAuth({
      type: "read",
      title: "Kitabı Kaydetmek İçin Giriş Yapın",
      message: "Bu kitabı kaydedilenler listenize eklemek için lütfen giriş yapın veya ücretsiz üye olun.",
      targetPath: `/books/${id}`,
      onAuthorized: async () => {
        setSaveLoading(true);
        const prev = isSavedBook;
        setIsSavedBook(!prev);
        try {
          const { data } = await toggleSaveBook(id);
          setIsSavedBook(Boolean(data?.isSaved));
        } catch {
          setIsSavedBook(prev);
        } finally {
          setSaveLoading(false);
        }
      },
    });
  };

  useEffect(() => {
    if (!book?.author_id) return;
    getUserProfile(book.author_id)
      .then(({ data }) => {
        setIsFollowingAuthor(Boolean(data?.is_following));
        setAuthorFollowersCount(Number(data?.followers_count || 0));
      })
      .catch(() => {});
  }, [book?.author_id, currentUser?.id]);

  const isOwnBook = currentUser?.id && book?.author_id && String(currentUser.id) === String(book.author_id);

  const handleToggleFollowAuthor = (e) => {
    e.stopPropagation();
    if (!book?.author_id || followLoading || isOwnBook) return;
    requireAuth({
      type: "read",
      title: "Yazarı Takip Etmek İçin Giriş Yapın",
      message: `${book.author_username || "Bu yazarı"} takip edebilmek için lütfen giriş yapın veya ücretsiz üye olun.`,
      targetPath: `/books/${id}`,
      onAuthorized: async () => {
        setFollowLoading(true);
        const prev = isFollowingAuthor;
        const prevCount = authorFollowersCount;
        setIsFollowingAuthor(!prev);
        setAuthorFollowersCount(prev ? Math.max(0, prevCount - 1) : prevCount + 1);
        try {
          const { data } = await toggleFollowUser(book.author_id);
          setIsFollowingAuthor(Boolean(data.is_following));
          setAuthorFollowersCount(Number(data.followers_count || 0));
        } catch {
          setIsFollowingAuthor(prev);
          setAuthorFollowersCount(prevCount);
        } finally {
          setFollowLoading(false);
        }
      },
    });
  };

  const handleReadChapter = (chapter) => {
    const chapterId = typeof chapter === "object" ? chapter.id : chapter;
    const targetPath = `/books/${id}/read/${chapterId}`;
    requireAuth({
      type: "read",
      title: "Kitabı Okumak İçin Giriş Yapın",
      message: `"${book?.title || "Bu"}" kitabının bölümlerini okuyabilmek için lütfen giriş yapınız veya ücretsiz kayıt olunuz.`,
      targetPath,
      onAuthorized: () => navigate(targetPath),
    });
  };

  if (loading) return <div className="bd-loading"><div className="bd-spinner" /></div>;
  if (error)   return <div className="bd-loading"><p className="bd-error-text">{error}</p></div>;

  const authorInitial = (book.author_username || "S")[0].toUpperCase();
  const resumeChapter = lastReadForBook?.chapterId
    ? chapters.find((c) => String(c.id) === String(lastReadForBook.chapterId))
    : null;

  return (
    <>
      <div className="bd-page">
        <div className="bd-top-nav">
          <button type="button" className="bd-back-pill" onClick={() => navigate(-1)}>
            <span>Kütüphaneye Dön</span>
          </button>
        </div>

        <div className="bd-container">
          {/* Sol: 3B Kitap Kapağı Vitrini */}
          <div className="bd-cover-col">
            <div className="bd-cover-wrap">
              {getCoverUrl(book.cover_url) ? (
                <img src={getCoverUrl(book.cover_url)} alt={book.title} className="bd-cover-img" />
              ) : (
                <div className="bd-cover-placeholder">S.</div>
              )}
              <div className="bd-cover-spine" />
              <div className="bd-cover-page-edge" />
            </div>

            {/* Semantik İstatistik Kartı */}
            <div className="bd-stats-card">
              <div className="bd-stat-box">
                <span className="bd-stat-value">{chapters.length}</span>
                <span className="bd-stat-label">Bölüm</span>
              </div>
              <div className="bd-stat-divider" />
              <div className="bd-stat-box">
                <span className="bd-stat-value">{book.read_count || 0}</span>
                <span className="bd-stat-label">Okunma</span>
              </div>
              <div className="bd-stat-divider" />
              <div className="bd-stat-box">
                <span className="bd-stat-value">{totalChapterLikes}</span>
                <span className="bd-stat-label">Beğeni</span>
              </div>
            </div>

            <button
              type="button"
              className={`bd-save-book-btn ${isSavedBook ? "is-saved" : ""}`}
              onClick={handleToggleSaveBook}
              disabled={saveLoading}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill={isSavedBook ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
              <span>{isSavedBook ? "Kaydedilenlerde" : "Kaydedilenlere Ekle"}</span>
            </button>

            <button
              type="button"
              className="bd-share-card-btn"
              onClick={() => setShareModalOpen(true)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span>Paylaşım Kartı Oluştur</span>
            </button>
          </div>

          {/* Sağ: Kitap Detayları */}
          <div className="bd-info-col">
            <div className="bd-meta-badges">
              <span className="bd-eyebrow-pill">KİTAP</span>
              {book.category && <span className="bd-category">{book.category}</span>}
              {Number(book.read_count) > 0 && (
                <span className="bd-read-badge" title="Toplam Okunma Sayısı">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>{book.read_count} Okunma</span>
                </span>
              )}
              {totalChapterLikes > 0 && (
                <span className="bd-like-badge" title="Toplam Bölüm Beğenisi">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                  <span>{totalChapterLikes} Beğeni</span>
                </span>
              )}
            </div>

            <h1 className="bd-title">{book.title}</h1>

            {/* Yazar Profil Kartı + Takip Et */}
            {book.author_username && (
              <div className="bd-author-row">
                <div
                  className={`bd-author-chip ${book.author_id ? "clickable" : ""}`}
                  onClick={() => book.author_id && navigate(`/author/${book.author_id}`)}
                  title={book.author_id ? `${book.author_username} profilini gör` : undefined}
                >
                  <div className="bd-author-ring">
                    <div className="bd-author-avatar">{authorInitial}</div>
                  </div>
                  <div className="bd-author-text">
                    <span className="bd-author-label">
                      YAZAR{authorFollowersCount > 0 ? ` • ${authorFollowersCount} TAKİPÇİ` : ""}
                    </span>
                    <span className="bd-author-name">{book.author_username}</span>
                  </div>
                  {book.author_id && <span className="bd-author-arrow">Profili Gör</span>}
                </div>

                {book.author_id && !isOwnBook && (
                  <button
                    type="button"
                    className={`bd-follow-btn ${isFollowingAuthor ? "following" : ""}`}
                    onClick={handleToggleFollowAuthor}
                    disabled={followLoading}
                  >
                    {isFollowingAuthor ? "✓ Takip Ediliyor" : "+ Takip Et"}
                  </button>
                )}
              </div>
            )}

            {/* Hemen Oku / Kaldığın Yerden Devam Et CTA */}
            {chapters.length > 0 && (
              <div className="bd-cta-row">
                {resumeChapter ? (
                  <>
                    <button
                      className="bd-read-cta-btn"
                      onClick={() => handleReadChapter(resumeChapter)}
                    >
                      <span>Kaldığın Yerden Devam Et ({resumeChapter.title || `${resumeChapter.order_number}. Bölüm`})</span>
                    </button>
                    <button
                      className="bd-read-secondary-btn"
                      onClick={() => handleReadChapter(chapters[0])}
                    >
                      Baştan Oku (1. Bölüm)
                    </button>
                  </>
                ) : (
                  <button
                    className="bd-read-cta-btn"
                    onClick={() => handleReadChapter(chapters[0])}
                  >
                    <span>Hemen Okumaya Başla ({chapters[0].title || "1. Bölüm"})</span>
                  </button>
                )}
              </div>
            )}

            {/* Yeni Bölüm Geri Sayım Sayacı */}
            <ChapterCountdownWidget
              mode="book"
              storyId={book.id}
              storyTitle={book.title}
              authorId={book.author_id}
              isOwner={Boolean(isOwnBook)}
            />

            {/* Hikaye Özeti */}
            <div className="bd-section">
              <div className="bd-section-eyebrow">HİKAYE HAKKINDA</div>
              <h3 className="bd-section-title">Eser Özeti</h3>
              <p className="bd-description">{book.description || "Bu eser için henüz bir açıklama eklenmemiş."}</p>
            </div>

            {/* Bölümler Listesi */}
            <div className="bd-section">
              <div className="bd-section-header">
                <div>
                  <div className="bd-section-eyebrow">İÇİNDEKİLER</div>
                  <h3 className="bd-section-title">Yayınlanan Bölümler</h3>
                </div>
                <span className="bd-chapters-count-pill">{chapters.length} Bölüm</span>
              </div>

              {chaptersLoading ? (
                <div className="bd-chapters-empty"><div className="bd-spinner bd-spinner-sm" /></div>
              ) : chapters.length === 0 ? (
                <div className="bd-chapters-empty">
                  <p>Bu esere henüz bölüm eklenmedi veya bölümleri görmek için giriş yapmanız gerekiyor.</p>
                </div>
              ) : (
                <div className="bd-chapter-list">
                  {chapters.map((chapter) => {
                    const isLastRead = resumeChapter && String(resumeChapter.id) === String(chapter.id);
                    const chLikes = Number(chapterLikeCounts[String(chapter.id)] || 0);
                    const isChLiked = likedChapterIds.includes(String(chapter.id));
                    return (
                      <div
                        key={chapter.id}
                        className={`bd-chapter-item ${isLastRead ? "is-last-read" : ""}`}
                        onClick={() => handleReadChapter(chapter)}
                      >
                        <div className="bd-chapter-left">
                          <span className="bd-chapter-num">{chapter.order_number}</span>
                          <div className="bd-chapter-text-wrap">
                            <span className="bd-chapter-title">{chapter.title}</span>
                            {isLastRead && (
                              <span className="bd-last-read-tag">Son Okunan Bölüm</span>
                            )}
                          </div>
                        </div>
                        <div className="bd-chapter-right">
                          {chLikes > 0 && (
                            <span
                              className={`bd-chapter-like-pill ${isChLiked ? "is-liked" : ""}`}
                              title={`${chLikes} beğeni`}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill={isChLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                              </svg>
                              <span>{chLikes}</span>
                            </span>
                          )}
                          <span className="bd-chapter-read-action">
                            <span>Bölümü Oku</span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <ShareCardModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        initialMode="book"
        book={book}
        author={{ username: book.author_username, avatarUrl: null }}
      />
      <Footer />
    </>
  );
}
