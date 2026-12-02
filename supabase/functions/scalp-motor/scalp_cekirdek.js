'use strict';
// Scalp çekirdeği (EUR/USD): göstergeler, sinyal, risk ve sonuç. Hem tarayıcıda (window.SC) hem Node'da (test) çalışır.
// Mumlar: [ts_ms, open, high, low, close] (orta fiyat). Hesaplar yalnız kapanmış mumlarla yapılır.
(function (kok, fab) { const m = fab(); if (typeof module === 'object' && module && module.exports) module.exports = m; if (kok) kok.SC = m; })(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const PIP = 0.0001;
  const AYAR = {
    kod: 'EURUSD', ad: 'EUR/USD', pip: PIP, ond: 5, lot_birim: 100000, pip_ad: 'pip',
    dokun_pip: 0.2,         // EMA20'ye "değdi" sayılan pay
    masraf_pip: 1.5,        // gidiş-dönüş: spread ~1 pip + komisyon/kayma ~0,5 pip
    risk_tl: 10,            // işlem başı risk (masraf dahil stop'ta kaybedilecek tutar)
    hesap_tl: 1000,
    stop_atr: 1.2, stop_min_pip: 6, hedef_r: 1.5, sure_dk: 30,
    ema_giris: 20, rsi_n: 7, rsi_alt: 30, rsi_ust: 70, rsi_geri_bak: 5, atr_n: 14, atr_min_pip: 0.8,
    ema_hizli: 50, ema_yavas: 200,
    yuv_pip: 50,            // yuvarlak sayı adımı (pip): FX 00/50 seviyeleri — Osler (2003) emir kümelenmesi; şimdilik yalnızca etiket
    seanslar: [['10:00', '13:00', 'Londra açılışı'], ['15:30', '18:30', 'Londra–New York']], // Türkiye saati
    haber_dk: 30, haber_ulke: ['ABD', 'AB', 'Almanya', 'Euro Bölgesi', 'Fransa'],
    gunluk_islem: 10, gunluk_kayip_seri: 3, gunluk_zarar_tl: 30, bekleme_dk: 5,
  };
  // Enstrümana özgü değerler. BTC/USD'de "pip" 1 dolardır; masraf CFD spread + komisyon (~%0,03).
  const ENS = {
    EURUSD: {},
    GBPUSD: { kod: 'GBPUSD', ad: 'GBP/USD', masraf_pip: 1.8, haber_ulke: ['ABD', 'İngiltere'] },
    AUDUSD: { kod: 'AUDUSD', ad: 'AUD/USD', masraf_pip: 1.6, haber_ulke: ['ABD', 'Avustralya', 'Çin'] },
    USDCAD: { kod: 'USDCAD', ad: 'USD/CAD', ters: true, masraf_pip: 1.8, haber_ulke: ['ABD', 'Kanada'] }, // kâr/zarar CAD cinsinden: fiyata bölünür
    XAUUSD: { kod: 'XAUUSD', ad: 'Altın (XAU/USD)', iz: true, sure_dk: 60, pip: 0.1, ond: 2, lot_birim: 100, pip_ad: 'pip ($0,1)', dokun_pip: 1, yuv_pip: 100, masraf_pip: 4, stop_min_pip: 16, atr_min_pip: 5, haber_ulke: ['ABD'] },
    ETHUSD: { kod: 'ETHUSD', ad: 'ETH/USD', pip: 0.1, ond: 2, lot_birim: 1, pip_ad: 'pip ($0,1)', dokun_pip: 1.5, yuv_pip: 500, masraf_pip: 8, stop_min_pip: 32, atr_min_pip: 6, haber_ulke: ['ABD'] },
    BTCUSD: { kod: 'BTCUSD', ad: 'BTC/USD', pip: 1, ond: 0, lot_birim: 1, pip_ad: '$', dokun_pip: 3, yuv_pip: 1000, masraf_pip: 20, stop_min_pip: 80, atr_min_pip: 15, haber_ulke: ['ABD'] },
  };
  // Otomatik işlem yalnız bu enstrümanlarda (2 Aralık 2026: geçmiş testte yalnız altın, iz süren stopla, artıda kaldı). Diğerlerinde sinyal kaydı sürer.
  const OTO = ['XAUUSD'];
  const ayar = (kod) => ({ ...AYAR, ...(ENS[kod || 'EURUSD'] || {}) });

  function ema(c, n) { const k = 2 / (n + 1), o = new Array(c.length).fill(null); let e = null; for (let i = 0; i < c.length; i++) { if (i < n - 1) continue; if (e === null) { e = c.slice(0, n).reduce((a, b) => a + b, 0) / n; } else e = c[i] * k + e * (1 - k); o[i] = e; } return o; }
  function rsi(c, n) { const o = new Array(c.length).fill(null); let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } continue; } g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
  function atr(B, n) { const o = new Array(B.length).fill(null); let a = null; for (let i = 1; i < B.length; i++) { const tr = Math.max(B[i][2] - B[i][3], Math.abs(B[i][2] - B[i - 1][4]), Math.abs(B[i][3] - B[i - 1][4])); if (i < n) { a = (a || 0) + tr; if (i === n - 1) a /= n - 1; continue; } a = a === null ? tr : (a * (n - 1) + tr) / n; o[i] = a; } return o; }

  const trSaat = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(11, 16); // Türkiye UTC+3, yaz saati yok
  const trGun = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
  function seans(ms, A = AYAR) { const s = trSaat(ms), g = new Date(ms + 3 * 3600e3).getUTCDay(); if (g === 0 || g === 6) return null; for (const [a, b, ad] of A.seanslar) if (s >= a && s < b) return ad; return null; }
  function haberYakin(ms, takvim, A = AYAR) {
    for (const t of takvim || []) {
      if ((t.onem || 0) < 2 || !A.haber_ulke.includes(t.ulke) || !t.saat) continue;
      const tm = Date.parse(`${t.tarih}T${t.saat}:00+03:00`); if (Math.abs(tm - ms) <= A.haber_dk * 60000) return t;
    }
    return null;
  }
  function yon15(B15, A = AYAR) { // B15: kapanmış 15 dk mumlar
    if (!B15 || B15.length < A.ema_yavas + 5) return { yon: 0, neden: '15 dk verisi yetersiz' };
    const c = B15.map((b) => b[4]), h = ema(c, A.ema_hizli), y = ema(c, A.ema_yavas), i = c.length - 1;
    if (h[i] > y[i] && c[i] > y[i]) return { yon: 1, neden: '15 dk: EMA50 > EMA200, fiyat üstte', h: h[i], y: y[i] };
    if (h[i] < y[i] && c[i] < y[i]) return { yon: -1, neden: '15 dk: EMA50 < EMA200, fiyat altta', h: h[i], y: y[i] };
    return { yon: 0, neden: '15 dk: trend yok (EMA\'lar ve fiyat çelişiyor)', h: h[i], y: y[i] };
  }
  function gosterge(B, A = AYAR) { const c = B.map((b) => b[4]); return { e20: ema(c, A.ema_giris), r: rsi(c, A.rsi_n), a: atr(B, A.atr_n) }; }

  // Son kapanmış mum (i) için kurulum var mı? Filtrelerin hepsi sonuçta raporlanır; sinyal yalnız hepsi geçerse.
  function degerlendir(B, i, G, yon, takvim, A = AYAR) {
    const b = B[i], e = G.e20[i], r = G.r[i], a = G.a[i]; if (e == null || r == null || a == null) return null;
    const P = A.pip, ms = b[0] + 60000, sns = seans(ms, A), haber = haberYakin(ms, takvim, A), atrPip = a / P;
    const enDusuk = Math.min(...B.slice(i - 2, i + 1).map((x) => x[3])), enYuksek = Math.max(...B.slice(i - 2, i + 1).map((x) => x[2]));
    const rGecmis = G.r.slice(i - A.rsi_geri_bak, i).filter((x) => x != null);
    const L = yon.yon === 1 && enDusuk <= e + A.dokun_pip * P && Math.min(...rGecmis) < A.rsi_alt && r >= A.rsi_alt && b[4] > B[i - 1][4] && b[4] > e;
    const S = yon.yon === -1 && enYuksek >= e - A.dokun_pip * P && Math.max(...rGecmis) > A.rsi_ust && r <= A.rsi_ust && b[4] < B[i - 1][4] && b[4] < e;
    if (!L && !S) return null;
    const engel = [];
    if (!sns) engel.push('seans dışı'); if (haber) engel.push(`haber: ${haber.baslik}`); if (atrPip < A.atr_min_pip) engel.push(`volatilite düşük (ATR ${atrPip.toFixed(1)} ${A.pip_ad})`);
    const d = L ? 1 : -1, stopPip = Math.max(A.stop_atr * atrPip, A.stop_min_pip);
    const rDerin = L ? Math.min(...rGecmis) : Math.max(...rGecmis);
    const hedefF = b[4] + d * A.hedef_r * stopPip * P, adim = A.yuv_pip * P, lo = Math.min(b[4], hedefF), hi = Math.max(b[4], hedefF), ilk = Math.ceil((lo + adim * 1e-6) / adim) * adim;
    const yuvarlak = ilk < hi - adim * 1e-6 ? 'hedef önünde seviye' : 'yol açık';
    return {
      ens: A.kod, ts: ms, yon: d, giris: b[4], stop_pip: +stopPip.toFixed(1), stop: b[4] - d * stopPip * P, hedef: b[4] + d * A.hedef_r * stopPip * P,
      seans: sns || 'seans dışı', atr_pip: +atrPip.toFixed(2), rsi_derin: Math.round(rDerin), yuvarlak, engel, gecerli: !engel.length,
      neden: `${yon.neden}; 1 dk: EMA20'ye geri çekilme, RSI7 ${Math.round(rDerin)}'dan ${Math.round(r)}'a döndü, mum ${d === 1 ? 'bir öncekinin üstünde' : 'bir öncekinin altında'} kapandı`,
    };
  }

  // Bir giriş için sonuç: stop/hedef/süre. Aynı mumda ikisi de görülürse stop sayılır (temkinli).
  function sonuc(B, x, A = AYAR) {
    const bit = x.ts + A.sure_dk * 60000, d = x.yon;
    if (A.iz) { // iz süren stop: hedef yok; stop, görülen en iyi fiyatın ilk stop mesafesi kadar gerisinden izler (mum ucu bir sonraki mumda etkili)
      const mes = x.stop_pip * A.pip; let stop = x.stop, uc = x.giris, oynadi = false;
      for (const b of B) {
        if (b[0] < x.ts) continue;
        if (d === 1 ? b[3] <= stop : b[2] >= stop) return kapanis(x, stop, b[0] + 60000, oynadi ? 'iz stop' : 'stop', A);
        uc = d === 1 ? Math.max(uc, b[2]) : Math.min(uc, b[3]); const y = uc - d * mes;
        if (d === 1 ? y > stop : y < stop) { stop = y; oynadi = true; }
        if (b[0] + 60000 >= bit) return kapanis(x, b[4], b[0] + 60000, 'süre', A);
      }
      return null;
    }
    for (const b of B) {
      if (b[0] < x.ts) continue;
      const stopV = d === 1 ? b[3] <= x.stop : b[2] >= x.stop, hedefV = d === 1 ? b[2] >= x.hedef : b[3] <= x.hedef;
      if (stopV) return kapanis(x, x.stop, b[0] + 60000, 'stop', A);
      if (hedefV) return kapanis(x, x.hedef, b[0] + 60000, 'hedef', A);
      if (b[0] + 60000 >= bit) return kapanis(x, b[4], b[0] + 60000, 'süre', A);
    }
    return null; // henüz belli değil
  }
  function kapanis(x, fiyat, ts, sebep, A = AYAR) {
    const brutPip = (fiyat - x.giris) * x.yon / A.pip, netPip = brutPip - A.masraf_pip, riskPip = x.stop_pip + A.masraf_pip;
    return { cikis: fiyat, cikis_ts: ts, sebep, net_pip: +netPip.toFixed(1), r: +(netPip / riskPip).toFixed(2) };
  }
  // Büyüklük: stop'ta masraf dahil risk_tl kaybedilecek kadar birim
  const pipDolar = (A, fiyat) => A.pip * (A.ters && fiyat ? 1 / fiyat : 1); // bir birimin 1 pip'lik hareketinin dolar değeri
  function buyukluk(stopPip, usdtry, A = AYAR, fiyat) { const birim = A.risk_tl / ((stopPip + A.masraf_pip) * pipDolar(A, fiyat) * usdtry); return { birim: A.lot_birim >= 1000 ? Math.round(birim) : +birim.toFixed(6), lot: birim / A.lot_birim, pip_tl: birim * pipDolar(A, fiyat) * usdtry }; }
  const tlKZ = (netPip, birim, usdtry, A = AYAR, fiyat) => netPip * pipDolar(A, fiyat) * birim * usdtry;

  // 1 dk mumlardan 15 dk mum
  function topla15(B) { const m = new Map(); for (const b of B) { const k = Math.floor(b[0] / 900000) * 900000; const o = m.get(k); if (!o) m.set(k, [k, b[1], b[2], b[3], b[4]]); else { o[2] = Math.max(o[2], b[2]); o[3] = Math.min(o[3], b[3]); o[4] = b[4]; } } return [...m.values()].sort((a, b) => a[0] - b[0]); }

  return { AYAR, ENS, OTO, ayar, PIP, ema, rsi, atr, seans, haberYakin, yon15, gosterge, degerlendir, sonuc, kapanis, buyukluk, tlKZ, topla15, trSaat, trGun };
});
