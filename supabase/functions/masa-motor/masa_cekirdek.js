'use strict';
// Masa çekirdeği: "Grok Bot / Market Structure" belgesindeki beş mikroyapı stratejisinin kâğıt (demo) uygulaması.
// Tarayıcıda (window.MS) ve Deno/Node'da (motor, test) aynı dosya çalışır. Mumlar: [ts_ms, açılış, yüksek, düşük, kapanış, vwap, hacim].
// Kurallar belgedeki kartlardan alınmıştır; her eşik bir hipotezdir, kâğıt sonuçlarıyla sınanır.
(function (kok, fab) { const m = fab(); if (typeof module === 'object' && module && module.exports) module.exports = m; if (kok) kok.MS = m; })(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // ---------- Masa (bölüm 11 ve 26) ----------
  const MASA = {
    ad: 'Mikroyapı masası', hesap_tl: 5000, mod: 'kâğıt',
    kol_pay: 0.20,        // her kola başlangıçta %20 (1.000 TL)
    isi: 0.03,            // açık işlemlerin toplam modellenen riski ≤ masanın %3'ü
    gunluk_stop: 0.02,    // günlük %2 zararda yeni giriş yok (sonraki UTC gününe kadar)
    kol_stop: 0.06,       // kol, kendi zirvesinden %6 düşerse durur (incelemeye kadar)
    masa_stop: 0.10,      // masa, zirvesinden %10 düşerse her şey durur (sahip onayıyla açılır)
    kaldirac: 2,          // brüt nominal ≤ 2 × masa değeri
    tick: { BTC: 0.1, ETH: 0.01 },
    // Maliyet: nominalin oranı, gidiş-dönüş. Yönlü işlemler sürekli vadeli (perp) varsayılır: limit giriş %0,02 + piyasa çıkışı %0,05 + kayma %0,03.
    masraf_yon: 0.0010,
    // Baz: spot limit %0,25×2 + perp limit %0,02×2 + kayma %0,05 (bir bacağın nominaline göre)
    masraf_baz: 0.0059,
    veri_yasi_dk: 12,     // gerekli veri bundan eskiyse "bayat" rejim
    yayilma_max: 0.0008,  // spot alış-satış farkı > %0,08 ise ince defter
  };
  const ENS = ['BTC', 'ETH'];
  // ---------- Kollar (bölüm 8–10) ----------
  const KOL = {
    range: { ad: 'Range Trap', cerceve: '15 dk', risk: 0.0040, max_acik: 2, bar_dk: 15, aralik_bar: 24, sure_bar: 8, soru: 'Aralık içine dönüş sürüyor mu?' },
    vwap:  { ad: 'VWAP Reclaim', cerceve: '5 dk', risk: 0.0035, max_acik_ens: 1, bar_dk: 5, hedef_r: 1.5, sure_bar: 12, soru: 'İşaretli akış geri alımı teyit ediyor mu?' },
    basis: { ad: 'Basis Clip', cerceve: '1 sa', risk: 0.0030, max_acik: 1, bant: 0.0005, stop_genisleme: 0.005, max_saat: 168, soru: 'Yakınsama iki bacağın maliyetini karşılıyor mu?' },
    pair:  { ad: 'Pair Spread', cerceve: '1 sa', risk: 0.0030, max_acik: 1, giris_z: 2, cikis_z: 0.5, stop_z: 3, sure_bar: 24, egitim_bar: 720, soru: 'Artık ortalamaya dönüyor mu?' },
    flush: { ad: 'Flush Recovery', cerceve: '1 dk', risk: 0.0025, max_acik: 1, soru: 'Zorunlu akıştan sonra derinlik geri geliyor mu?', kapali: 'likidasyon verisi yok (ücretsiz ve sıralı bir likidasyon akışı bulunamadı)' },
  };
  // Rejim anahtar tablosu (bölüm 12): 1 = açık, 0.5 = yarım risk, 0 = kapalı
  const ANAHTAR = {
    'dengeli': { range: 1, vwap: 0.5, basis: 1, pair: 1, flush: 0 },
    'yönlü':   { range: 0, vwap: 1, basis: 1, pair: 0.5, flush: 0 },
    'kopuk':   { range: 0, vwap: 0, basis: 0.5, pair: 0, flush: 0.5 },
    'bayat':   { range: 0, vwap: 0, basis: 0, pair: 0, flush: 0 },
  };
  const AGIRLIK = { 'dengeli': 0, 'yönlü': 1, 'kopuk': 2, 'bayat': 3 };
  const kotu = (a, b) => (AGIRLIK[a] >= AGIRLIK[b] ? a : b);

  // ---------- Göstergeler ----------
  function atr(B, n = 14) { const o = new Array(B.length).fill(null); let s = 0; for (let i = 1; i < B.length; i++) { const tr = Math.max(B[i][2] - B[i][3], Math.abs(B[i][2] - B[i - 1][4]), Math.abs(B[i][3] - B[i - 1][4])); if (i <= n) { s += tr; if (i === n) o[i] = s / n; } else o[i] = (o[i - 1] * (n - 1) + tr) / n; } return o; }
  const medyan = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
  // Verimlilik oranı: net hareket / toplam yol (1 = düz trend, 0 = gidip gelme)
  function verim(B, n = 24) { const s = B.slice(-n - 1); if (s.length < n + 1) return null; let yol = 0; for (let i = 1; i < s.length; i++) yol += Math.abs(s[i][4] - s[i - 1][4]); return yol ? Math.abs(s[s.length - 1][4] - s[0][4]) / yol : 0; }

  // ---------- Rejim (bölüm 12): 15 dk mumlar ve spot defter ----------
  function rejim(B15, yayilma, yasDk) {
    if (yasDk == null || yasDk > MASA.veri_yasi_dk || B15.length < 120) return { durum: 'bayat', neden: `veri ${yasDk == null ? 'yok' : Math.round(yasDk) + ' dk eski'}` };
    const A = atr(B15), i = B15.length - 1, a = A[i], fiyat = B15[i][4];
    const gecmis = A.slice(-96 - 1, -1).filter((x) => x != null), med = medyan(gecmis);
    const er = verim(B15, 24);
    if (yayilma != null && yayilma > MASA.yayilma_max) return { durum: 'kopuk', neden: `alış-satış farkı %${(yayilma * 100).toFixed(3)}`, er, atr_pct: a / fiyat };
    if (med && a > 2.5 * med) return { durum: 'kopuk', neden: `oynaklık 24 saatlik medyanın ${(a / med).toFixed(1)} katı`, er, atr_pct: a / fiyat };
    if (er != null && er > 0.4) return { durum: 'yönlü', neden: `son 6 saat verim oranı ${er.toFixed(2)} (tek yönlü)`, er, atr_pct: a / fiyat };
    return { durum: 'dengeli', neden: `verim oranı ${er == null ? '—' : er.toFixed(2)}, oynaklık normal`, er, atr_pct: a / fiyat };
  }

  // ---------- Sinyaller: her biri son KAPANMIŞ mumda değerlendirilir ----------
  // Bot 1 · Range Trap: önceki 24 mumun aralığı dondurulur; dibin altına süpürüp içeride kapanan mum = alış (tepe için ayna = satış).
  function rangeSinyal(B, ens) {
    const K = KOL.range, i = B.length - 1; if (i < K.aralik_bar + 1) return null;
    const onceki = B.slice(i - K.aralik_bar, i), yuk = Math.max(...onceki.map((b) => b[2])), dus = Math.min(...onceki.map((b) => b[3])), b = B[i], orta = (yuk + dus) / 2, t = MASA.tick[ens];
    if (b[3] < dus && b[4] > dus && b[4] < orta) return { yon: 1, giris: b[4], stop: b[3] - t, hedef: orta, aralik: [dus, yuk], neden: `24 mumluk aralığın dibi (${fmt(dus)}) ${fmt(b[3])}'e süpürüldü, mum içeride kapandı; hedef aralık ortası` };
    if (b[2] > yuk && b[4] < yuk && b[4] > orta) return { yon: -1, giris: b[4], stop: b[2] + t, hedef: orta, aralik: [dus, yuk], neden: `24 mumluk aralığın tepesi (${fmt(yuk)}) ${fmt(b[2])}'e süpürüldü, mum içeride kapandı; hedef aralık ortası` };
    return null;
  }
  // Oturum VWAP'ı: 00:00 UTC'den itibaren (mum vwap × hacim) / hacim
  function oturumVwap(B) {
    const o = new Array(B.length).fill(null); let pv = 0, v = 0, gun = null;
    for (let i = 0; i < B.length; i++) { const g = Math.floor(B[i][0] / 864e5); if (g !== gun) { gun = g; pv = 0; v = 0; } const fiyat = B[i][5] > 0 ? B[i][5] : (B[i][2] + B[i][3] + B[i][4]) / 3; pv += fiyat * B[i][6]; v += B[i][6]; o[i] = v > 0 ? pv / v : B[i][4]; }
    return o;
  }
  // Bot 2 · VWAP Reclaim: iki kapanış VWAP altında, ardından pozitif işaretli akışla VWAP üstünde kapanış = alış (yalnız alış; belgede ayna yok).
  function vwapSinyal(B, akis) {
    const i = B.length - 1; if (i < 3) return null;
    const V = oturumVwap(B), g = (k) => Math.floor(B[k][0] / 864e5);
    if (g(i) !== g(i - 2)) return null; // VWAP sıfırlandı, dizi aynı oturumda olmalı
    if (!(B[i - 2][4] < V[i - 2] && B[i - 1][4] < V[i - 1] && B[i][4] > V[i])) return null;
    const dip = Math.min(B[i - 2][3], B[i - 1][3], B[i][3]), giris = B[i][4], risk = giris - dip;
    const kurulum = { yon: 1, giris, stop: dip, hedef: giris + KOL.vwap.hedef_r * risk, vwap: V[i], akis };
    if (risk <= 0) return null;
    if (akis == null) return { ...kurulum, engel: ['akış bilinmiyor (son mumun işlemleri tam alınamadı)'], neden: 'VWAP geri alındı ama işaretli akış ölçülemedi' };
    if (akis <= 0) return { ...kurulum, engel: [`işaretli akış negatif (%${(akis * 100).toFixed(0)})`], neden: 'VWAP geri alındı, akış teyit etmedi' };
    return { ...kurulum, neden: `iki kapanış VWAP (${fmt(V[i])}) altında, ardından üstünde kapanış; alıcı ağırlıklı akış %${(akis * 100).toFixed(0)}` };
  }
  // İşaretli akış: (agresif alış − agresif satış) / toplam hacim. Kraken işlemleri: [fiyat, hacim, zaman_sn, 'b'|'s', ...] — 'b' alıcı tarafından başlatılan.
  function isaretliAkis(islemler, bas, bit) {
    let al = 0, sat = 0; for (const t of islemler) { const z = +t[2] * 1000; if (z < bas || z >= bit) continue; if (t[3] === 'b') al += +t[1]; else sat += +t[1]; }
    return al + sat > 0 ? (al - sat) / (al + sat) : null;
  }
  // Bot 3 · Basis Clip: spot al + perp sat; net baz (perp alış − spot satış) maliyet eşiğinin üstündeyse.
  function basisSinyal(spot, perp) {
    if (!spot || !perp) return null;
    const baz = (perp.bid - spot.ask) / spot.ask, net = baz - MASA.masraf_baz;
    const r = { baz, net, fonlama_saat: perp.fonlama };
    if (net <= KOL.basis.bant) return { ...r, giris: false, neden: `baz %${(baz * 100).toFixed(3)}, maliyet eşiği %${(MASA.masraf_baz * 100).toFixed(2)}` };
    if (perp.fonlama < 0) return { ...r, giris: false, neden: 'baz yeterli ama fonlama negatif (kısa bacak öder)' };
    return { ...r, giris: true, neden: `perp spotun %${(baz * 100).toFixed(3)} üstünde; maliyet sonrası %${(net * 100).toFixed(3)} yakınsama payı, fonlama kısa bacağa ödüyor` };
  }
  // Bot 4 · Pair Spread: log(ETH) = a + β·log(BTC) + artık. Eğitim (720 saat) haftada bir dondurulur.
  function ciftEgit(Be, Bb) {
    const m = new Map(Bb.map((b) => [b[0], b[4]])), x = [], y = [];
    for (const b of Be) if (m.has(b[0])) { x.push(Math.log(m.get(b[0]))); y.push(Math.log(b[4])); }
    const n = x.length; if (n < 200) return null;
    const ols = (xs, ys) => { const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length; let sxy = 0, sxx = 0; for (let k = 0; k < xs.length; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; } const b = sxy / sxx; return { b, a: my - b * mx }; };
    const T = ols(x, y), h = n >> 1, b1 = ols(x.slice(0, h), y.slice(0, h)).b, b2 = ols(x.slice(h), y.slice(h)).b;
    const art = x.map((v, k) => y[k] - T.a - T.b * v), mu = art.reduce((s, v) => s + v, 0) / n, sd = Math.sqrt(art.reduce((s, v) => s + (v - mu) ** 2, 0) / (n - 1));
    const fark = Math.abs(b1 - b2) / Math.max(Math.abs(T.b), 1e-9);
    return { a: T.a, beta: T.b, mu, sd, n, beta_yarilar: [+b1.toFixed(3), +b2.toFixed(3)], stabil: fark < 0.3, kararsizlik: +fark.toFixed(2) };
  }
  const ciftZ = (E, eth, btc) => (Math.log(eth) - E.a - E.beta * Math.log(btc) - E.mu) / E.sd;

  // ---------- Büyüklük ----------
  // Yönlü: stop'ta (masraf dahil) risk_tl kaybedilecek nominal
  function yonBuyukluk(riskTl, giris, stop) { const mesafe = Math.abs(giris - stop) / giris + MASA.masraf_yon; return { nominal_tl: riskTl / mesafe, mesafe }; }
  // Baz: bazın stop_genisleme kadar açılması + maliyet = risk_tl
  const bazBuyukluk = (riskTl) => ({ nominal_tl: riskTl / (KOL.basis.stop_genisleme + MASA.masraf_baz) });
  // Çift: artık 1 sd (z 2→3) kötüleşirse + iki bacak masrafı = risk_tl; ETH bacağı nominali (BTC bacağı β katı)
  const ciftBuyukluk = (riskTl, E) => ({ nominal_tl: riskTl / (E.sd * (KOL.pair.stop_z - KOL.pair.giris_z) + MASA.masraf_yon * (1 + Math.abs(E.beta))) });

  // ---------- Sonuç: yönlü işlem, açılıştan sonraki mumlarla (aynı mumda stop ve hedef görülürse stop) ----------
  function yonSonuc(B, x, cikisFn) {
    const bar = x.bar_dk * 60000;
    let n = 0;
    for (let k = 0; k < B.length; k++) {
      const b = B[k]; if (b[0] < x.acilis_bar_ts + bar) continue; n++;
      const stopV = x.yon === 1 ? b[3] <= x.stop : b[2] >= x.stop, hedefV = x.hedef != null && (x.yon === 1 ? b[2] >= x.hedef : b[3] <= x.hedef);
      if (stopV) return kapat(x, x.stop, b[0] + bar, 'stop');
      if (hedefV) return kapat(x, x.hedef, b[0] + bar, 'hedef');
      const ek = cikisFn && cikisFn(B, k); if (ek) return kapat(x, b[4], b[0] + bar, ek);
      if (n >= x.sure_bar) return kapat(x, b[4], b[0] + bar, 'süre');
    }
    return null;
  }
  function kapat(x, fiyat, ts, sebep) {
    const brut = (fiyat - x.giris) / x.giris * x.yon, net = brut - MASA.masraf_yon;
    return { cikis: fiyat, cikis_ts: ts, sebep, brut_tl: +(brut * x.nominal_tl).toFixed(2), masraf_tl: +(MASA.masraf_yon * x.nominal_tl).toFixed(2), fonlama_tl: 0, net_tl: +(net * x.nominal_tl).toFixed(2), r: +((net * x.nominal_tl) / x.risk_tl).toFixed(2) };
  }
  // Anlık (henüz kapanmamış) K/Z
  function anlik(x, fiyat) { const brut = (fiyat - x.giris) / x.giris * x.yon; return +((brut - MASA.masraf_yon) * x.nominal_tl).toFixed(2); }

  // ---------- Masa muhasebesi ----------
  const UTC_GUN = (ms) => new Date(ms).toISOString().slice(0, 10);
  function hesap(L, simdi = Date.now()) {
    const isl = L.filter((x) => x.tur === 'islem'), kap = isl.filter((x) => x.durum === 'kapali').sort((a, b) => a.cikis_ts - b.cikis_ts), acik = isl.filter((x) => x.durum === 'acik');
    const bas = MASA.hesap_tl, kolBas = bas * MASA.kol_pay;
    let deger = bas, zirve = bas; const kol = {}; for (const k of Object.keys(KOL)) kol[k] = { deger: kolBas, zirve: kolBas, net: 0, n: 0, kazanc: 0, R: 0 };
    for (const t of kap) { deger += t.net_tl; zirve = Math.max(zirve, deger); const k = kol[t.kol]; if (k) { k.deger += t.net_tl; k.zirve = Math.max(k.zirve, k.deger); k.net += t.net_tl; k.n++; k.R += t.r || 0; if (t.net_tl > 0) k.kazanc++; } }
    const bugun = UTC_GUN(simdi), gunNet = kap.filter((t) => UTC_GUN(t.cikis_ts) === bugun).reduce((s, t) => s + t.net_tl, 0);
    const isi = acik.reduce((s, t) => s + (t.risk_tl || 0), 0), nominal = acik.reduce((s, t) => s + (t.nominal_tl || 0) * (t.kol === 'pair' ? 1 + Math.abs(t.beta || 1) : t.kol === 'basis' ? 2 : 1), 0);
    return { deger, zirve, dd: (zirve - deger) / zirve, gunNet, isi, nominal, kol, acik, kap };
  }
  // Yeni giriş izni: masa/kol durakları, ısı, kaldıraç
  function girisIzni(H, kolKod, riskTl, nominalTl, durum) {
    const e = [];
    if (durum?.masa_durdu) e.push('masa durağı (%10): sahip onayı gerekli');
    if (durum?.kollar?.[kolKod]?.durdu) e.push(`kol durdu: ${durum.kollar[kolKod].neden}`);
    if (H.gunNet <= -MASA.gunluk_stop * H.deger) e.push(`günlük zarar durağı (%${MASA.gunluk_stop * 100})`);
    if (H.isi + riskTl > MASA.isi * H.deger) e.push(`ısı sınırı: açık risk ${Math.round(H.isi)} + ${Math.round(riskTl)} > ${Math.round(MASA.isi * H.deger)} TL`);
    if (H.nominal + nominalTl > MASA.kaldirac * H.deger) e.push(`kaldıraç sınırı (${MASA.kaldirac}×)`);
    return e;
  }
  const fmt = (v) => (v == null ? '—' : v >= 100 ? v.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : v.toLocaleString('tr-TR', { maximumFractionDigits: 2 }));

  return { MASA, ENS, KOL, ANAHTAR, kotu, atr, verim, rejim, rangeSinyal, oturumVwap, vwapSinyal, isaretliAkis, basisSinyal, ciftEgit, ciftZ, yonBuyukluk, bazBuyukluk, ciftBuyukluk, yonSonuc, kapat, anlik, hesap, girisIzni, UTC_GUN, fmt };
});
