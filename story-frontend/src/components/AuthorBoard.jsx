import { useCallback, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import {
  getAuthorBoard,
  createBoardPost,
  toggleBoardPostLike,
  toggleBoardPostPin,
  deleteBoardPost,
} from "../services/bookService";
import { containsProfanity } from "../utils/contentFilter";
import ChapterCountdownWidget from "./ChapterCountdownWidget";
import "./authorBoard.css";

function formatBoardDate(dateStr) {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleString("tr-TR", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function AuthorBoard({
  ownerId,
  ownerName = "Yazar",
  isOwner = false,
  onNotify,
}) {
  const { user, requireAuth } = useContext(AuthContext);
  const currentUser = user?.user || user;
  const navigate = useNavigate();

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newContent, setNewContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [openReplies, setOpenReplies] = useState({});
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyBusy, setReplyBusy] = useState({});
  const [replyErrors, setReplyErrors] = useState({});

  const notify = (type, msg) => {
    if (typeof onNotify === "function") onNotify(type, msg);
  };

  const loadBoard = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const { data } = await getAuthorBoard(ownerId);
      setPosts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Duyuru panosu yüklenemedi:", err);
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard, currentUser?.id]);

  const handleSubmitPost = async (e) => {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed) return;

    if (containsProfanity(trimmed)) {
      setErrorMsg("Mesajınız topluluk kurallarına aykırı ifadeler içeriyor. Lütfen saygılı bir dil kullanınız.");
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      const { data } = await createBoardPost(ownerId, trimmed, null);
      setPosts((prev) => {
        const pinned = prev.filter((p) => p.is_pinned);
        const others = prev.filter((p) => !p.is_pinned);
        return [...pinned, data, ...others];
      });
      setNewContent("");
      notify(
        "success",
        isOwner
          ? "Duyurun paylaşıldı ve takipçilerine bildirim gönderildi."
          : "Mesajın yazarın panosuna eklendi."
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.error || "Mesaj gönderilemedi. Lütfen tekrar deneyin.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = (post) => {
    requireAuth({
      type: "read",
      title: "Beğenmek İçin Giriş Yapın",
      message: "Duyuruları beğenmek için ücretsiz hesabınızla giriş yapın.",
      onAuthorized: async () => {
        const prevLiked = post.is_liked;
        const prevCount = post.likes_count;
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  is_liked: !prevLiked,
                  likes_count: prevLiked ? Math.max(0, prevCount - 1) : prevCount + 1,
                }
              : p
          )
        );
        try {
          const { data } = await toggleBoardPostLike(post.id);
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id
                ? { ...p, is_liked: Boolean(data.is_liked), likes_count: Number(data.likes_count) || 0 }
                : p
            )
          );
        } catch {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id ? { ...p, is_liked: prevLiked, likes_count: prevCount } : p
            )
          );
        }
      },
    });
  };

  const handleTogglePin = async (post) => {
    try {
      const { data } = await toggleBoardPostPin(post.id);
      const nextPinned = Boolean(data.is_pinned);
      setPosts((prev) => {
        const updated = prev.map((p) => {
          if (p.id === post.id) return { ...p, is_pinned: nextPinned };
          if (nextPinned) return { ...p, is_pinned: false };
          return p;
        });
        return [...updated].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return new Date(b.created_at) - new Date(a.created_at);
        });
      });
      notify("success", nextPinned ? "Duyuru en üste sabitlendi." : "Sabitleme kaldırıldı.");
    } catch {
      notify("error", "Sabitleme işlemi başarısız oldu.");
    }
  };

  const handleDeletePost = async (postId, parentId = null) => {
    if (!window.confirm("Bu mesajı silmek istediğinize emin misiniz?")) return;
    try {
      await deleteBoardPost(postId);
      if (parentId) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === parentId
              ? { ...p, replies: (p.replies || []).filter((r) => r.id !== postId) }
              : p
          )
        );
      } else {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
      notify("success", "Mesaj silindi.");
    } catch {
      notify("error", "Mesaj silinemedi.");
    }
  };

  const handleSubmitReply = async (e, parentPost) => {
    e.preventDefault();
    const draft = (replyDrafts[parentPost.id] || "").trim();
    if (!draft) return;

    if (containsProfanity(draft)) {
      setReplyErrors((prev) => ({
        ...prev,
        [parentPost.id]: "Yanıtınız topluluk kurallarına aykırı ifadeler içeriyor.",
      }));
      return;
    }

    setReplyErrors((prev) => ({ ...prev, [parentPost.id]: "" }));
    setReplyBusy((prev) => ({ ...prev, [parentPost.id]: true }));
    try {
      const { data } = await createBoardPost(ownerId, draft, parentPost.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === parentPost.id
            ? { ...p, replies: [...(p.replies || []), data] }
            : p
        )
      );
      setReplyDrafts((prev) => ({ ...prev, [parentPost.id]: "" }));
      setOpenReplies((prev) => ({ ...prev, [parentPost.id]: true }));
    } catch (err) {
      setReplyErrors((prev) => ({
        ...prev,
        [parentPost.id]: err.response?.data?.error || "Yanıt gönderilemedi.",
      }));
    } finally {
      setReplyBusy((prev) => ({ ...prev, [parentPost.id]: false }));
    }
  };

  return (
    <div className="ab-wrap">
      {/* Yeni Bölüm Geri Sayım Sayacı */}
      <ChapterCountdownWidget
        mode="board"
        authorId={ownerId}
        isOwner={isOwner}
        onNotify={onNotify}
      />

      {/* Yeni Duyuru / Mesaj Formu */}
      {currentUser ? (
        <form className="ab-composer" onSubmit={handleSubmitPost}>
          <div className="ab-composer-head">
            <h4 className="ab-composer-title">
              {isOwner ? "Takipçilerine Duyuru Paylaş" : `${ownerName} için Bir Not veya Soru Bırak`}
            </h4>
            <span className="ab-composer-badge">
              {isOwner ? "Yazar Duyurusu" : "Okur Mesajı"}
            </span>
          </div>

          <textarea
            className="ab-textarea"
            maxLength={1000}
            value={newContent}
            onChange={(e) => {
              setNewContent(e.target.value);
              if (errorMsg) setErrorMsg("");
            }}
            placeholder={
              isOwner
                ? "Örn. Yeni bölüm bu akşam 21.00'de yayında! Sizce bu bölümde ne olacak?"
                : "Örn. Yeni bölüm ne zaman gelecek? Kitabına bayıldım!"
            }
          />

          <div className="ab-composer-foot">
            <p className="ab-hint">
              {isOwner
                ? "Paylaştığın duyuru seni takip eden tüm okurlara bildirim olarak gider."
                : "Mesajın yazarın duyuru panosunda herkese açık görünür."}
            </p>
            <div className="ab-composer-right">
              <span className="ab-char-count">{newContent.length}/1000</span>
              <button
                type="submit"
                className="ab-submit-btn"
                disabled={!newContent.trim() || submitting}
              >
                {submitting ? "Gönderiliyor..." : isOwner ? "Duyuru Paylaş" : "Mesaj Gönder"}
              </button>
            </div>
          </div>

          {errorMsg && <div className="ab-error">{errorMsg}</div>}
        </form>
      ) : (
        <div className="ab-guest-box">
          <p>{ownerName} adlı yazara soru sormak veya sohbete katılmak için giriş yapın.</p>
          <button
            type="button"
            className="ab-submit-btn"
            onClick={() => navigate("/login")}
          >
            Giriş Yap
          </button>
        </div>
      )}

      {/* Gönderi Akışı */}
      {loading ? (
        <div className="ab-empty">
          <div className="ab-spinner" />
          <p>Duyuru panosu yükleniyor...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="ab-empty">
          <h4>Pano şimdilik sessiz</h4>
          <p>
            {isOwner
              ? "İlk duyurunu paylaşarak okurlarınla sohbeti başlatabilirsin."
              : "Bu panoya ilk soruyu veya güzel mesajı sen bırak."}
          </p>
        </div>
      ) : (
        <div className="ab-list">
          {posts.map((post) => {
            const replies = Array.isArray(post.replies) ? post.replies : [];
            const isRepliesOpen = Boolean(openReplies[post.id]);
            const canDelete =
              currentUser &&
              (Number(currentUser.id) === Number(post.author_id) ||
                Number(currentUser.id) === Number(post.board_owner_id));

            return (
              <article
                key={post.id}
                className={`ab-post-card ${post.is_pinned ? "is-pinned" : ""}`}
              >
                <div className="ab-badges-row">
                  {post.is_pinned && (
                    <span className="ab-pill pinned">Sabitlendi</span>
                  )}
                  <span className={`ab-pill ${post.is_announcement ? "announcement" : "reader"}`}>
                    {post.is_announcement ? "Yazar Duyurusu" : "Okur Mesajı"}
                  </span>
                </div>

                <div className="ab-post-head">
                  <button
                    type="button"
                    className="ab-author-btn"
                    onClick={() => navigate(`/author/${post.author_id}`)}
                  >
                    <span className="ab-avatar">
                      {post.author_avatar ? (
                        <img src={post.author_avatar} alt={post.author_name} />
                      ) : (
                        (post.author_name || "O").charAt(0).toUpperCase()
                      )}
                    </span>
                    <span>
                      <span className="ab-author-name">{post.author_name}</span>
                      <span className="ab-date">{formatBoardDate(post.created_at)}</span>
                    </span>
                  </button>
                </div>

                <p className="ab-post-body">{post.content}</p>

                <div className="ab-actions">
                  <button
                    type="button"
                    className={`ab-action-btn ${post.is_liked ? "liked" : ""}`}
                    onClick={() => handleToggleLike(post)}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill={post.is_liked ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                    <span>{post.likes_count || 0}</span>
                  </button>

                  <button
                    type="button"
                    className="ab-action-btn"
                    onClick={() =>
                      setOpenReplies((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                    }
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    </svg>
                    <span>Yanıtlar ({replies.length})</span>
                  </button>

                  <span className="ab-spacer" />

                  {isOwner && (
                    <button
                      type="button"
                      className={`ab-action-btn ${post.is_pinned ? "pinned" : ""}`}
                      onClick={() => handleTogglePin(post)}
                    >
                      {post.is_pinned ? "Sabitlemeyi Kaldır" : "Sabitle"}
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      className="ab-action-btn danger"
                      onClick={() => handleDeletePost(post.id, null)}
                    >
                      Sil
                    </button>
                  )}
                </div>

                {isRepliesOpen && (
                  <div className="ab-replies">
                    {replies.map((reply) => {
                      const isAuthorReply = Number(reply.author_id) === Number(post.board_owner_id);
                      const canDeleteReply =
                        currentUser &&
                        (Number(currentUser.id) === Number(reply.author_id) ||
                          Number(currentUser.id) === Number(post.board_owner_id));

                      return (
                        <div key={reply.id} className="ab-reply-item">
                          <span className="ab-avatar sm">
                            {reply.author_avatar ? (
                              <img src={reply.author_avatar} alt={reply.author_name} />
                            ) : (
                              (reply.author_name || "O").charAt(0).toUpperCase()
                            )}
                          </span>
                          <div className="ab-reply-content">
                            <div className="ab-reply-head">
                              <div>
                                <span className={`ab-reply-name ${isAuthorReply ? "is-owner-reply" : ""}`}>
                                  {reply.author_name}
                                  {isAuthorReply ? " (Yazar)" : ""}
                                </span>
                                <span className="ab-reply-date">{formatBoardDate(reply.created_at)}</span>
                              </div>
                              {canDeleteReply && (
                                <button
                                  type="button"
                                  className="ab-reply-del"
                                  onClick={() => handleDeletePost(reply.id, post.id)}
                                >
                                  Sil
                                </button>
                              )}
                            </div>
                            <p className="ab-reply-text">{reply.content}</p>
                          </div>
                        </div>
                      );
                    })}

                    {currentUser ? (
                      <form
                        className="ab-reply-form"
                        onSubmit={(e) => handleSubmitReply(e, post)}
                      >
                        <input
                          type="text"
                          className="ab-reply-input"
                          maxLength={1000}
                          placeholder="Yanıtını yaz..."
                          value={replyDrafts[post.id] || ""}
                          onChange={(e) => {
                            setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }));
                            if (replyErrors[post.id]) {
                              setReplyErrors((prev) => ({ ...prev, [post.id]: "" }));
                            }
                          }}
                        />
                        <button
                          type="submit"
                          className="ab-submit-btn"
                          disabled={!(replyDrafts[post.id] || "").trim() || replyBusy[post.id]}
                        >
                          {replyBusy[post.id] ? "..." : "Yanıtla"}
                        </button>
                      </form>
                    ) : (
                      <p className="ab-hint">Yanıt yazmak için giriş yapın.</p>
                    )}

                    {replyErrors[post.id] && (
                      <div className="ab-error">{replyErrors[post.id]}</div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
