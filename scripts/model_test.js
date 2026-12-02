'use strict';
// Aday modellerin geriye dönük sınavı. Kurallar ve parametreler kaynaklardaki standart değerlerdir; tarama yapılmaz.
// Veri ikiye ayrılır: eğitim (geliştirme) ve sınav (yalnızca bir kez bakılır). Geçme şartı baştan yazılıdır.
// Kullanım: node scripts/model_test.js [çıktı.json]
const KD = require('../islem.js');
const K = require('../data/kaldirac.json');
const fs = require('fs');

const UA = 'demo-portfoy/1.0 (+https://github.com/alicancatik/demo-portfoy)';
const SINAV_GUNLUK = Date.parse('2023-01-01T00:00:00Z'); // günlük modeller: 2016–2022 eğitim, 2023– sınav
const SINAV_SAATLIK = Date.parse('2026-04-01T00:00:00Z'); // saatlik model: ~16 ay eğitim, ~8 ay sınav
const SART = { n: 50, ortR: 0.10, se_kat: 2 }; // sınavda: en az 50 işlem, ort. R ≥ +0,10, ort. R > 2 standart hata, eğitimde de > 0

async function yahoo(sym, aralik, menzil) {
  for (const host of ['query1', 'query2']) {
    try {
      const r = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${menzil}&interval=${aralik}`, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), res = j.chart.result[0], q = res.indicators.quote[0], B = [];
      res.timestamp.forEach((t, i) => { if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((v) => v == null)) return; B.push([t * 1000, q.open[i], q.high[i], q.low[i], q.close[i]]); });
      if (B.length > 100) return B;
      throw new Error('az veri');
    } catch (e) { console.log('Uyarı:', sym, aralik, host, String(e.message).slice(0, 80)); }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  return null;
}

// Maliyet: gidiş-dönüş spread (uygulamadaki değer) + taşıma (bugünkü faizlerle, yaklaşık)
function maliyet(ins, yon, giris, gun) {
  const spread = ins.spread !== undefined ? ins.spread : (ins.spread_pct || 0) / 100 * giris;
  const tas = Math.max(0, KD.tasimaYillik(ins, yon, K.faiz)) / 100 * giris * gun / 365;
  const kaz = Math.max(0, -KD.tasimaYillik(ins, yon, K.faiz)) / 100 * giris * gun / 365; // pozitif carry gelir yazılır
  return spread + tas - kaz;
}
function kapat(ins, x, cikis, ts, sebep) {
  const gun = (ts - x.ts) / 864e5, m = maliyet(ins, x.yon, x.giris, gun);
  return { ts: x.ts, cikis_ts: ts, yon: x.yon, giris: x.giris, cikis, sebep, R: +(((cikis - x.giris) * x.yon - m) / x.birim).toFixed(3) };
}
const maxA = (a, i, n) => Math.max(...a.slice(i - n, i)), minA = (a, i, n) => Math.min(...a.slice(i - n, i));

// M1 — Turtle tarzı kırılım (günlük): 55 günlük kapanış kırılımı, stop 2N (N = ATR20), çıkış 20 günlük ters kırılım
function m1(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]), N = KD.atrAdx(h, l, c, 20).atr, T = [];
  let x = null;
  for (let i = 56; i < B.length - 1; i++) {
    if (x) {
      const b = B[i];
      if (x.yon === 1 ? b[3] <= x.stop : b[2] >= x.stop) { T.push(kapat(ins, x, x.yon === 1 ? Math.min(b[1], x.stop) : Math.max(b[1], x.stop), b[0], 'stop')); x = null; }
      else if (x.yon === 1 ? c[i] < minA(l, i, 20) : c[i] > maxA(h, i, 20)) { T.push(kapat(ins, x, B[i + 1][1], B[i + 1][0], 'ters kırılım')); x = null; continue; }
    }
    if (!x && N[i]) {
      const yon = c[i] > maxA(h, i, 55) ? 1 : c[i] < minA(l, i, 55) ? -1 : 0;
      if (yon) { const g = B[i + 1][1]; x = { ts: B[i + 1][0], yon, giris: g, stop: g - yon * 2 * N[i], birim: 2 * N[i] }; }
    }
  }
  if (x) T.push(kapat(ins, x, B.at(-1)[4], B.at(-1)[0], 'açık (son fiyat)')); // açık işlemi dışarıda bırakmak sonucu bozar
  return T;
}

// M2 — Ortalamaya dönüş (1 saatlik): ADX14 < 25 (yatay piyasa), kapanış Bollinger(20,2) dışında ve RSI14 aşırıda.
// Hedef orta bant (SMA20), stop 1,5 × ATR14, en fazla 24 saat.
function m2(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]);
  const o = KD.sma(c, 20), s = KD.stdev(c, 20), r = KD.rsi(c, 14), aa = KD.atrAdx(h, l, c, 14), T = [];
  let x = null;
  for (let i = 30; i < B.length - 1; i++) {
    if (x) {
      const b = B[i], hedef = o[i - 1];
      const stopV = x.yon === 1 ? b[3] <= x.stop : b[2] >= x.stop, hedefV = x.yon === 1 ? b[2] >= hedef : b[3] <= hedef;
      if (stopV) { T.push(kapat(ins, x, x.yon === 1 ? Math.min(b[1], x.stop) : Math.max(b[1], x.stop), b[0], 'stop')); x = null; }
      else if (hedefV) { T.push(kapat(ins, x, x.yon === 1 ? Math.max(b[1], hedef) : Math.min(b[1], hedef), b[0], 'hedef')); x = null; }
      else if (i - x.i >= 24) { T.push(kapat(ins, x, c[i], b[0], 'süre')); x = null; }
      if (x) continue;
    }
    if (o[i] == null || s[i] == null || r[i] == null || aa.adx[i] == null || aa.atr[i] == null || aa.adx[i] >= 25) continue;
    const yon = c[i] < o[i] - 2 * s[i] && r[i] < 30 ? 1 : c[i] > o[i] + 2 * s[i] && r[i] > 70 ? -1 : 0;
    if (yon) { const g = B[i + 1][1], d = 1.5 * aa.atr[i]; x = { i: i + 1, ts: B[i + 1][0], yon, giris: g, stop: g - yon * d, birim: d }; }
  }
  if (x) T.push(kapat(ins, x, B.at(-1)[4], B.at(-1)[0], 'açık (son fiyat)')); // açık işlemi dışarıda bırakmak sonucu bozar
  return T;
}

// M3 — EWMAC trend (günlük, Carver): EMA16 − EMA64 işaretine göre her zaman pozisyonda; işaret dönünce ters çevir.
// R birimi = giriş anındaki 2 × ATR20 (stop yok; yalnızca ölçek için).
function m3(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]);
  const f = KD.ema(c, 16), y = KD.ema(c, 64), N = KD.atrAdx(h, l, c, 20).atr, T = [];
  let x = null;
  for (let i = 70; i < B.length - 1; i++) {
    if (f[i] == null || y[i] == null || !N[i]) continue;
    const yon = f[i] > y[i] ? 1 : -1;
    if (x && x.yon !== yon) { T.push(kapat(ins, x, B[i + 1][1], B[i + 1][0], 'işaret döndü')); x = null; }
    if (!x) x = { ts: B[i + 1][0], yon, giris: B[i + 1][1], birim: 2 * N[i] };
  }
  if (x) T.push(kapat(ins, x, B.at(-1)[4], B.at(-1)[0], 'açık (son fiyat)')); // açık işlemi dışarıda bırakmak sonucu bozar
  return T;
}


// TradingView'in en popüler açık kaynak göstergelerinden üçü (varsayılan ayarlarıyla), 1 saatlik, her zaman pozisyonda (sinyal dönünce ters çevir).
// R birimi = giriş anındaki 2 × ATR14 (stop yok; yalnızca ölçek için).
function cevir(B, ins, yonDizi, atr) {
  const T = []; let x = null;
  for (let i = 30; i < B.length - 1; i++) {
    const yon = yonDizi[i]; if (!yon || !atr[i]) continue;
    if (x && x.yon !== yon) { T.push(kapat(ins, x, B[i + 1][1], B[i + 1][0], 'sinyal döndü')); x = null; }
    if (!x) x = { ts: B[i + 1][0], yon, giris: B[i + 1][1], birim: 2 * atr[i] };
  }
  if (x) T.push(kapat(ins, x, B.at(-1)[4], B.at(-1)[0], 'açık (son fiyat)'));
  return T;
}
// M4 — SuperTrend (ATR 10, çarpan 3)
function m4(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]), a = KD.atrAdx(h, l, c, 10).atr, a14 = KD.atrAdx(h, l, c, 14).atr;
  const yon = new Array(B.length).fill(0); let ust = null, alt = null, d = 1;
  for (let i = 1; i < B.length; i++) {
    if (!a[i]) continue; const m = (h[i] + l[i]) / 2, u = m + 3 * a[i], al = m - 3 * a[i];
    ust = ust === null || u < ust || c[i - 1] > ust ? u : ust; alt = alt === null || al > alt || c[i - 1] < alt ? al : alt;
    if (d === 1 && c[i] < alt) d = -1; else if (d === -1 && c[i] > ust) d = 1; yon[i] = d;
  }
  return cevir(B, ins, yon, a14);
}
// M5 — UT Bot Alerts (anahtar 1, ATR 10): ATR iz süren stop, fiyat stopu kesince yön değişir
function m5(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]), a = KD.atrAdx(h, l, c, 10).atr, a14 = KD.atrAdx(h, l, c, 14).atr;
  const yon = new Array(B.length).fill(0); let ts = null, d = 0;
  for (let i = 1; i < B.length; i++) {
    if (!a[i]) continue; const n = 1 * a[i];
    if (ts === null) ts = c[i] - n;
    else if (c[i] > ts && c[i - 1] > ts) ts = Math.max(ts, c[i] - n);
    else if (c[i] < ts && c[i - 1] < ts) ts = Math.min(ts, c[i] + n);
    else ts = c[i] > ts ? c[i] - n : c[i] + n;
    d = c[i] > ts ? 1 : -1; yon[i] = d;
  }
  return cevir(B, ins, yon, a14);
}
// M6 — Squeeze Momentum (LazyBear; BB 20/2, Keltner 20/1,5): sıkışma biter bitmez momentum yönünde gir, momentum işareti dönünce çık
function m6(B, ins) {
  const h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]), n = 20;
  const o = KD.sma(c, n), s = KD.stdev(c, n), tr = B.map((b, i) => (i ? Math.max(b[2] - b[3], Math.abs(b[2] - c[i - 1]), Math.abs(b[3] - c[i - 1])) : b[2] - b[3])), rng = KD.sma(tr, n), a14 = KD.atrAdx(h, l, c, 14).atr;
  const val = new Array(B.length).fill(null), sik = new Array(B.length).fill(false);
  for (let i = 2 * n; i < B.length; i++) {
    sik[i] = o[i] - 2 * s[i] > o[i] - 1.5 * rng[i] && o[i] + 2 * s[i] < o[i] + 1.5 * rng[i];
    const y = []; for (let k = i - n + 1; k <= i; k++) { const hh = Math.max(...h.slice(k - n + 1, k + 1)), ll = Math.min(...l.slice(k - n + 1, k + 1)); y.push(c[k] - ((hh + ll) / 2 + o[k]) / 2); }
    const xm = (n - 1) / 2, ym = y.reduce((p, q) => p + q, 0) / n; let num = 0, den = 0; y.forEach((v, j) => { num += (j - xm) * (v - ym); den += (j - xm) ** 2; }); val[i] = ym + (num / den) * xm; // doğrusal regresyonun son noktası
  }
  const T = []; let x = null;
  for (let i = 2 * n + 1; i < B.length - 1; i++) {
    if (val[i] == null || !a14[i]) continue;
    if (x && Math.sign(val[i]) !== x.yon) { T.push(kapat(ins, x, B[i + 1][1], B[i + 1][0], 'momentum döndü')); x = null; continue; }
    if (!x && sik[i - 1] && !sik[i] && val[i] !== 0) { const yon = Math.sign(val[i]); x = { ts: B[i + 1][0], yon, giris: B[i + 1][1], birim: 2 * a14[i] }; }
  }
  if (x) T.push(kapat(ins, x, B.at(-1)[4], B.at(-1)[0], 'açık (son fiyat)'));
  return T;
}

function ozet(T) {
  const r = T.map((t) => t.R), n = r.length; if (!n) return { n: 0 };
  const m = r.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n - 1));
  return { n, kazanma: Math.round(100 * r.filter((x) => x > 0).length / n), ortR: +m.toFixed(3), se: +(sd / Math.sqrt(n)).toFixed(3), topR: +r.reduce((a, b) => a + b, 0).toFixed(1) };
}
const gecti = (e, s) => e.n > 0 && e.ortR > 0 && s.n >= SART.n && s.ortR >= SART.ortR && s.ortR > SART.se_kat * s.se;

(async () => {
  const MODEL = [
    { kod: 'M1', ad: 'Turtle kırılımı (günlük 55/20, stop 2N)', aralik: '1d', menzil: '10y', kes: SINAV_GUNLUK, f: m1 },
    { kod: 'M2', ad: 'Bollinger + RSI ortalamaya dönüş (1 saat, ADX<25)', aralik: '60m', menzil: '2y', kes: SINAV_SAATLIK, f: m2 },
    { kod: 'M3', ad: 'EWMAC 16/64 trend (günlük, Carver)', aralik: '1d', menzil: '10y', kes: SINAV_GUNLUK, f: m3 },
    { kod: 'M4', ad: 'TradingView SuperTrend 10/3 (1 saat)', aralik: '60m', menzil: '2y', kes: SINAV_SAATLIK, f: m4 },
    { kod: 'M5', ad: 'TradingView UT Bot Alerts 1/10 (1 saat)', aralik: '60m', menzil: '2y', kes: SINAV_SAATLIK, f: m5 },
    { kod: 'M6', ad: 'TradingView Squeeze Momentum, LazyBear (1 saat)', aralik: '60m', menzil: '2y', kes: SINAV_SAATLIK, f: m6 },
  ];
  const veri = {}, out = { tarih: new Date().toISOString(), sart: SART, kesim: { gunluk: '2023-01-01', saatlik: '2026-04-01' }, modeller: [] };
  for (const ins of K.enstrumanlar) for (const a of ['1d', '60m']) {
    veri[ins.kod + a] = await yahoo(ins.yahoo, a, a === '1d' ? '10y' : '2y');
    await new Promise((ok) => setTimeout(ok, 800));
  }
  for (const M of MODEL) {
    const sonuc = { kod: M.kod, ad: M.ad, enstruman: {}, sinif: {} }, havuz = {};
    for (const ins of K.enstrumanlar) {
      const B = veri[ins.kod + M.aralik]; if (!B) { sonuc.enstruman[ins.kod] = { veri: 'yok' }; continue; }
      const T = M.f(B, ins), E = T.filter((t) => t.ts < M.kes), S = T.filter((t) => t.ts >= M.kes);
      sonuc.enstruman[ins.kod] = { veri_bas: new Date(B[0][0]).toISOString().slice(0, 10), egitim: ozet(E), sinav: ozet(S) };
      const sn = ins.tip === 'fx' ? 'Pariteler' : 'Diğer (altın, endeks, kripto)';
      for (const s of [sn, 'Hepsi']) { havuz[s] = havuz[s] || { E: [], S: [] }; havuz[s].E.push(...E); havuz[s].S.push(...S); }
    }
    for (const [s, h] of Object.entries(havuz)) { const e = ozet(h.E), t = ozet(h.S); sonuc.sinif[s] = { egitim: e, sinav: t, gecti: gecti(e, t) }; }
    out.modeller.push(sonuc);
  }
  const yol = process.argv[2] || 'model_test.json';
  fs.writeFileSync(yol, JSON.stringify(out, null, 1));
  for (const m of out.modeller) {
    console.log(`\n${m.kod} ${m.ad}`);
    for (const [s, v] of Object.entries(m.sinif)) console.log(`  ${s.padEnd(30)} eğitim n${v.egitim.n} R${v.egitim.ortR}±${v.egitim.se} | sınav n${v.sinav.n} R${v.sinav.ortR}±${v.sinav.se} kazanma %${v.sinav.kazanma} → ${v.gecti ? 'GEÇTİ' : 'kaldı'}`);
    for (const [k, v] of Object.entries(m.enstruman)) if (v.sinav) console.log(`    ${k.padEnd(7)} eğitim n${v.egitim.n} R${v.egitim.ortR} | sınav n${v.sinav.n} R${v.sinav.ortR}`);
  }
})();
