'use strict';
// Scalp taraması: mevcut scalp giriş kuralları (scalp_cekirdek.js) Yahoo'nun son ~29 günlük 1 dakikalık verisinde,
// iki çıkış yönetimiyle (sabit 1,5R / iz süren stop). İlk 2/3 seçim, son 1/3 sınav. Geçme şartı önceden yazılı.
// Kullanım (GitHub Actions'ta): node scripts/scalp_tarama.js scalp_tarama.json
const SC = require('../scalp_cekirdek.js');
const fs = require('fs');
const UA = 'demo-portfoy/1.0 (+https://github.com/alicancatik/demo-portfoy)';
const SART = { n: 50, ortR: 0.10, se_kat: 2 };

// masraf: gidiş-dönüş, baz puan (fiyatın on binde biri) — tipik CFD spread + kayma
const ADAY = [
  // endeks vadelileri / nakit endeksler
  ['ES=F', 'S&P 500', 1], ['NQ=F', 'Nasdaq 100', 1], ['YM=F', 'Dow Jones', 1], ['RTY=F', 'Russell 2000', 1.5], ['^GDAXI', 'DAX', 1], ['^FTSE', 'FTSE 100', 1.5],
  // emtia
  ['GC=F', 'Altın (vadeli)', 1], ['SI=F', 'Gümüş', 6], ['CL=F', 'Ham petrol', 5], ['NG=F', 'Doğal gaz', 15], ['HG=F', 'Bakır', 6],
  // Kraken'de bulunmayan pariteler
  ['USDJPY=X', 'USD/JPY', 1.5], ['EURJPY=X', 'EUR/JPY', 2], ['GBPJPY=X', 'GBP/JPY', 2.5], ['AUDJPY=X', 'AUD/JPY', 2.5], ['NZDUSD=X', 'NZD/USD', 2.5], ['EURAUD=X', 'EUR/AUD', 2.5],
  // ABD hisseleri (CFD ile açığa satılabilir)
  ['AAPL', 'Apple', 6], ['MSFT', 'Microsoft', 6], ['NVDA', 'Nvidia', 6], ['TSLA', 'Tesla', 6], ['AMZN', 'Amazon', 6], ['META', 'Meta', 6], ['GOOGL', 'Alphabet', 6], ['AMD', 'AMD', 6],
];

