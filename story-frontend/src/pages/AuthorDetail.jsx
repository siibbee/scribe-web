import { useEffect, useState, useContext } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { getMyBooks, getUserProfile, toggleFollowUser } from "../services/bookService";
import { getCoverUrl } from "../utils/coverHelper";
import AuthorBoard from "../components/AuthorBoard";
import ChapterCountdownWidget from "../components/ChapterCountdownWidget";
import Footer from "../components/Footer";
import "./authorDetail.css";

export default function AuthorDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, requireAuth } = useContext(AuthContext);
  const currentUser = user?.user || user;

  const [author, setAuthor] = useState(null);
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followLoading, setFollowLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("books");

  useEffect(() => {
    let active = true;

    const fetchData = async () => {
      setLoading(true);
      setError("");
      try {
        const [authorRes, booksRes] = await Promise.all([
          getUserProfile(id),
          getMyBooks(id),
        ]);
        if (!active) return;

        setAuthor(authorRes.data);
        setIsFollowing(Boolean(authorRes.data?.is_following));
        setFollowersCount(Number(authorRes.data?.followers_count || 0));
        setBooks(booksRes.data);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError("Veriler yüklenirken hata oluştu.");
        console.error(err);
        setLoading(false);
      }
    };

    fetchData();

    return () => {
      active = false;
    };
  }, [id, currentUser?.id]);

  const isOwnProfile = currentUser?.id && String(currentUser.id) === String(id);

  const handleToggleFollow = () => {
    if (followLoading || isOwnProfile) return;
    requireAuth({
      type: "read",
      title: "Yazarı Takip Etmek İçin Giriş Yapın",
      message: `${author?.username || "Bu yazarı"} takip edebilmek için lütfen giriş yapın veya ücretsiz üye olun.`,
      targetPath: `/author/${id}`,
      onAuthorized: async () => {
        setFollowLoading(true);
        const prevFollowing = isFollowing;
        const prevCount = followersCount;
        setIsFollowing(!prevFollowing);
        setFollowersCount(prevFollowing ? Math.max(0, prevCount - 1) : prevCount + 1);
        try {
          const { data } = await toggleFollowUser(id);
          setIsFollowing(Boolean(data.is_following));
          setFollowersCount(Number(data.followers_count || 0));
        } catch (err) {
          setIsFollowing(prevFollowing);
          setFollowersCount(prevCount);
          console.error("Takip hatası:", err);
        } finally {
          setFollowLoading(false);
        }
      },
    });
  };

  if (loading) {
    return (
      <div className="author-detail-page">
        <div className="author-detail-container">
          <div className="author-header-card">
            <div className="skeleton-text skeleton-title" />
            <div className="skeleton-text skeleton-subtitle" />
          </div>
          <div className="books-grid">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="book-card skeleton-card-book">
                <div className="book-cover skeleton-bg" />
                <div className="skeleton-text skeleton-book-title" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="author-detail-page">
        <div className="author-detail-container">
          <div className="author-error">{error}</div>
        </div>
      </div>
    );
  }

  const displayName = author?.username || "Scribe Yazarı";
  const initial = displayName.charAt(0).toUpperCase();
  const totalReads = books.reduce((sum, b) => sum + Number(b.read_count || 0), 0);

  return (
    <div className="author-detail-page">
      <div className="author-detail-container">
        <button className="author-back-btn" onClick={() => navigate("/authors")}>
          Yazarlar Loncasına Dön
        </button>

        {/* Yazar Profil Kartı */}
        <div className="author-header-card">
          <div className="author-detail-avatar-ring">
            <div className="author-detail-avatar-circle">
              <span>{initial}</span>
            </div>
          </div>
          <span className="author-detail-eyebrow">YAZAR</span>
          <h2>{displayName}</h2>
          {author?.bio && <p className="author-detail-bio">{author.bio}</p>}
          <div className="author-detail-stats">
            <span className="author-stat-chip">
              <strong>{books.length}</strong> Kitap
            </span>
            <span className="author-stat-chip">
              <strong>{followersCount}</strong> Takipçi
            </span>
            <span className="author-stat-chip">
              <strong>{totalReads}</strong> Okunma
            </span>
          </div>
          {!isOwnProfile && (
            <button
              type="button"
              className={`author-follow-btn ${isFollowing ? "following" : ""}`}
              onClick={handleToggleFollow}
              disabled={followLoading}
            >
              {isFollowing ? "✓ Takip Ediliyor" : "+ Takip Et"}
            </button>
          )}
        </div>

        {/* Aktif / Yeni Yayınlanan Bölüm Geri Sayımları */}
        <ChapterCountdownWidget
          mode="compact"
          authorId={author?.id || id}
          isOwner={Boolean(isOwnProfile)}
        />

        {/* Sekmeler: Kitaplar & Duyuru Panosu */}
        <div className="author-detail-tabs" role="tablist">
          <button
            type="button"
            className={`author-detail-tab ${activeTab === "books" ? "active" : ""}`}
            onClick={() => setActiveTab("books")}
          >
            Yayınlanan Kitaplar ({books.length})
          </button>
          <button
            type="button"
            className={`author-detail-tab ${activeTab === "board" ? "active" : ""}`}
            onClick={() => setActiveTab("board")}
          >
            Duyurular &amp; Sohbet
          </button>
        </div>

        {activeTab === "books" ? (
          books.length > 0 ? (
            <div className="books-grid">
              {books.map((book) => (
                <div
                  key={book.id}
                  className="book-card"
                  onClick={() => navigate(`/books/${book.id}`)}
                >
                  <div className="book-cover">
                    {getCoverUrl(book.cover_url) ? (
                      <img src={getCoverUrl(book.cover_url)} alt={book.title} />
                    ) : (
                      <div className="no-cover">S.</div>
                    )}
                    <div className="book-cover-spine" />
                    <div className="book-cover-page-edge" />
                    {book.category && (
                      <span className="author-book-cat">{book.category}</span>
                    )}
                  </div>
                  <div className="author-book-meta">
                    <h3>{book.title}</h3>
                    <span className="author-book-sub">
                      {book.chapter_count || 0} Bölüm • {book.read_count || 0} Okunma
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="author-empty">Bu yazarın henüz yayınlanmış bir kitabı yok.</div>
          )
        ) : (
          <div className="author-board-tab-wrap">
            <AuthorBoard
              ownerId={author?.id || id}
              ownerName={displayName}
              isOwner={Boolean(isOwnProfile)}
            />
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}
