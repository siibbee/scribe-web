import { useMemo, useState } from "react";
import "./authorAnalyticsWeb.css";

function getFallbackWeeklyTrend() {
  const daysOfWeek = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const now = new Date();
  const trend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    trend.push({
      date: d.toISOString().split("T")[0],
      day: daysOfWeek[d.getDay()],
      reads: 0,
      likes: 0,
    });
  }
  return trend;
}

export default function AuthorAnalyticsWeb({
  analytics,
  loading = false,
  totalReads = 0,
  publishedCount = 0,
  draftCount = 0,
}) {
  const [selectedDayIndex, setSelectedDayIndex] = useState(6);

  const weeklyTrend = useMemo(() => {
    const base =
      analytics?.weeklyTrend && analytics.weeklyTrend.length === 7
        ? analytics.weeklyTrend
        : getFallbackWeeklyTrend();

    const otherDaysSum = base.slice(0, 6).reduce((acc, curr) => acc + (Number(curr.reads) || 0), 0);
    return base.map((item, idx) => {
      const reads = Number(item.reads) || 0;
      if (idx === 6 && totalReads > otherDaysSum + reads) {
        return {
          ...item,
          reads: Math.max(reads, totalReads - otherDaysSum),
          likes: Number(item.likes) || 0,
        };
      }
      return {
        ...item,
        reads,
        likes: Number(item.likes) || 0,
      };
    });
  }, [analytics, totalReads]);

  if (loading && !analytics) {
    return (
      <section className="aa-section" id="analytics-section">
        <div className="aa-loading-card">
          <div className="aa-spinner" />
          <p>Okur grafikleri yükleniyor...</p>
        </div>
      </section>
    );
  }

  const maxReads = Math.max(...weeklyTrend.map((d) => d.reads), 5);
  const selectedTrend = weeklyTrend[selectedDayIndex] || weeklyTrend[weeklyTrend.length - 1];
  const weeklyTotalReads = Math.max(
    weeklyTrend.reduce((acc, curr) => acc + curr.reads, 0),
    totalReads
  );

  const completionRate = Math.min(100, Math.max(0, Number(analytics?.summary?.completionRate) || 0));
  const totalLikes = Number(analytics?.summary?.totalLikes) || 0;
  const totalSaves = Number(analytics?.summary?.totalSaves) || 0;
  const totalComments = Number(analytics?.summary?.totalComments) || 0;

  return (
    <section className="aa-section" id="analytics-section" aria-label="Yazar Analitik ve Okur Grafiği">
      <div className="aa-header">
        <div className="aa-title-row">
          <h3 className="aa-title">Yazar Analitik &amp; Okur Grafiği</h3>
          <span className="aa-live-badge">
            <span className="aa-live-dot" aria-hidden="true" />
            Haftalık
          </span>
        </div>
        <p className="aa-subtitle">
          Kitaplarınızın son 7 gündeki okunma ve etkileşim performansı
        </p>
      </div>

      <div className="aa-grid">
        {/* Sol: 7 Günlük Etkileşimli Çubuk Grafiği */}
        <div className="aa-chart-card">
          <div className="aa-chart-head">
            <div>
              <span className="aa-day-eyebrow">{selectedTrend.day} Günü Aktivitesi</span>
              <div className="aa-day-metrics">
                <span className="aa-day-reads">{selectedTrend.reads} Okur</span>
                <span className="aa-day-likes">• {selectedTrend.likes} Beğeni</span>
              </div>
            </div>

            <span className="aa-weekly-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                <polyline points="17 6 23 6 23 12" />
              </svg>
              <span>Haftalık: {weeklyTotalReads} okuma</span>
            </span>
          </div>

          <div className="aa-bars" role="list">
            {weeklyTrend.map((item, idx) => {
              const isSelected = idx === selectedDayIndex;
              const heightPercent =
                item.reads === 0 ? 0 : Math.max(16, Math.min(100, Math.round((item.reads / maxReads) * 100)));

              return (
                <button
                  key={`${item.date}-${idx}`}
                  type="button"
                  className={`aa-bar-col ${isSelected ? "active" : ""}`}
                  onClick={() => setSelectedDayIndex(idx)}
                  aria-label={`${item.day}: ${item.reads} okuma`}
                >
                  <span className="aa-bar-val">{item.reads}</span>
                  <span className="aa-bar-track">
                    <span className="aa-bar-fill" style={{ height: `${heightPercent}%` }} />
                  </span>
                  <span className="aa-bar-day">{item.day}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sağ: KPI Kartları */}
        <div className="aa-kpi-col">
          <div className="aa-kpi-card">
            <div className="aa-kpi-top">
              <span className="aa-kpi-label">Okuma Tamamlama Oranı</span>
              <span className="aa-kpi-badge">Retention</span>
            </div>
            <div className="aa-kpi-val">%{completionRate}</div>
            <div className="aa-progress-track">
              <div className="aa-progress-fill" style={{ width: `${completionRate}%` }} />
            </div>
          </div>

          <div className="aa-kpi-card">
            <div className="aa-kpi-top">
              <span className="aa-kpi-label">Yayın Durumu</span>
              <span className="aa-kpi-badge muted">Eserler</span>
            </div>
            <div className="aa-dual-row">
              <div className="aa-dual-item">
                <span className="aa-dual-num">{publishedCount}</span>
                <span className="aa-dual-sub">Yayında</span>
              </div>
              <span className="aa-dual-sep" aria-hidden="true" />
              <div className="aa-dual-item">
                <span className="aa-dual-num muted">{draftCount}</span>
                <span className="aa-dual-sub">Taslak</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="aa-interactions-strip">
        <div className="aa-mini-stat">
          <span className="aa-mini-label">Toplam Beğeni</span>
          <span className="aa-mini-val">{totalLikes}</span>
        </div>
        <div className="aa-mini-stat">
          <span className="aa-mini-label">Toplam Kaydetme</span>
          <span className="aa-mini-val">{totalSaves}</span>
        </div>
        <div className="aa-mini-stat">
          <span className="aa-mini-label">Toplam Yorum</span>
          <span className="aa-mini-val">{totalComments}</span>
        </div>
      </div>
    </section>
  );
}
