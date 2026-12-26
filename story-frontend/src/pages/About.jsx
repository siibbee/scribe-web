import { Link } from "react-router-dom";
import Footer from "../components/Footer";
import GooglePlayBadge from "../components/GooglePlayBadge.jsx";
import "./legal.css";
import "./about.css";

export default function About() {
  return (
    <>
      <div className="legal-page">
        <div className="legal-container">
          <header className="legal-header">
            <span className="legal-badge">Hakkımızda &amp; İş Birliği</span>
            <h1 className="legal-title">Scribe Stories Hakkında</h1>
            <div className="legal-meta">
              <span>Yerli Hikâye ve Kitap Platformu</span>
              <span>•</span>
              <span>Web &amp; Android</span>
            </div>
          </header>

          <main className="legal-content">
            <p className="legal-intro">
              <em>&ldquo;Her hikâye keşfedilmeyi, her yazar okunmayı hak eder.&rdquo;</em> Scribe Stories, Türkiye&apos;deki özgün hikâye yazarlarını ve okurları ücretsiz, reklamsız ve erişilebilir bir dijital kütüphanede buluşturan yerli bir edebiyat platformudur.
            </p>

            <div className="about-highlights-grid">
              <div className="about-highlight-card">
                <span className="about-highlight-kicker">TELİF GÜVENCESİ</span>
                <h3>%100 Yazar Telifi</h3>
                <p>Yazarlar eserlerinin tüm telif ve yayın haklarını kendilerinde saklar; münhasırlık (tekel) şartı yoktur.</p>
              </div>

              <div className="about-highlight-card">
                <span className="about-highlight-kicker">ERİŞİLEBİLİR PLATFORM</span>
                <h3>Web &amp; Android Senkron</h3>
                <p>scribetr.com ve Google Play üzerindeki Scribe Stories uygulaması üzerinden tek hesapla, VPN&apos;siz ve reklamsız erişim.</p>
              </div>

              <div className="about-highlight-card">
                <span className="about-highlight-kicker">BÜYÜYEN TOPLULUK</span>
                <h3>Editöryal Destek</h3>
                <p>Yeni kalemlerin görünürlüğünü artıran yazar söyleşileri, kitap seçkileri ve büyüyen okur topluluğu.</p>
              </div>
            </div>

            <section className="legal-section">
              <h2>1. Misyonumuz ve Platform Deneyimi</h2>
              <p>
                Türkiye&apos;deki bağımsız yazarların eserlerini güvenle yayınlayabileceği, okurların ise dikkat dağıtıcı reklamlar olmadan keyifle okuyabileceği sade ve modern bir alan sunuyoruz. Web ve Android arasında anlık senkronizasyon, gece modu ve okuma takibi ile hikayeler her an ulaşılabilir.
              </p>
            </section>

            <section className="legal-section">
              <h2>2. Yazarlar İçin Şeffaf Telif ve Güvence</h2>
              <p>
                Scribe Stories, yayınlanan hiçbir eser üzerinde mülkiyet veya tekel hakkı talep etmez. Yazarlar kitaplarını diledikleri zaman düzenleyebilir, silebilir veya başka mecralarda ve basılı kitap projelerinde değerlendirebilir. Okuma ekranlarında metin kopyalama koruması ve tarihli bölüm yayın kaydı bulunur. Ayrıntılar için{" "}
                <Link to="/terms" className="about-text-link">
                  Kullanım Koşulları (Madde 4)
                </Link>{" "}
                sayfamızı inceleyebilirsiniz.
              </p>
            </section>

            <section className="legal-section">
              <h2>3. Yayınevleri İçin İş Birliği Olanakları</h2>
              <div className="legal-highlight-box">
                <h3>Editörler ve Bağımsız Yayınevleri İçin</h3>
                <ul>
                  <li>
                    <strong>Telif Engeli Olmadan Basılı Kitap Özgürlüğü:</strong> Platformumuzda eserlerin telifi tamamen yazara aittir; beğendiğiniz yazarlarla doğrudan basılı kitap sözleşmesi yapabilirsiniz.
                  </li>
                  <li>
                    <strong>Özgün Yerli Kalemleri Keşif:</strong> Romantizm, genç kurgu, gizem/gerilim, fantastik ve dram gibi türlerde düzenli bölüm üreten ve okur geri bildirimi toplayan yeni yazarları tek çatı altında inceleyebilirsiniz.
                  </li>
                  <li>
                    <strong>Editöryal İş Birliği &amp; Seçkiler:</strong> Yeni yazar keşif programları, ortak duyurular ve tematik seçkiler konusunda küçük ve bağımsız yayınevleriyle iş birliğine açığız.
                  </li>
                </ul>
                <div className="about-inline-links">
                  <Link to="/authors" className="about-action-link">
                    Yazarlar Kataloğunu İncele →
                  </Link>
                  <Link to="/" className="about-action-link secondary">
                    Kütüphaneyi Keşfet
                  </Link>
                </div>
              </div>
            </section>

            <section className="legal-section">
              <h2>4. İletişim ve Uygulama</h2>
              <div className="legal-contact-card">
                <p>
                  Yayınevi iş birliği, editöryal görüşme, yazar desteği ve tüm sorularınız için bizimle doğrudan e-posta üzerinden iletişime geçebilirsiniz:
                </p>
                <a className="legal-contact-email" href="mailto:destek.scribeapp@gmail.com">
                  destek.scribeapp@gmail.com
                </a>
                <div className="about-store-cta">
                  <GooglePlayBadge variant="hero" />
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>

      <Footer />
    </>
  );
}
