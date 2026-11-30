'use strict';
// Yatay "ikinci ekran" için ek veri: haber başlıkları (RSS) ve kasada olmayan birkaç fiyatın saatlik mumları.
// Çıktı: veri/ekran.json. Hata olursa eldeki eski dosya korunur; bu adım sinyal işini asla durdurmaz.
const fs = require('fs'), path = require('path');
const VERI = process.argv[2] || 'veri';
const UA = 'demo-portfoy/1.0 (+https://github.com/alicancatik/demo-portfoy)';

const KAYNAKLAR = [
  { ad: 'Bloomberg HT', url: 'https://www.bloomberght.com/rss' },
  { ad: 'AA Ekonomi', url: 'https://www.aa.com.tr/tr/rss/default?cat=ekonomi' },
  { ad: 'Habertürk', url: 'https://www.haberturk.com/rss/ekonomi.xml' },
  { ad: 'TRT Haber', url: 'https://www.trthaber.com/ekonomi_articles.rss' },
];
// Kasadaki 11 enstrümana ek olarak gösterilecekler (Yahoo sembolü)
const EK = [
  { kod: 'USDTRY', ad: 'USD/TRY', y: 'USDTRY=X', ond: 4 },
  { kod: 'EURTRY', ad: 'EUR/TRY', y: 'EURTRY=X', ond: 4 },
  { kod: 'BIST', ad: 'BIST 100', y: 'XU100.IS', ond: 0 },
  { kod: 'ETH', ad: 'Ethereum', y: 'ETH-USD', ond: 0 },
  { kod: 'BRENT', ad: 'Brent', y: 'BZ=F', ond: 2 },
  { kod: 'XAG', ad: 'Gümüş', y: 'SI=F', ond: 2 },
  { kod: 'US10Y', ad: 'ABD 10 yıllık', y: '^TNX', ond: 2 },
  { kod: 'GBPTRY', ad: 'Sterlin/TL', y: 'GBPTRY=X', ond: 3 },
  { kod: 'USDCHF', ad: 'USD/CHF', y: 'USDCHF=X', ond: 4 },
  { kod: 'EURJPY', ad: 'EUR/JPY', y: 'EURJPY=X', ond: 2 },
  { kod: 'NZDUSD', ad: 'NZD/USD', y: 'NZDUSD=X', ond: 4 },
  { kod: 'USDCNH', ad: 'USD/CNH', y: 'USDCNH=X', ond: 4 },
];

async function al(url, ms = 12000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.text(); }
  finally { clearTimeout(t); }
}
const temizle = (s) => (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const etiket = (x, ad) => { const m = x.match(new RegExp(`<${ad}[^>]*>([\\s\\S]*?)</${ad}>`, 'i')); return m ? temizle(m[1]) : ''; };

async function haberler() {
  const out = [];
  await Promise.all(KAYNAKLAR.map(async (k) => {
    try {
      const x = await al(k.url);
      const ogeler = x.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
      for (const o of ogeler.slice(0, 25)) {
        const baslik = etiket(o, 'title'); let link = etiket(o, 'link'); if (!link) { const m = o.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i); link = m ? temizle(m[1]) : ''; }
        const ts = Date.parse(etiket(o, 'pubDate') || etiket(o, 'dc:date') || '');
        if (baslik && /^https?:\/\//.test(link)) out.push({ kaynak: k.ad, baslik: baslik.slice(0, 180), url: link, ts: Number.isFinite(ts) ? ts : null });
      }
    } catch (e) { console.error('RSS alınamadı:', k.ad, e.message || e); }
  }));
  // aynı başlıkları ayıkla, son 36 saat, en yeni önce
  const SPOR = /derbi|maç|gol\b|galatasaray|fenerbahçe|beşiktaş|trabzonspor|süper lig|transfer|teknik direktör/i;
  const gor = new Set(), sinir = Date.now() - 36 * 3600e3;
  return out.filter((h) => { const a = h.baslik.toLocaleLowerCase('tr-TR').slice(0, 60); if (gor.has(a) || SPOR.test(h.baslik)) return false; gor.add(a); return !h.ts || h.ts >= sinir; })
    .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 60);
}

async function fiyatlar() {
  const out = {};
  await Promise.all(EK.map(async (s) => {
    try {
      const j = JSON.parse(await al(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s.y)}?interval=60m&range=5d`));
      const r = j.chart.result[0], q = r.indicators.quote[0], bar = [];
      r.timestamp.forEach((t, i) => { if (q.close[i] != null) bar.push([t, q.open[i], q.high[i], q.low[i], q.close[i]]); });
      if (bar.length) out[s.kod] = { ad: s.ad, ond: s.ond, bar, onceki_kapanis: r.meta.chartPreviousClose ?? null, son: r.meta.regularMarketPrice ?? bar[bar.length - 1][4] };
    } catch (e) { console.error('Fiyat alınamadı:', s.y, e.message || e); }
  }));
  return out;
}

(async () => {
  const dosya = path.join(VERI, 'ekran.json');
  let eski = {}; try { eski = JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch (e) { /* ilk çalıştırma */ }
  const [h, f] = await Promise.all([haberler().catch(() => []), fiyatlar().catch(() => ({}))]);
  const yeni = { guncelleme: new Date().toISOString(), haberler: h.length ? h : (eski.haberler || []), fiyatlar: { ...(eski.fiyatlar || {}), ...f } };
  fs.mkdirSync(VERI, { recursive: true }); fs.writeFileSync(dosya, JSON.stringify(yeni));
  console.log(`ekran.json: ${yeni.haberler.length} haber, ${Object.keys(f).length}/${EK.length} fiyat`);
})().catch((e) => { console.error(e); process.exit(0); });
