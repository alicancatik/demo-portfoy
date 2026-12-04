# Demo Portföy

100.000 TL'lik sanal (demo) portföyü izleyen, geçmiş performansı TÜFE, S&P 500 (TL) ve mevduatla karşılaştıran, piyasa takvimi ve analiz içeren kişisel web uygulaması. Telefon veya tablette ana ekrana eklenerek uygulama gibi kullanılır.

**Yatırım tavsiyesi değildir; tüm işlemler sanaldır.**

## Sekmeler
- **Portföy:** güncel değer, kova ve pozisyon tabloları, geriye dönük test (6 ay / 1 yıl / 2 yıl), kova–ölçüt karşılaştırması.
- **Analiz:** finansal takvim (beklenti ve iki yönlü etki), küresel gelişmeler ve senaryolar, kısa/orta/uzun vade temel–teknik–politik notlar, fiyat verisinden hesaplanan teknik tablo.
- **İşlemler → Masa:** 5.000 TL'lik ayrı kâğıt masa; beş mikroyapı kolu (Range Trap, VWAP Reclaim, Basis Clip, Pair Spread; Flush Recovery veri olmadığı için kapalı), rejim anahtarı, ısı/kaldıraç/durak sınırları. Motor: `supabase/functions/masa-motor` (pg_cron, 5 dakikada bir; Kraken spot ve perp, anahtarsız).
- **Sohbet:** konuşma özeti, açık konular ve Claude'daki sohbete dönüş.

## Veri
- `data/fiyatlar.json`: USD/TRY, SPY, QQQ, altın, BTC, ETH haftalık kapanışlar (Alpha Vantage).
- `data/tufe.json`: TÜİK aylık TÜFE değişimleri.
- `data/pozisyonlar.json`, `data/parametreler.json`: demo dağılım ve varsayımlar.
- `data/analiz.json`, `data/sohbet.json`: analiz ve sohbet içeriği.

## Canlı fiyat
Portföy sekmesindeki **Canlı fiyat ayarı** bölümüne ücretsiz bir Twelve Data anahtarı girilirse fiyatlar uygulama açıkken 5 dakikada bir yenilenir. Anahtar yalnızca cihazın tarayıcı deposunda tutulur, depoya yazılmaz. Anahtar yoksa günlük kapanışlar kullanılır.

## Günlük fiyat güncellemesi
`.github/workflows/update-prices.yml` her gün 07:17'de (TR) çalışır. Çalışması için ücretsiz bir Alpha Vantage anahtarını depo ayarlarında **Settings → Secrets and variables → Actions → New repository secret** altına `ALPHAVANTAGE_API_KEY` adıyla ekleyin. Anahtar yoksa iş akışı hiçbir şey değiştirmeden biter.
