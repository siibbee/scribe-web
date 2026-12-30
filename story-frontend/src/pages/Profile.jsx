import { useState, useEffect, useContext, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import {
  getMyBooks,
  updateBook,
  deleteBook,
  uploadCover,
  getChaptersByBook,
  deleteChapter,
  getUserProfile,
  getUserFollowers,
  getUserFollowing,
  toggleFollowUser,
  getAuthorAnalytics,
  getMySavedBooks,
  getMyComments,
  updateMyProfile,
  toggleBookPublish,
  changeMyEmail,
  changeMyPassword,
} from "../services/bookService";
import { getBlockedUsers, unblockUser } from "../utils/moderation";
import { getCoverUrl, formatUploadError } from "../utils/coverHelper";
import AuthorAnalyticsWeb from "../components/AuthorAnalyticsWeb";
import AuthorBoard from "../components/AuthorBoard";
import ShareCardModal from "../components/ShareCardModal";
import Footer from "../components/Footer";
import "./profile.css";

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

export default function Profile() {
  const { user, updateUser } = useContext(AuthContext);
  const currentUser = user?.user || user;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const VALID_TABS = [
    "kitaplik",
    "pano",
    "kaydedilenler",
    "istatistikler",
    "yorumlarim",
    "takipciler",
    "takip",
    "engellenenler",
  ];
  const initialTabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState(
    VALID_TABS.includes(initialTabParam) ? initialTabParam : "kitaplik"
  );

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [bookFilter, setBookFilter] = useState("all");
  const [publishBusyIds, setPublishBusyIds] = useState({});
  const [moreTabOpen, setMoreTabOpen] = useState(false);
  const [openBookMenuId, setOpenBookMenuId] = useState(null);
  const moreTabRef = useRef(null);

  // Profil üst bilgileri & senkronize veriler
  const [profileInfo, setProfileInfo] = useState({
    username: currentUser?.username || currentUser?.name || "Kullanıcı",
    email: currentUser?.email || "",
    avatarUrl: currentUser?.avatar || currentUser?.avatar_url || "",
    bio: currentUser?.bio || "",
  });
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef(null);

  // Profili Düzenle modalı
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ username: "", bio: "" });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");

  // Hesap Güvenliği (E-posta & Şifre Değiştirme) modalı
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [securityTab, setSecurityTab] = useState("email");
  const [emailForm, setEmailForm] = useState({ newEmail: "", currentPassword: "" });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [securitySaving, setSecuritySaving] = useState(false);
  const [securityError, setSecurityError] = useState("");

  // Analitik, Kaydedilenler ve Yorumlarım
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [savedBooks, setSavedBooks] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [myComments, setMyComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);

  // Engellenen kullanıcılar
  const [blockedList, setBlockedList] = useState([]);

  // Takipçiler ve Takip Edilenler (Web + Mobil ortak)
  const [followingList, setFollowingList] = useState([]);
  const [followersList, setFollowersList] = useState([]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followBusyIds, setFollowBusyIds] = useState({});

  // Kitap düzenleme durumu
  const [editModalBook, setEditModalBook] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", description: "", category: "", cover_url: "" });
  const [editCoverFile, setEditCoverFile] = useState(null);
  const [editCoverPreview, setEditCoverPreview] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const editFileInputRef = useRef(null);

  // Kitap silme durumu
  const [deleteModalBook, setDeleteModalBook] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Bölüm yönetimi modalı durumu
  const [chaptersModalBook, setChaptersModalBook] = useState(null);
  const [chaptersList, setChaptersList] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [confirmChapterDelete, setConfirmChapterDelete] = useState(null);
  const [deletingChapter, setDeletingChapter] = useState(false);

  // Toast bildirimi
  const [toast, setToast] = useState({ show: false, type: "", msg: "" });
  const [shareCardOpen, setShareCardOpen] = useState(false);

  const showToast = (type, msg) => {
    setToast({ show: true, type, msg });
    setTimeout(() => setToast((t) => ({ ...t, show: false })), 3500);
  };

  useEffect(() => {
    if (!currentUser?.id) return;
    setLoading(true);
    setError(null);
    getMyBooks(currentUser.id)
      .then(({ data }) => setBooks(Array.isArray(data) ? data : []))
      .catch(() => setError("Kitaplar yüklenemedi."))
      .finally(() => setLoading(false));
  }, [currentUser?.id]);

  // Güncel profil detaylarını, analitik, kaydedilenler ve yorumları paralel çek
  useEffect(() => {
    if (!currentUser?.id) return;

    getUserProfile(currentUser.id)
      .then(({ data }) => {
        if (!data) return;
        setProfileInfo((prev) => ({
          username: data.username || prev.username,
          email: currentUser.email || prev.email,
          avatarUrl: data.avatar_url || prev.avatarUrl,
          bio: typeof data.bio === "string" ? data.bio : prev.bio,
        }));
      })
      .catch(() => {});

    setAnalyticsLoading(true);
    getAuthorAnalytics()
      .then(({ data }) => setAnalytics(data || null))
      .catch(() => setAnalytics(null))
      .finally(() => setAnalyticsLoading(false));

    setSavedLoading(true);
    getMySavedBooks()
      .then(({ data }) => setSavedBooks(Array.isArray(data) ? data : []))
      .catch(() => setSavedBooks([]))
      .finally(() => setSavedLoading(false));

    setCommentsLoading(true);
    getMyComments()
      .then(({ data }) => setMyComments(Array.isArray(data) ? data : []))
      .catch(() => setMyComments([]))
      .finally(() => setCommentsLoading(false));
  }, [currentUser?.id]);

  const loadFollowLists = () => {
    if (!currentUser?.id) return;
    setFollowLoading(true);
    Promise.all([
      getUserFollowing(currentUser.id).catch(() => ({ data: [] })),
      getUserFollowers(currentUser.id).catch(() => ({ data: [] })),
    ])
      .then(([followingRes, followersRes]) => {
        setFollowingList(Array.isArray(followingRes.data) ? followingRes.data : []);
        setFollowersList(Array.isArray(followersRes.data) ? followersRes.data : []);
      })
      .finally(() => setFollowLoading(false));
  };

  useEffect(() => {
    loadFollowLists();
  }, [currentUser?.id]);

  useEffect(() => {
    setBlockedList(getBlockedUsers());
  }, [activeTab]);

  useEffect(() => {
    if (!moreTabOpen && !openBookMenuId) return;
    const handleOutsideClick = (e) => {
      if (moreTabOpen && moreTabRef.current && !moreTabRef.current.contains(e.target)) {
        setMoreTabOpen(false);
      }
      if (openBookMenuId && !e.target.closest(".profile-card-menu-wrap")) {
        setOpenBookMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [moreTabOpen, openBookMenuId]);

  // Toplam istatistikler
  const totalReads = Math.max(
    books.reduce((sum, b) => sum + (Number(b.read_count) || 0), 0),
    Number(analytics?.summary?.totalReaders) || 0
  );
  const publishedCount = books.filter(isBookPublished).length;
  const draftCount = books.length - publishedCount;

  const filteredBooks = books.filter((b) => {
    if (bookFilter === "published") return isBookPublished(b);
    if (bookFilter === "draft") return !isBookPublished(b);
    return true;
  });

  // Profil Fotoğrafı Yükleme
  const handleAvatarFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      const { data: uploadRes } = await uploadCover(file);
      const nextUrl = uploadRes?.url;
      if (!nextUrl) throw new Error("Fotoğraf yüklenemedi.");
      await updateMyProfile({ avatarUrl: nextUrl });
      setProfileInfo((prev) => ({ ...prev, avatarUrl: nextUrl }));
      updateUser?.({ avatar: nextUrl, avatar_url: nextUrl });
      showToast("success", "Profil fotoğrafınız güncellendi.");
    } catch (err) {
      showToast("error", formatUploadError(err, "Profil fotoğrafı güncellenemedi."));
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  // Profil Düzenleme Modalı
  const handleOpenEditProfile = () => {
    setProfileForm({
      username: profileInfo.username || "",
      bio: profileInfo.bio || "",
    });
    setProfileError("");
    setEditProfileOpen(true);
  };

  // Hesap Güvenliği Modalı (E-posta & Şifre)
  const handleOpenSecurityModal = (tab = "email") => {
    setSecurityTab(tab);
    setEmailForm({ newEmail: "", currentPassword: "" });
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setSecurityError("");
    setSecurityModalOpen(true);
  };

  const handleCloseSecurityModal = () => {
    if (securitySaving) return;
    setSecurityModalOpen(false);
    setSecurityError("");
  };

  const handleSaveEmail = async (e) => {
    e.preventDefault();
    const cleanEmail = emailForm.newEmail.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setSecurityError("Lütfen geçerli bir e-posta adresi giriniz.");
      return;
    }
    if (!emailForm.currentPassword) {
      setSecurityError("Güvenlik için lütfen mevcut şifrenizi giriniz.");
      return;
    }

    setSecuritySaving(true);
    setSecurityError("");
    try {
      const { data } = await changeMyEmail({
        newEmail: cleanEmail,
        currentPassword: emailForm.currentPassword,
      });
      const updatedEmail = data?.user?.email || cleanEmail;
      setProfileInfo((prev) => ({ ...prev, email: updatedEmail }));
      updateUser?.({
        email: updatedEmail,
        ...(data?.token ? { token: data.token } : {}),
      });
      showToast("success", "E-posta adresiniz başarıyla güncellendi!");
      setSecurityModalOpen(false);
      setEmailForm({ newEmail: "", currentPassword: "" });
    } catch (err) {
      setSecurityError(
        err.response?.data?.error || "E-posta adresi güncellenemedi."
      );
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (!passwordForm.currentPassword) {
      setSecurityError("Lütfen mevcut şifrenizi giriniz.");
      return;
    }
    if (!passwordForm.newPassword || passwordForm.newPassword.length < 6) {
      setSecurityError("Yeni şifreniz en az 6 karakter olmalıdır.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setSecurityError("Yeni şifreler birbiriyle eşleşmiyor.");
      return;
    }

    setSecuritySaving(true);
    setSecurityError("");
    try {
      await changeMyPassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      showToast("success", "Şifreniz başarıyla güncellendi!");
      setSecurityModalOpen(false);
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setSecurityError(
        err.response?.data?.error || "Şifre güncellenemedi."
      );
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = profileForm.username.trim();
    if (!cleanName || cleanName.length < 2) {
      setProfileError("Yazar adı en az 2 karakter olmalıdır.");
      return;
    }

    setProfileSaving(true);
    setProfileError("");
    try {
      await updateMyProfile({
        authorName: cleanName,
        name: cleanName,
        bio: profileForm.bio.trim(),
      });
      setProfileInfo((prev) => ({
        ...prev,
        username: cleanName,
        bio: profileForm.bio.trim(),
      }));
      updateUser?.({
        username: cleanName,
        name: cleanName,
        authorName: cleanName,
        bio: profileForm.bio.trim(),
      });
      showToast("success", "Profil bilgileriniz güncellendi.");
      setEditProfileOpen(false);
    } catch (err) {
      setProfileError(err.response?.data?.error || "Profil güncellenemedi.");
    } finally {
      setProfileSaving(false);
    }
  };

  // Yayınla / Taslağa Al
  const handleTogglePublish = async (e, book) => {
    e.stopPropagation();
    if (publishBusyIds[book.id]) return;
    const nextPublished = !isBookPublished(book);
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
        nextPublished ? "Kitabınız yayınlandı." : "Kitabınız taslaklara alındı."
      );
    } catch {
      showToast("error", "Yayın durumu güncellenemedi.");
    } finally {
      setPublishBusyIds((prev) => ({ ...prev, [book.id]: false }));
    }
  };

  const handleToggleFollowInProfile = async (targetUser) => {
    if (!targetUser?.id || followBusyIds[targetUser.id]) return;
    setFollowBusyIds((prev) => ({ ...prev, [targetUser.id]: true }));
    try {
      const { data } = await toggleFollowUser(targetUser.id);
      const nowFollowing = Boolean(data?.is_following);
      if (nowFollowing) {
        setFollowingList((prev) =>
          prev.some((u) => String(u.id) === String(targetUser.id))
            ? prev
            : [{ ...targetUser, is_following: true }, ...prev]
        );
        setFollowersList((prev) =>
          prev.map((u) => (String(u.id) === String(targetUser.id) ? { ...u, is_following: true } : u))
        );
        showToast("success", `${targetUser.username} takip ediliyor.`);
      } else {
        setFollowingList((prev) => prev.filter((u) => String(u.id) !== String(targetUser.id)));
        setFollowersList((prev) =>
          prev.map((u) => (String(u.id) === String(targetUser.id) ? { ...u, is_following: false } : u))
        );
        showToast("success", `${targetUser.username} takipten çıkarıldı.`);
      }
    } catch {
      showToast("error", "Takip işlemi gerçekleştirilemedi.");
    } finally {
      setFollowBusyIds((prev) => ({ ...prev, [targetUser.id]: false }));
    }
  };

  const handleUnblock = (identifier) => {
    unblockUser(identifier);
    setBlockedList(getBlockedUsers());
    showToast("success", "Kullanıcının engeli kaldırıldı.");
  };

  // Kitap düzenleme modalını aç
  const handleOpenEdit = (e, book) => {
    e.stopPropagation();
    setEditModalBook(book);
    setEditForm({
      title: book.title || "",
      description: book.description || "",
      category: book.category || CATEGORIES[0],
      cover_url: book.cover_url || "",
    });
    setEditCoverFile(null);
    setEditCoverPreview(getCoverUrl(book.cover_url) || null);
    setEditError("");
  };

  const handleCloseEdit = () => {
    if (editSaving) return;
    setEditModalBook(null);
    setEditCoverFile(null);
    setEditCoverPreview(null);
    setEditError("");
  };

  const handleCoverChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setEditCoverFile(file);
    setEditCoverPreview(URL.createObjectURL(file));
  };

  const handleRemoveCover = () => {
    setEditCoverFile(null);
    setEditCoverPreview(null);
    setEditForm((prev) => ({ ...prev, cover_url: "" }));
    if (editFileInputRef.current) {
      editFileInputRef.current.value = "";
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm.title.trim()) {
      setEditError("Kitap başlığı boş bırakılamaz.");
      return;
    }

    setEditSaving(true);
    setEditError("");

    try {
      let finalCoverUrl = editForm.cover_url;
      if (editCoverFile) {
        const { data } = await uploadCover(editCoverFile);
        finalCoverUrl = data.url;
      }

      const updatePayload = {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        category: editForm.category,
        cover_url: finalCoverUrl,
      };

      const { data: updatedBook } = await updateBook(editModalBook.id, updatePayload);

      setBooks((prev) =>
        prev.map((b) => (b.id === editModalBook.id ? { ...b, ...updatedBook } : b))
      );

      try {
        const cached = localStorage.getItem("cached_books");
        if (cached) {
          const parsed = JSON.parse(cached);
          const newCached = parsed.map((b) => (b.id === editModalBook.id ? { ...b, ...updatedBook } : b));
          localStorage.setItem("cached_books", JSON.stringify(newCached));
        }
      } catch (cacheErr) {
        console.error("Cache update error:", cacheErr);
      }

      showToast("success", "Kitap başarıyla güncellendi");
      handleCloseEdit();
    } catch (err) {
      console.error("Kitap güncellenirken hata oluştu:", err);
      const errMsg = formatUploadError(err, "Kitap güncellenirken bir hata oluştu.");
      setEditError(errMsg);
      showToast("error", errMsg);
    } finally {
      setEditSaving(false);
    }
  };

  // Kitap silme modalını aç
  const handleOpenDelete = (e, book) => {
    e.stopPropagation();
    setDeleteModalBook(book);
  };

  const handleCloseDelete = () => {
    if (deleting) return;
    setDeleteModalBook(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalBook) return;
    setDeleting(true);

    try {
      await deleteBook(deleteModalBook.id);
      setBooks((prev) => prev.filter((b) => b.id !== deleteModalBook.id));

      try {
        const cached = localStorage.getItem("cached_books");
        if (cached) {
          const parsed = JSON.parse(cached);
          const newCached = parsed.filter((b) => b.id !== deleteModalBook.id);
          localStorage.setItem("cached_books", JSON.stringify(newCached));
        }
      } catch (cacheErr) {
        console.error("Cache remove error:", cacheErr);
      }

      showToast("success", "Kitap başarıyla silindi");
      setDeleteModalBook(null);
    } catch (err) {
      console.error("Kitap silinirken hata oluştu:", err);
      showToast("error", "Kitap silinemedi");
    } finally {
      setDeleting(false);
    }
  };

  // Bölüm Yönetimi Fonksiyonları
  const handleOpenChapters = async (e, book) => {
    e.stopPropagation();
    setChaptersModalBook(book);
    setChaptersLoading(true);
    try {
      const { data } = await getChaptersByBook(book.id);
      setChaptersList(data);
    } catch (err) {
      console.error("Bölümler yüklenemedi:", err);
      showToast("error", "Bölümler yüklenemedi");
    } finally {
      setChaptersLoading(false);
    }
  };

  const handleCloseChapters = () => {
    setChaptersModalBook(null);
    setChaptersList([]);
  };

  const handleAddChapter = (bookId) => {
    navigate(`/books/${bookId}/add-chapter`);
  };

  const handleEditChapter = (bookId, chapterId) => {
    navigate(`/books/${bookId}/edit-chapter/${chapterId}`);
  };

  const handleDeleteChapter = async () => {
    if (!confirmChapterDelete) return;
    setDeletingChapter(true);
    try {
      await deleteChapter(confirmChapterDelete.id);
      setChaptersList((prev) => prev.filter((c) => c.id !== confirmChapterDelete.id));
      showToast("success", "Bölüm silindi");
      setConfirmChapterDelete(null);
    } catch (err) {
      console.error("Bölüm silinemedi:", err);
      showToast("error", "Bölüm silinemedi");
    } finally {
      setDeletingChapter(false);
    }
  };

  const scrollToAnalytics = () => {
    setActiveTab("istatistikler");
    setMoreTabOpen(false);
    setTimeout(() => {
      const el = document.getElementById("profile-content-anchor");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const MORE_TABS = [
    { id: "yorumlarim", label: `Yorumlarım (${myComments.length})` },
    { id: "takipciler", label: `Takipçiler (${followersList.length})` },
    { id: "takip", label: `Takip Edilenler (${followingList.length})` },
    { id: "engellenenler", label: `Engellenenler (${blockedList.length})` },
  ];
  const activeMoreTab = MORE_TABS.find((t) => t.id === activeTab);

  const displayInitial = (profileInfo.username || "S").charAt(0).toUpperCase();

  return (
    <>
      <div className="profile-page">
        {/* Mobil Uygulama Tarzı Editöryal Profil Üst Kartı */}
        <section className="profile-hero-wrap">
          <div className="profile-hero-card">
            <div className="profile-hero-banner">
              <div className="profile-banner-glow" />
            </div>

            <div className="profile-hero-body">
              <div className="profile-avatar-stage">
                <div className="profile-avatar-ring">
                  <div className="profile-avatar">
                    {profileInfo.avatarUrl ? (
                      <img src={profileInfo.avatarUrl} alt={profileInfo.username} />
                    ) : (
                      <span className="profile-avatar-icon">{displayInitial}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="profile-avatar-camera-btn"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarUploading}
                  title="Profil Fotoğrafını Değiştir"
                  aria-label="Profil Fotoğrafını Değiştir"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={handleAvatarFileChange}
                />
              </div>

              <span className="profile-verified-badge">
                <span className="profile-verified-dot">S.</span>
                <span>{books.length > 0 ? "DOĞRULANMIŞ YAZAR" : "SCRIBE OKURU & YAZARI"}</span>
              </span>

              <h1 className="profile-hero-name">{profileInfo.username}</h1>

              {profileInfo.email && (
                <p className="profile-hero-email">{profileInfo.email}</p>
              )}

              {profileInfo.bio ? (
                <p className="profile-bio-text">{profileInfo.bio}</p>
              ) : (
                <p className="profile-bio-text is-empty">
                  Kendini ve yazdığın türleri kısaca tanıtmak için &ldquo;Profili Düzenle&rdquo; butonunu kullanabilirsin.
                </p>
              )}

              <div className="profile-hero-actions">
                <button
                  type="button"
                  className="profile-new-book-btn"
                  onClick={() => navigate("/studio")}
                >
                  Yazar Stüdyosu
                </button>
                <button
                  type="button"
                  className="profile-secondary-btn"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarUploading}
                >
                  {avatarUploading ? "Yükleniyor..." : "Fotoğrafı Değiştir"}
                </button>
                <button
                  type="button"
                  className="profile-secondary-btn"
                  onClick={handleOpenEditProfile}
                >
                  Profili Düzenle
                </button>
                <button
                  type="button"
                  className="profile-secondary-btn"
                  onClick={() => handleOpenSecurityModal("email")}
                >
                  E-posta &amp; Şifre
                </button>
                <button
                  type="button"
                  className="profile-secondary-btn"
                  onClick={() => setShareCardOpen(true)}
                >
                  Paylaşım Kartı
                </button>
                {((user?.user?.role || user?.role) === "admin" ||
                  (user?.user?.email || user?.email || profileInfo.email || "")
                    .toLowerCase()
                    .trim() === "sibelcetin0033@gmail.com") && (
                  <button
                    type="button"
                    className="profile-secondary-btn profile-admin-btn"
                    onClick={() => navigate("/admin")}
                  >
                    Yönetici Paneli
                  </button>
                )}
                <button
                  type="button"
                  className="profile-new-book-btn"
                  onClick={() => navigate("/add-book")}
                >
                  + Yeni Kitap Yaz
                </button>
              </div>

              {/* İmza 4'lü Kiremit-Espresso İstatistik Şeridi */}
              <div className="profile-espresso-stats">
                <button
                  type="button"
                  className="profile-espresso-item"
                  onClick={() => setActiveTab("kitaplik")}
                >
                  <span className="profile-espresso-val">{books.length}</span>
                  <span className="profile-espresso-lbl">Kitap</span>
                </button>
                <span className="profile-espresso-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="profile-espresso-item"
                  onClick={() => setActiveTab("takipciler")}
                >
                  <span className="profile-espresso-val">{followersList.length}</span>
                  <span className="profile-espresso-lbl">Takipçi</span>
                </button>
                <span className="profile-espresso-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="profile-espresso-item"
                  onClick={() => setActiveTab("takip")}
                >
                  <span className="profile-espresso-val">{followingList.length}</span>
                  <span className="profile-espresso-lbl">Takip</span>
                </button>
                <span className="profile-espresso-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="profile-espresso-item"
                  onClick={scrollToAnalytics}
                >
                  <span className="profile-espresso-val">{totalReads}</span>
                  <span className="profile-espresso-lbl">Okunma</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Sekmeler (4 Ana Sekme + Diğer Açılır Menüsü) */}
        <div className="profile-tabs-wrap">
          <div className="profile-tabs-inner">
            <div className="profile-tabs">
              <button
                className={`profile-tab ${activeTab === "kitaplik" ? "active" : ""}`}
                onClick={() => { setActiveTab("kitaplik"); setMoreTabOpen(false); }}
              >
                Eserlerim ({books.length})
              </button>
              <button
                className={`profile-tab ${activeTab === "pano" ? "active" : ""}`}
                onClick={() => { setActiveTab("pano"); setMoreTabOpen(false); }}
              >
                Duyuru Panom
              </button>
              <button
                className={`profile-tab ${activeTab === "kaydedilenler" ? "active" : ""}`}
                onClick={() => { setActiveTab("kaydedilenler"); setMoreTabOpen(false); }}
              >
                Kaydedilenler ({savedBooks.length})
              </button>
              <button
                className={`profile-tab ${activeTab === "istatistikler" ? "active" : ""}`}
                onClick={() => { setActiveTab("istatistikler"); setMoreTabOpen(false); }}
              >
                İstatistikler
              </button>
            </div>

            <div className="profile-more-tab-wrap" ref={moreTabRef}>
              <button
                type="button"
                className={`profile-tab profile-more-tab-btn ${activeMoreTab ? "active" : ""}`}
                onClick={() => setMoreTabOpen((prev) => !prev)}
                aria-expanded={moreTabOpen}
                aria-haspopup="menu"
              >
                <span>{activeMoreTab ? activeMoreTab.label : "Diğer"}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {moreTabOpen && (
                <div className="profile-more-menu" role="menu">
                  {MORE_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="menuitem"
                      className={`profile-more-menu-item ${activeTab === tab.id ? "active" : ""}`}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setMoreTabOpen(false);
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* İçerik */}
        <div className="profile-content" id="profile-content-anchor">
          {activeTab === "kitaplik" && (
            <>
              {books.length > 0 && (
                <div className="profile-filter-pills" role="tablist" aria-label="Kitap durum filtresi">
                  <button
                    type="button"
                    className={`profile-filter-pill ${bookFilter === "all" ? "active" : ""}`}
                    onClick={() => setBookFilter("all")}
                  >
                    Tümü ({books.length})
                  </button>
                  <button
                    type="button"
                    className={`profile-filter-pill ${bookFilter === "published" ? "active" : ""}`}
                    onClick={() => setBookFilter("published")}
                  >
                    <span className="status-dot published" aria-hidden="true" />
                    Yayında ({publishedCount})
                  </button>
                  <button
                    type="button"
                    className={`profile-filter-pill ${bookFilter === "draft" ? "active" : ""}`}
                    onClick={() => setBookFilter("draft")}
                  >
                    <span className="status-dot draft" aria-hidden="true" />
                    Taslaklar ({draftCount})
                  </button>
                </div>
              )}

              {loading && (
                <div className="profile-empty"><div className="profile-spinner" /></div>
              )}
              {error && !loading && (
                <div className="profile-empty profile-error"><p>{error}</p></div>
              )}
              {!loading && !error && books.length === 0 && (
                <div className="profile-empty">
                  <p style={{ marginBottom: "14px" }}>Henüz kitap eklenmedi.</p>
                  <button
                    type="button"
                    className="profile-new-book-btn"
                    onClick={() => navigate("/add-book")}
                  >
                    + İlk Kitabını Yaz
                  </button>
                </div>
              )}
              {!loading && !error && books.length > 0 && filteredBooks.length === 0 && (
                <div className="profile-empty">
                  <p>Bu filtrede henüz kitap bulunmuyor.</p>
                </div>
              )}
              {!loading && !error && filteredBooks.length > 0 && (
                <div className="profile-book-grid">
                  {filteredBooks.map((book) => {
                    const published = isBookPublished(book);
                    return (
                      <div
                        key={book.id}
                        className="profile-book-card"
                        onClick={() => navigate(`/books/${book.id}`)}
                      >
                        <div className="profile-book-cover">
                          <span
                            className={`profile-book-status-badge ${published ? "published" : "draft"}`}
                          >
                            {published ? "Yayında" : "Taslak"}
                          </span>
                          {getCoverUrl(book.cover_url) ? (
                            <img src={getCoverUrl(book.cover_url)} alt={book.title} />
                          ) : (
                            <span className="profile-book-emoji">S.</span>
                          )}
                        </div>
                        <div className="profile-book-info">
                          <h4>{book.title}</h4>
                          <span>{book.category}</span>
                          <div className="profile-book-metrics">
                            <span>{book.chapter_count || 0} Bölüm</span>
                            <span>•</span>
                            <span>{book.read_count || 0} Okunma</span>
                          </div>
                        </div>

                        {/* Kitap ve Bölüm Aksiyonları (Sadeleştirilmiş) */}
                        <div className="profile-book-card-actions">
                          <button
                            type="button"
                            className="profile-card-btn profile-card-btn-add-chapter"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/books/${book.id}/add-chapter`);
                            }}
                            title="Bu kitaba yeni bölüm ekle"
                          >
                            + Bölüm Ekle
                          </button>
                          <div className="profile-card-secondary-row">
                            <button
                              type="button"
                              className="profile-card-btn profile-card-btn-chapters"
                              onClick={(e) => handleOpenChapters(e, book)}
                              title="Bölümleri Yönet"
                            >
                              Bölümleri Yönet
                            </button>
                            <div className="profile-card-menu-wrap">
                              <button
                                type="button"
                                className="profile-card-menu-btn"
                                aria-label="Diğer işlemler"
                                aria-expanded={openBookMenuId === book.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenBookMenuId((prev) => (prev === book.id ? null : book.id));
                                }}
                              >
                                ⋯
                              </button>
                              {openBookMenuId === book.id && (
                                <div
                                  className="profile-card-dropdown"
                                  role="menu"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="profile-card-dropdown-item"
                                    disabled={!!publishBusyIds[book.id]}
                                    onClick={(e) => {
                                      setOpenBookMenuId(null);
                                      handleTogglePublish(e, book);
                                    }}
                                  >
                                    {published ? "Taslağa Al" : "Yayına Al"}
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="profile-card-dropdown-item"
                                    onClick={(e) => {
                                      setOpenBookMenuId(null);
                                      handleOpenEdit(e, book);
                                    }}
                                  >
                                    Kitabı Düzenle
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="profile-card-dropdown-item danger"
                                    onClick={(e) => {
                                      setOpenBookMenuId(null);
                                      handleOpenDelete(e, book);
                                    }}
                                  >
                                    Kitabı Sil
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === "pano" && (
            <AuthorBoard
              ownerId={currentUser?.id}
              ownerName={profileInfo.username}
              isOwner={true}
              onNotify={showToast}
            />
          )}

          {activeTab === "istatistikler" && (
            books.length > 0 || analyticsLoading ? (
              <AuthorAnalyticsWeb
                analytics={analytics}
                loading={analyticsLoading}
                totalReads={totalReads}
                publishedCount={publishedCount}
                draftCount={draftCount}
              />
            ) : (
              <div className="profile-analytics-empty">
                <div>
                  <h3>Okur grafiklerin burada görünecek</h3>
                  <p>İlk kitabını yayınladığında haftalık okunma sayıları, tamamlanma oranı ve beğeni etkileşimlerin otomatik olarak takip edilir.</p>
                </div>
                <button
                  type="button"
                  className="profile-new-book-btn"
                  onClick={() => navigate("/add-book")}
                >
                  İlk Kitabını Oluştur
                </button>
              </div>
            )
          )}

          {activeTab === "kaydedilenler" && (
            <>
              {savedLoading ? (
                <div className="profile-empty"><div className="profile-spinner" /></div>
              ) : savedBooks.length === 0 ? (
                <div className="profile-empty">
                  <div style={{ fontSize: "28px", fontWeight: "700", color: "#9E3E28", marginBottom: "10px" }}>S.</div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "6px" }}>
                    Kaydedilen Kitabınız Yok
                  </h3>
                  <p style={{ color: "var(--text-secondary)", fontSize: "13.5px", maxWidth: "420px", margin: "0 auto 16px" }}>
                    Beğendiğiniz kitapları mobil uygulamadan veya webden kaydettiğinizde burada ortak olarak listelenir.
                  </p>
                  <button
                    type="button"
                    className="profile-new-book-btn"
                    onClick={() => navigate("/")}
                  >
                    Kütüphaneyi Keşfet
                  </button>
                </div>
              ) : (
                <div className="profile-saved-grid">
                  {savedBooks.map((book) => (
                    <div
                      key={book.id}
                      className="profile-book-card"
                      onClick={() => navigate(`/books/${book.id}`)}
                    >
                      <div className="profile-book-cover">
                        {getCoverUrl(book.coverImage || book.cover_url) ? (
                          <img src={getCoverUrl(book.coverImage || book.cover_url)} alt={book.title} />
                        ) : (
                          <span className="profile-book-emoji">S.</span>
                        )}
                      </div>
                      <div className="profile-book-info">
                        <h4>{book.title}</h4>
                        <span>{book.author || "Scribe Yazarı"}</span>
                        <div className="profile-book-metrics">
                          <span>{book.genre || "Kurgu"}</span>
                          <span>•</span>
                          <span>{book.chaptersCount || 0} Bölüm</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === "yorumlarim" && (
            <>
              {commentsLoading ? (
                <div className="profile-empty"><div className="profile-spinner" /></div>
              ) : myComments.length === 0 ? (
                <div className="profile-empty">
                  <div style={{ fontSize: "28px", fontWeight: "700", color: "#9E3E28", marginBottom: "10px" }}>S.</div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "6px" }}>
                    Henüz Yorum Yapmadınız
                  </h3>
                  <p style={{ color: "var(--text-secondary)", fontSize: "13.5px", maxWidth: "420px", margin: "0 auto" }}>
                    Okuduğunuz bölümlere bıraktığınız tüm satır arası ve bölüm yorumları burada listelenir.
                  </p>
                </div>
              ) : (
                <div className="profile-comments-list">
                  {myComments.map((cmt) => (
                    <div
                      key={cmt.id}
                      className="profile-comment-card"
                      onClick={() => navigate(`/books/${cmt.storyId}`)}
                    >
                      <div className="profile-comment-top">
                        <div>
                          <h4>{cmt.storyTitle}</h4>
                          <span className="profile-comment-meta">Bölüm {cmt.chapterNumber}</span>
                        </div>
                        <span className="profile-comment-date">{cmt.createdAt}</span>
                      </div>
                      <p className="profile-comment-text">&ldquo;{cmt.text}&rdquo;</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === "takip" && (
            <div className="follow-users-section">
              {followLoading ? (
                <div className="profile-empty"><div className="profile-spinner" /></div>
              ) : followingList.length === 0 ? (
                <div className="profile-empty">
                  <div style={{ fontSize: "28px", fontWeight: "700", color: "#9E3E28", marginBottom: "10px" }}>S.</div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "6px" }}>
                    Henüz Takip Ettiğiniz Kimse Yok
                  </h3>
                  <p style={{ color: "var(--text-secondary)", fontSize: "13.5px", maxWidth: "420px", margin: "0 auto 16px" }}>
                    Sevdiğiniz yazarları takip ettiğinizde burada listelenir ve yeni eserlerine hızlıca ulaşabilirsiniz.
                  </p>
                  <button
                    type="button"
                    className="profile-new-book-btn"
                    onClick={() => navigate("/authors")}
                  >
                    Yazarları Keşfet
                  </button>
                </div>
              ) : (
                <div className="follow-users-list">
                  {followingList.map((item) => (
                    <div key={item.id} className="follow-user-card">
                      <div
                        className="follow-user-left clickable"
                        onClick={() => navigate(`/author/${item.id}`)}
                      >
                        <div className="follow-user-avatar">
                          {(item.username || "Y").charAt(0).toUpperCase()}
                        </div>
                        <div className="follow-user-info">
                          <h4>{item.username}</h4>
                          <span>
                            {item.book_count || 0} Kitap • {item.followers_count || 0} Takipçi
                          </span>
                        </div>
                      </div>

                      <div className="follow-user-actions">
                        <button
                          type="button"
                          className="follow-profile-view-btn"
                          onClick={() => navigate(`/author/${item.id}`)}
                        >
                          Profili Gör
                        </button>
                        <button
                          type="button"
                          className="follow-toggle-btn following"
                          disabled={!!followBusyIds[item.id]}
                          onClick={() => handleToggleFollowInProfile(item)}
                        >
                          Takibi Bırak
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "takipciler" && (
            <div className="follow-users-section">
              {followLoading ? (
                <div className="profile-empty"><div className="profile-spinner" /></div>
              ) : followersList.length === 0 ? (
                <div className="profile-empty">
                  <div style={{ fontSize: "28px", fontWeight: "700", color: "#9E3E28", marginBottom: "10px" }}>S.</div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "6px" }}>
                    Henüz Takipçiniz Yok
                  </h3>
                  <p style={{ color: "var(--text-secondary)", fontSize: "13.5px", maxWidth: "420px", margin: "0 auto" }}>
                    Hikâyelerinizi paylaştıkça sizi takip eden okurlar ve yazarlar burada görünecek.
                  </p>
                </div>
              ) : (
                <div className="follow-users-list">
                  {followersList.map((item) => (
                    <div key={item.id} className="follow-user-card">
                      <div
                        className="follow-user-left clickable"
                        onClick={() => navigate(`/author/${item.id}`)}
                      >
                        <div className="follow-user-avatar">
                          {(item.username || "O").charAt(0).toUpperCase()}
                        </div>
                        <div className="follow-user-info">
                          <h4>{item.username}</h4>
                          <span>
                            {item.book_count || 0} Kitap • {item.followers_count || 0} Takipçi
                          </span>
                        </div>
                      </div>

                      <div className="follow-user-actions">
                        <button
                          type="button"
                          className={`follow-toggle-btn ${item.is_following ? "following" : ""}`}
                          disabled={!!followBusyIds[item.id]}
                          onClick={() => handleToggleFollowInProfile(item)}
                        >
                          {item.is_following ? "Takip Ediliyor" : "+ Takip Et"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "engellenenler" && (
            <div className="blocked-users-section">
              {blockedList.length === 0 ? (
                <div className="profile-empty">
                  <div style={{ fontSize: "28px", fontWeight: "700", color: "#A85D42", marginBottom: "12px" }}>S.</div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "6px" }}>
                    Engellenen Kullanıcı Yok
                  </h3>
                  <p style={{ color: "var(--text-secondary)", fontSize: "13.5px", maxWidth: "420px", margin: "0 auto" }}>
                    Bölüm okurken rahatsız edici veya uygunsuz yorum yapan bir kullanıcıyı engellediğinizde yorumları gizlenir ve burada listelenir.
                  </p>
                </div>
              ) : (
                <div className="blocked-users-list">
                  {blockedList.map((item) => (
                    <div key={item.identifier} className="blocked-user-card">
                      <div className="blocked-user-left">
                        <div className="blocked-user-avatar">
                          {(item.name || "K").charAt(0).toUpperCase()}
                        </div>
                        <div className="blocked-user-info">
                          <h4>@{item.name}</h4>
                          <span>
                            {new Date(item.blockedAt).toLocaleDateString("tr-TR")} tarihinde engellendi
                          </span>
                        </div>
                      </div>

                      <button
                        className="unblock-btn"
                        onClick={() => handleUnblock(item.identifier)}
                      >
                        Engeli Kaldır
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Hesap Güvenliği Modalı (E-posta & Şifre Değiştirme) */}
        {securityModalOpen && (
          <div className="profile-modal-overlay" onClick={handleCloseSecurityModal}>
            <div className="profile-modal" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <h3>Hesap Güvenliği</h3>
                <button
                  className="profile-modal-close"
                  onClick={handleCloseSecurityModal}
                  disabled={securitySaving}
                >
                  ✕
                </button>
              </div>

              <div className="security-tabs">
                <button
                  type="button"
                  className={`security-tab-btn ${securityTab === "email" ? "active" : ""}`}
                  onClick={() => {
                    setSecurityTab("email");
                    setSecurityError("");
                  }}
                >
                  E-posta Değiştir
                </button>
                <button
                  type="button"
                  className={`security-tab-btn ${securityTab === "password" ? "active" : ""}`}
                  onClick={() => {
                    setSecurityTab("password");
                    setSecurityError("");
                  }}
                >
                  Şifre Değiştir
                </button>
              </div>

              {securityError && <div className="profile-modal-error">{securityError}</div>}

              {securityTab === "email" ? (
                <form onSubmit={handleSaveEmail} className="profile-modal-form">
                  <div className="security-current-email">
                    <span>Mevcut e-posta:</span>
                    <strong>{profileInfo.email || "—"}</strong>
                  </div>

                  <div className="profile-modal-group">
                    <label htmlFor="security-new-email">Yeni E-posta Adresi *</label>
                    <input
                      id="security-new-email"
                      type="email"
                      value={emailForm.newEmail}
                      onChange={(e) => setEmailForm((f) => ({ ...f, newEmail: e.target.value }))}
                      placeholder="ornek@eposta.com"
                      autoComplete="email"
                      required
                    />
                  </div>

                  <div className="profile-modal-group">
                    <label htmlFor="security-email-password">Mevcut Şifreniz *</label>
                    <input
                      id="security-email-password"
                      type="password"
                      value={emailForm.currentPassword}
                      onChange={(e) =>
                        setEmailForm((f) => ({ ...f, currentPassword: e.target.value }))
                      }
                      placeholder="Doğrulama için mevcut şifreniz"
                      autoComplete="current-password"
                      required
                    />
                  </div>

                  <div className="profile-modal-actions">
                    <button
                      type="button"
                      className="profile-modal-btn profile-modal-btn-cancel"
                      onClick={handleCloseSecurityModal}
                      disabled={securitySaving}
                    >
                      Vazgeç
                    </button>
                    <button
                      type="submit"
                      className="profile-modal-btn profile-modal-btn-save"
                      disabled={securitySaving}
                    >
                      {securitySaving ? "Güncelleniyor..." : "E-postayı Güncelle"}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSavePassword} className="profile-modal-form">
                  <div className="profile-modal-group">
                    <label htmlFor="security-current-password">Mevcut Şifreniz *</label>
                    <input
                      id="security-current-password"
                      type="password"
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))
                      }
                      placeholder="Mevcut şifreniz"
                      autoComplete="current-password"
                      required
                    />
                  </div>

                  <div className="profile-modal-group">
                    <label htmlFor="security-new-password">Yeni Şifre (en az 6 karakter) *</label>
                    <input
                      id="security-new-password"
                      type="password"
                      value={passwordForm.newPassword}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))
                      }
                      placeholder="Yeni şifreniz"
                      autoComplete="new-password"
                      minLength={6}
                      required
                    />
                  </div>

                  <div className="profile-modal-group">
                    <label htmlFor="security-confirm-password">Yeni Şifre Tekrar *</label>
                    <input
                      id="security-confirm-password"
                      type="password"
                      value={passwordForm.confirmPassword}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))
                      }
                      placeholder="Yeni şifrenizi tekrar giriniz"
                      autoComplete="new-password"
                      minLength={6}
                      required
                    />
                  </div>

                  <div className="profile-modal-actions">
                    <button
                      type="button"
                      className="profile-modal-btn profile-modal-btn-cancel"
                      onClick={handleCloseSecurityModal}
                      disabled={securitySaving}
                    >
                      Vazgeç
                    </button>
                    <button
                      type="submit"
                      className="profile-modal-btn profile-modal-btn-save"
                      disabled={securitySaving}
                    >
                      {securitySaving ? "Güncelleniyor..." : "Şifreyi Güncelle"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Profili Düzenle Modalı */}
        {editProfileOpen && (
          <div className="profile-modal-overlay" onClick={() => !profileSaving && setEditProfileOpen(false)}>
            <div className="profile-modal" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <h3>Profili Düzenle</h3>
                <button
                  className="profile-modal-close"
                  onClick={() => setEditProfileOpen(false)}
                  disabled={profileSaving}
                >
                  ✕
                </button>
              </div>

              {profileError && <div className="profile-modal-error">{profileError}</div>}

              <form onSubmit={handleSaveProfile} className="profile-modal-form">
                <div className="profile-modal-group">
                  <label htmlFor="profile-username-input">Yazar / Kullanıcı Adı *</label>
                  <input
                    id="profile-username-input"
                    type="text"
                    value={profileForm.username}
                    onChange={(e) => setProfileForm((f) => ({ ...f, username: e.target.value }))}
                    maxLength={40}
                    placeholder="Örn. ElifDemir"
                    required
                  />
                </div>

                <div className="profile-modal-group">
                  <label htmlFor="profile-bio-input">Biyografi</label>
                  <textarea
                    id="profile-bio-input"
                    rows={4}
                    value={profileForm.bio}
                    onChange={(e) => setProfileForm((f) => ({ ...f, bio: e.target.value }))}
                    maxLength={220}
                    placeholder="Kendini ve yazdığın türleri kısaca tanıt..."
                  />
                  <div className="profile-modal-char-count">{profileForm.bio.length}/220</div>
                </div>

                <div className="profile-modal-actions">
                  <button
                    type="button"
                    className="profile-modal-btn profile-modal-btn-cancel"
                    onClick={() => setEditProfileOpen(false)}
                    disabled={profileSaving}
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="profile-modal-btn profile-modal-btn-save"
                    disabled={profileSaving}
                  >
                    {profileSaving ? "Kaydediliyor..." : "Kaydet"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Bölüm Yönetimi Modalı */}
        {chaptersModalBook && (
          <div className="profile-modal-overlay" onClick={handleCloseChapters}>
            <div className="profile-modal profile-modal-chapters" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <div className="profile-modal-header-title">
                  <h3>Bölüm Yönetimi</h3>
                  <span className="profile-modal-subtitle">{chaptersModalBook.title}</span>
                </div>
                <button className="profile-modal-close" onClick={handleCloseChapters}>
                  ✕
                </button>
              </div>

              <div className="profile-chapters-toolbar">
                <span className="profile-chapters-count">
                  {chaptersList.length} Bölüm
                </span>
                <button
                  type="button"
                  className="profile-btn-add-chapter"
                  onClick={() => handleAddChapter(chaptersModalBook.id)}
                >
                  + Yeni Bölüm Ekle
                </button>
              </div>

              <div className="profile-chapters-body">
                {chaptersLoading ? (
                  <div className="profile-chapters-loading">
                    <div className="profile-spinner" />
                  </div>
                ) : chaptersList.length === 0 ? (
                  <div className="profile-chapters-empty">
                    <p>Bu kitapta henüz eklenmiş bir bölüm yok.</p>
                    <button
                      type="button"
                      className="profile-btn-add-chapter-lg"
                      onClick={() => handleAddChapter(chaptersModalBook.id)}
                    >
                      + İlk Bölümü Ekle
                    </button>
                  </div>
                ) : (
                  <div className="profile-chapters-list">
                    {chaptersList.map((chapter) => (
                      <div key={chapter.id} className="profile-chapter-row">
                        <div className="profile-chapter-info">
                          <span className="profile-chapter-badge">#{chapter.order_number}</span>
                          <span className="profile-chapter-name">{chapter.title}</span>
                        </div>
                        <div className="profile-chapter-row-actions">
                          <button
                            type="button"
                            className="profile-chapter-act-btn edit"
                            onClick={() => handleEditChapter(chaptersModalBook.id, chapter.id)}
                            title="Bölümü Düzenle"
                          >
                            Düzenle
                          </button>
                          <button
                            type="button"
                            className="profile-chapter-act-btn delete"
                            onClick={() => setConfirmChapterDelete(chapter)}
                            title="Bölümü Sil"
                          >
                            Sil
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Bölüm Silme Onay Modalı */}
        {confirmChapterDelete && (
          <div className="profile-modal-overlay" onClick={() => !deletingChapter && setConfirmChapterDelete(null)}>
            <div className="profile-modal profile-modal-delete" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <h3>Bölümü Sil</h3>
                <button className="profile-modal-close" onClick={() => setConfirmChapterDelete(null)} disabled={deletingChapter}>
                  ✕
                </button>
              </div>
              <div className="profile-modal-body">
                <p>
                  <strong>&ldquo;{confirmChapterDelete.title}&rdquo;</strong> bölümünü silmek istediğinize emin misiniz?
                </p>
                <p className="profile-modal-warning">Bu işlem geri alınamaz.</p>
              </div>
              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="profile-modal-btn profile-modal-btn-cancel"
                  onClick={() => setConfirmChapterDelete(null)}
                  disabled={deletingChapter}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  className="profile-modal-btn profile-modal-btn-delete"
                  onClick={handleDeleteChapter}
                  disabled={deletingChapter}
                >
                  {deletingChapter ? "Siliniyor..." : "Evet, Sil"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Kitap Düzenleme Modalı */}
        {editModalBook && (
          <div className="profile-modal-overlay" onClick={handleCloseEdit}>
            <div className="profile-modal" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <h3>Kitabı Düzenle</h3>
                <button className="profile-modal-close" onClick={handleCloseEdit} disabled={editSaving}>
                  ✕
                </button>
              </div>

              {editError && <div className="profile-modal-error">{editError}</div>}

              <form onSubmit={handleSaveEdit} className="profile-modal-form">
                <div className="profile-modal-cover-section">
                  <div className="profile-modal-cover-preview">
                    {editCoverPreview ? (
                      <img src={editCoverPreview} alt="Kapak Önizleme" />
                    ) : (
                      <div className="profile-modal-cover-placeholder">S.</div>
                    )}
                  </div>
                  <div className="profile-modal-cover-controls">
                    <label className="profile-modal-file-btn">
                      {editCoverPreview ? "Kapağı Değiştir" : "Kapak Görseli Seç"}
                      <input
                        type="file"
                        accept="image/*"
                        ref={editFileInputRef}
                        onChange={handleCoverChange}
                        style={{ display: "none" }}
                      />
                    </label>
                    {editCoverPreview && (
                      <button
                        type="button"
                        className="profile-modal-remove-cover-btn"
                        onClick={handleRemoveCover}
                      >
                        Kapağı Kaldır
                      </button>
                    )}
                    <span className="profile-modal-cover-hint">PNG, JPG veya WEBP — otomatik küçültülür</span>
                  </div>
                </div>

                <div className="profile-modal-group">
                  <label htmlFor="edit-title">Kitap Başlığı *</label>
                  <input
                    id="edit-title"
                    type="text"
                    value={editForm.title}
                    onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                    maxLength={120}
                    placeholder="Kitabınızın başlığı"
                    required
                  />
                </div>

                <div className="profile-modal-group">
                  <label htmlFor="edit-category">Kategori *</label>
                  <select
                    id="edit-category"
                    value={editForm.category}
                    onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="profile-modal-group">
                  <label htmlFor="edit-description">Açıklama</label>
                  <textarea
                    id="edit-description"
                    rows={4}
                    value={editForm.description}
                    onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                    maxLength={600}
                    placeholder="Hikayeniz hakkında kısa bir özet..."
                  />
                  <div className="profile-modal-char-count">{editForm.description.length}/600</div>
                </div>

                <div className="profile-modal-actions">
                  <button
                    type="button"
                    className="profile-modal-btn profile-modal-btn-cancel"
                    onClick={handleCloseEdit}
                    disabled={editSaving}
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="profile-modal-btn profile-modal-btn-save"
                    disabled={editSaving}
                  >
                    {editSaving ? "Kaydediliyor..." : "Kaydet"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Kitap Silme Onay Modalı */}
        {deleteModalBook && (
          <div className="profile-modal-overlay" onClick={handleCloseDelete}>
            <div className="profile-modal profile-modal-delete" onClick={(e) => e.stopPropagation()}>
              <div className="profile-modal-header">
                <h3>Kitabı Sil</h3>
                <button className="profile-modal-close" onClick={handleCloseDelete} disabled={deleting}>
                  ✕
                </button>
              </div>

              <div className="profile-modal-body">
                <p>
                  <strong>&ldquo;{deleteModalBook.title}&rdquo;</strong> kitabını ve bu kitaba ait tüm bölümleri kalıcı olarak silmek istediğinizden emin misiniz?
                </p>
                <p className="profile-modal-warning">Bu işlem geri alınamaz.</p>
              </div>

              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="profile-modal-btn profile-modal-btn-cancel"
                  onClick={handleCloseDelete}
                  disabled={deleting}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  className="profile-modal-btn profile-modal-btn-delete"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                >
                  {deleting ? "Siliniyor..." : "Evet, Sil"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast Bildirimi */}
        <div className={`profile-toast ${toast.type} ${toast.show ? "show" : ""}`}>
          {toast.msg}
        </div>
      </div>
      <ShareCardModal
        isOpen={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        initialMode="author"
        books={books}
        book={books[0] || null}
        author={{
          username: profileInfo.username,
          avatarUrl: profileInfo.avatar_url || profileInfo.avatarUrl || null,
          bio: profileInfo.bio,
        }}
      />
      <Footer />
    </>
  );
}