async function yahoo1m(sym) {
  const B = new Map(), simdi = Math.floor(Date.now() / 1000);
  for (let k = 4; k >= 0; k--) {
    const p2 = simdi - k * 6 * 86400, p1 = Math.max(p2 - 6 * 86400, simdi - 29 * 86400); if (p1 >= p2) continue;
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&period1=${p1}&period2=${p2}`, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), res = j.chart.result[0], q = res.indicators.quote[0];
      (res.timestamp || []).forEach((t, i) => { if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((v) => v == null)) return; B.set(t * 1000, [t * 1000, q.open[i], q.high[i], q.low[i], q.close[i]]); });
    } catch (e) { console.log('Uyarı:', sym, String(e.message).slice(0, 80)); }
    await new Promise((ok) => setTimeout(ok, 700));
  }
  return [...B.values()].sort((a, b) => a[0] - b[0]);
}
function topla(B, ms) { const m = new Map(); for (const b of B) { const k = Math.floor(b[0] / ms) * ms; const o = m.get(k); if (!o) m.set(k, [k, b[1], b[2], b[3], b[4]]); else { o[2] = Math.max(o[2], b[2]); o[3] = Math.min(o[3], b[3]); o[4] = b[4]; } } return [...m.values()].sort((a, b) => a[0] - b[0]); }
function doldur(B) { const D = []; for (const b of B) { const p = D.at(-1); if (p && b[0] - p[0] > 60000 && b[0] - p[0] <= 30 * 60000) for (let t = p[0] + 60000; t < b[0]; t += 60000) D.push([t, p[4], p[4], p[4], p[4]]); D.push(b); } return D; }

function ayarla(sym, bp, B) {
  const fiyat = B[Math.floor(B.length / 2)][4], jpy = sym.endsWith('JPY=X'), fx = sym.endsWith('=X');
  const A = SC.ayar('EURUSD');
  if (jpy) return { ...A, kod: sym, pip: 0.01, masraf_pip: bp * fiyat * 0.01 }; // bp → pip: bp × fiyat × 0,0001 / 0,01
  if (fx) return { ...A, kod: sym, pip: 0.0001, masraf_pip: bp * fiyat }; // 1 bp = fiyat × 0,0001; pip cinsinden bp × fiyat
  // diğerleri: 1 "pip" = fiyatın 1 baz puanı; eşikler EUR/USD'deki baz puan karşılıklarıyla
  const hisse = !/[=^]/.test(sym);
  return { ...A, kod: sym, pip: fiyat * 1e-4, masraf_pip: bp, seanslar: hisse ? [['17:30', '22:30', 'ABD seansı']] : A.seanslar };
}
const YON = { V0: { ad: 'Sabit hedef 1,5R', tp: 1.5, sure: 30 }, V4: { ad: 'İz süren stop', iz: 1, sure: 60 } };
function yonet(B, e, Y, A) {
  const d = e.yon, s = e.s, c = A.masraf_pip * A.pip; let stop = e.g - d * s, kar = 0, kalan = 1, uc = e.g; const bit = e.ts + Y.sure * 60000;
  for (let k = e.i; k < B.length; k++) {
    const b = B[k], ileri = (f) => (f - e.g) * d;
    if (d === 1 ? b[3] <= stop : b[2] >= stop) { kar += ileri(stop); kalan = 0; break; }
    if (Y.tp && ileri(d === 1 ? b[2] : b[3]) >= Y.tp * s) { kar += Y.tp * s; kalan = 0; break; }
    if (Y.iz) { uc = d === 1 ? Math.max(uc, b[2]) : Math.min(uc, b[3]); const y = uc - d * s; stop = d === 1 ? Math.max(stop, y) : Math.min(stop, y); }
    if (b[0] + 60000 >= bit || (B[k + 1] && B[k + 1][0] - b[0] > 30 * 60000)) { kar += ileri(b[4]); kalan = 0; break; } // seans kapanırsa çık
  }
  return kalan ? null : (kar - c) / (s + c);
}
function ozet(r) { const n = r.length; if (!n) return { n: 0 }; const m = r.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n - 1)); return { n, kazanma: Math.round(100 * r.filter((x) => x > 0).length / n), ortR: +m.toFixed(3), se: +(sd / Math.sqrt(n)).toFixed(3) }; }

(async () => {
  const out = { tarih: new Date().toISOString(), sart: SART, sonuc: [] };
  for (const [sym, ad, bp] of ADAY) {
    const ham = await yahoo1m(sym); if (ham.length < 3000) { out.sonuc.push({ sym, ad, hata: `veri az (${ham.length})` }); continue; }
    const B = doldur(ham), A = ayarla(sym, bp, B), P = A.pip;
    const B15 = topla(B, 900000), c15 = B15.map((b) => b[4]), h15 = SC.ema(c15, A.ema_hizli), y15 = SC.ema(c15, A.ema_yavas), G = SC.gosterge(B, A);
    const giris = []; let j = -1;
    for (let i = 30; i < B.length - 1; i++) {
      const kap = B[i][0] + 60000; while (j + 1 < B15.length && B15[j + 1][0] + 900000 <= kap) j++;
      if (j < A.ema_yavas + 5 || y15[j] == null || B[i + 1][0] - B[i][0] > 60000) continue;
      const yon = h15[j] > y15[j] && c15[j] > y15[j] ? 1 : h15[j] < y15[j] && c15[j] < y15[j] ? -1 : 0; if (!yon) continue;
      const x = SC.degerlendir(B, i, G, { yon, neden: '' }, [], A); if (!x || !x.gecerli) continue;
      if (giris.length && kap - giris.at(-1).ts < 5 * 60000) continue;
      giris.push({ i: i + 1, ts: kap, yon: x.yon, g: x.giris, s: x.stop_pip * P });
    }
    const kes = B[Math.floor(B.length * 2 / 3)][0], s = { sym, ad, bp, gun: +((B.at(-1)[0] - B[0][0]) / 864e5).toFixed(0), giris: giris.length, yonetim: {} };
    for (const [k, Y] of Object.entries(YON)) { const E = [], S = []; for (const e of giris) { const r = yonet(B, e, Y, A); if (r != null) (e.ts < kes ? E : S).push(r); } s.yonetim[k] = { egitim: ozet(E), sinav: ozet(S) }; }
    const sec = s.yonetim.V4.egitim.ortR > s.yonetim.V0.egitim.ortR ? 'V4' : 'V0', e = s.yonetim[sec].egitim, t = s.yonetim[sec].sinav;
    Object.assign(s, { secilen: sec, gecti: e.ortR > 0 && t.n >= SART.n && t.ortR >= SART.ortR && t.ortR > SART.se_kat * t.se });
    out.sonuc.push(s);
    const f = (o) => (o.n ? `n${o.n} R${o.ortR >= 0 ? '+' : ''}${o.ortR}±${o.se}` : 'n0');
    console.log(`${ad.padEnd(16)} ${s.gun}g ${String(giris.length).padStart(4)} giriş | V0 eğt ${f(s.yonetim.V0.egitim)} sın ${f(s.yonetim.V0.sinav)} | V4 eğt ${f(s.yonetim.V4.egitim)} sın ${f(s.yonetim.V4.sinav)} | seçilen ${sec} → ${s.gecti ? 'GEÇTİ' : 'kaldı'}`);
  }
  fs.writeFileSync(process.argv[2] || 'scalp_tarama.json', JSON.stringify(out, null, 1));
})();
