import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { getAdminOverview, updateAdminReport } from "../services/bookService";
import "./adminDashboard.css";

function formatShortDay(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-");
  return `${d}.${m}`;
}

function formatDateTime(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateOnly(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [activeTab, setActiveTab] = useState("eserler");
  const [reportBusyId, setReportBusyId] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3200);
  };

  const loadOverview = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError("");
    setForbidden(false);

    try {
      const res = await getAdminOverview();
      setData(res.data);
    } catch (err) {
      if (err.response?.status === 403) {
        setForbidden(true);
      } else if (err.response?.status === 401) {
        setError("Oturumunuz doğrulanamadı. Lütfen çıkış yapıp tekrar giriş yapın.");
      } else {
        setError(err.response?.data?.error || "Yönetici verileri şu an yüklenemedi.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  const handleReportStatus = async (reportId, status, actionTaken) => {
    setReportBusyId(reportId);
    try {
      const res = await updateAdminReport(reportId, { status, actionTaken });
      const updated = res.data?.report;
      setData((prev) => {
        if (!prev || !updated) return prev;
        const nextReports = (prev.reports || []).map((r) =>
          r.id === reportId ? updated : r
        );
        const nextPending = nextReports.filter(
          (r) => String(r.status || "pending").toLowerCase() === "pending"
        ).length;
        return {
          ...prev,
          reports: nextReports,
          metrics: {
            ...prev.metrics,
            pendingReportsCount: nextPending,
          },
        };
      });
      showToast(
        "success",
        status === "resolved" ? "Şikayet incelendi olarak işaretlendi." : "Şikayet reddedildi."
      );
    } catch (err) {
      showToast("error", err.response?.data?.error || "İşlem gerçekleştirilemedi.");
    } finally {
      setReportBusyId(null);
    }
  };

  if (forbidden) {
    return (
      <div className="adm-page">
        <div className="adm-state-card">
          <div className="adm-state-icon">S.</div>
          <h1>Bu alana erişim yetkiniz yok</h1>
          <p>Scribe Admin paneli yalnızca platform yöneticisi hesabı için açıktır.</p>
          <button type="button" className="adm-btn-primary" onClick={() => navigate("/")}>
            Ana Sayfaya Dön
          </button>
        </div>
      </div>
    );
  }

  const metrics = data?.metrics || {};
  const series = data?.dailySeries || [];
  const topStories = data?.topStories || [];
  const recentUsers = data?.recentUsers || [];
  const reports = data?.reports || [];
  const pendingCount = metrics.pendingReportsCount || 0;

  const maxReads = Math.max(1, ...series.map((d) => Number(d.reads) || 0));
  const maxUsers = Math.max(1, ...series.map((d) => Number(d.new_users) || 0));

  const kpiCards = [
    {
      label: "Aktif Okuyucular",
      value: metrics.activeReaders7d ?? "—",
      sub: `Son 30 gün: ${metrics.activeReaders30d ?? 0}`,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      label: "Yayınlanan Eserler",
      value: metrics.publishedStories ?? "—",
      sub: `Toplam ${metrics.totalChapters ?? 0} bölüm · ${metrics.totalAuthors ?? 0} yazar`,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
      ),
    },
    {
      label: "Günlük Yeni Üyeler",
      value: metrics.newUsersToday ?? "—",
      sub: `Son 7 gün: ${metrics.newUsers7d ?? 0} · Toplam ${metrics.totalUsers ?? 0}`,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="8.5" cy="7" r="4" />
          <line x1="20" y1="8" x2="20" y2="14" />
          <line x1="23" y1="11" x2="17" y2="11" />
        </svg>
      ),
    },
    {
      label: "Haftalık Aktif Yazarlar",
      value: metrics.weeklyActiveAuthors ?? "—",
      sub: "Son 7 günde eser/bölüm/pano aktivitesi",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
      ),
    },
    {
      label: "Günlük Okunmalar",
      value: metrics.dailyReadsToday ?? "—",
      sub: `Son 7 gün: ${metrics.reads7d ?? 0} · Toplam ${metrics.totalReadsAllTime ?? 0}`,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      ),
    },
    {
      label: "Geri Dönen Okuyucular",
      value: metrics.returningReaders ?? "—",
      sub: `Son 30 gün: ${metrics.returningReaders30d ?? 0} (2+ farklı gün)`,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
      ),
    },
  ];

  return (
    <div className="adm-page">
      {toast && (
        <div className={`adm-toast adm-toast--${toast.type}`} role="status">
          {toast.message}
        </div>
      )}

      <div className="adm-container">
        {/* Üst Başlık */}
        <header className="adm-header">
          <div>
            <span className="adm-badge">
              <span className="adm-badge-dot">S.</span>
              <span>SCRIBE ADMIN</span>
            </span>
            <h1 className="adm-title">Yönetici Paneli</h1>
            <p className="adm-subtitle">
              Canlı okur, yazar ve büyüme özeti
              {data?.generatedAt ? ` · Güncellendi: ${formatDateTime(data.generatedAt)}` : ""}
            </p>
          </div>

          <div className="adm-header-actions">
            <button
              type="button"
              className="adm-btn-secondary"
              onClick={() => navigate("/profile")}
            >
              Profile Dön
            </button>
            <button
              type="button"
              className="adm-btn-primary"
              onClick={() => loadOverview(true)}
              disabled={loading || refreshing}
            >
              {refreshing ? "Yenileniyor..." : "Yenile"}
            </button>
          </div>
        </header>

        {loading ? (
          <div className="adm-loading">
            <div className="adm-spinner" />
            <p>Veriler hazırlanıyor...</p>
          </div>
        ) : error ? (
          <div className="adm-state-card">
            <h2>Bir sorun oluştu</h2>
            <p>{error}</p>
            <button
              type="button"
              className="adm-btn-primary"
              onClick={() => loadOverview(false)}
            >
              Tekrar Dene
            </button>
          </div>
        ) : (
          <>
            {/* 6 Ana Büyüme Kartı */}
            <section className="adm-kpi-grid" aria-label="Temel istatistikler">
              {kpiCards.map((card) => (
                <div key={card.label} className="adm-kpi-card">
                  <div className="adm-kpi-top">
                    <span className="adm-kpi-label">{card.label}</span>
                    <span className="adm-kpi-icon" aria-hidden="true">
                      {card.icon}
                    </span>
                  </div>
                  <div className="adm-kpi-value">{card.value}</div>
                  <div className="adm-kpi-sub">{card.sub}</div>
                </div>
              ))}
            </section>

            {/* Son 14 Günlük Trend Grafikleri */}
            <section className="adm-charts-grid">
              <div className="adm-chart-card">
                <div className="adm-chart-head">
                  <div>
                    <h3>Son 14 Gün — Okunmalar</h3>
                    <p>Günlük tekil bölüm okunma hareketleri</p>
                  </div>
                  <span className="adm-chart-pill">{metrics.reads7d ?? 0} / 7 gün</span>
                </div>
                <div className="adm-bars">
                  {series.map((day) => {
                    const val = Number(day.reads) || 0;
                    const pct = val > 0 ? Math.max(8, Math.round((val / maxReads) * 100)) : 4;
                    return (
                      <div key={`r-${day.date}`} className="adm-bar-col" title={`${formatShortDay(day.date)}: ${val} okunma`}>
                        <span className="adm-bar-val">{val > 0 ? val : ""}</span>
                        <div className="adm-bar-track">
                          <div
                            className={`adm-bar-fill adm-bar-fill--reads ${val === 0 ? "is-zero" : ""}`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="adm-bar-date">{formatShortDay(day.date)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="adm-chart-card">
                <div className="adm-chart-head">
                  <div>
                    <h3>Son 14 Gün — Yeni Üyeler</h3>
                    <p>Günlük yeni kayıt sayıları</p>
                  </div>
                  <span className="adm-chart-pill">{metrics.newUsers7d ?? 0} / 7 gün</span>
                </div>
                <div className="adm-bars">
                  {series.map((day) => {
                    const val = Number(day.new_users) || 0;
                    const pct = val > 0 ? Math.max(8, Math.round((val / maxUsers) * 100)) : 4;
                    return (
                      <div key={`u-${day.date}`} className="adm-bar-col" title={`${formatShortDay(day.date)}: ${val} yeni üye`}>
                        <span className="adm-bar-val">{val > 0 ? val : ""}</span>
                        <div className="adm-bar-track">
                          <div
                            className={`adm-bar-fill adm-bar-fill--users ${val === 0 ? "is-zero" : ""}`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="adm-bar-date">{formatShortDay(day.date)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Detay Sekmeleri */}
            <section className="adm-panel">
              <div className="adm-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "eserler"}
                  className={`adm-tab ${activeTab === "eserler" ? "active" : ""}`}
                  onClick={() => setActiveTab("eserler")}
                >
                  Eserler ({topStories.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "uyeler"}
                  className={`adm-tab ${activeTab === "uyeler" ? "active" : ""}`}
                  onClick={() => setActiveTab("uyeler")}
                >
                  Son Üyeler ({recentUsers.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "sikayetler"}
                  className={`adm-tab ${activeTab === "sikayetler" ? "active" : ""}`}
                  onClick={() => setActiveTab("sikayetler")}
                >
                  Şikayetler
                  {pendingCount > 0 && (
                    <span className="adm-tab-badge">{pendingCount}</span>
                  )}
                </button>
              </div>

              {activeTab === "eserler" && (
                <div className="adm-table-wrap">
                  {topStories.length === 0 ? (
                    <p className="adm-empty">Henüz yayınlanmış eser bulunmuyor.</p>
                  ) : (
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Eser</th>
                          <th>Yazar</th>
                          <th>Tür</th>
                          <th className="num">Bölüm</th>
                          <th className="num">Okunma</th>
                          <th className="num">Beğeni</th>
                          <th className="num">Yorum</th>
                          <th className="num">Kayıt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topStories.map((story) => (
                          <tr
                            key={story.id}
                            className="adm-row-clickable"
                            onClick={() => navigate(`/books/${story.id}`)}
                          >
                            <td className="adm-strong">{story.title}</td>
                            <td>{story.author_name}</td>
                            <td>
                              <span className="adm-pill">
                                {(story.category || "Genel").split("/")[0].trim()}
                              </span>
                            </td>
                            <td className="num">{story.chapter_count}</td>
                            <td className="num adm-strong">{story.reads}</td>
                            <td className="num">{story.likes}</td>
                            <td className="num">{story.comments}</td>
                            <td className="num">{story.saves}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {activeTab === "uyeler" && (
                <div className="adm-table-wrap">
                  {recentUsers.length === 0 ? (
                    <p className="adm-empty">Henüz üye bulunmuyor.</p>
                  ) : (
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Kullanıcı</th>
                          <th>E-posta</th>
                          <th>Rol</th>
                          <th className="num">Eser</th>
                          <th>Katılım Tarihi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="adm-strong">{u.display_name}</td>
                            <td className="adm-muted">{u.email}</td>
                            <td>
                              <span className={`adm-role-pill ${u.role === "admin" ? "is-admin" : ""}`}>
                                {u.role === "admin" ? "Yönetici" : "Üye"}
                              </span>
                            </td>
                            <td className="num">{u.book_count}</td>
                            <td className="adm-muted">{formatDateOnly(u.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {activeTab === "sikayetler" && (
                <div className="adm-reports-list">
                  {reports.length === 0 ? (
                    <p className="adm-empty">Şu an incelenmeyi bekleyen ya da kayıtlı şikayet bulunmuyor.</p>
                  ) : (
                    reports.map((report) => {
                      const st = String(report.status || "pending").toLowerCase();
                      const isPending = st === "pending";
                      const busy = reportBusyId === report.id;
                      return (
                        <div key={report.id} className="adm-report-card">
                          <div className="adm-report-main">
                            <div className="adm-report-top">
                              <span className={`adm-status-pill is-${st}`}>
                                {st === "pending"
                                  ? "Bekliyor"
                                  : st === "resolved"
                                  ? "İncelendi"
                                  : "Reddedildi"}
                              </span>
                              <span className="adm-pill">{report.targetType}</span>
                              <span className="adm-muted">{formatDateTime(report.createdAt)}</span>
                            </div>
                            <h4 className="adm-report-title">
                              {report.targetTitle || `Hedef #${report.targetId}`}
                            </h4>
                            <p className="adm-report-reason">
                              <strong>Sebep:</strong> {report.reason}
                            </p>
                            {report.details && (
                              <p className="adm-report-details">{report.details}</p>
                            )}
                            {report.reporterEmail && (
                              <p className="adm-muted">Bildiren: {report.reporterEmail}</p>
                            )}
                          </div>

                          {isPending && (
                            <div className="adm-report-actions">
                              <button
                                type="button"
                                className="adm-btn-primary adm-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  handleReportStatus(report.id, "resolved", "Yönetici tarafından incelendi")
                                }
                              >
                                İncelendi
                              </button>
                              <button
                                type="button"
                                className="adm-btn-secondary adm-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  handleReportStatus(report.id, "dismissed", "Yönetici tarafından reddedildi")
                                }
                              >
                                Reddet
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
