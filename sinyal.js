'use strict';
// Sistem sinyalleri.
//  Kısa vade (kaldıraçlı kasa): 1 saatlik grafik; 4 saatlik ve günlük trend bağlamı, fiyat hareketi formasyonu,
//    seans, temel eğilim ve haber filtresi etiket olarak kaydedilir. Her sinyalin "alınsaydı" sonucu hesaplanır (çetele).
//  Orta/uzun vade (ana portföy): fiyat TL'ye çevrilip mevduat endeksine bölünür; orta vade 4 saatlik, uzun vade günlük
//    trend + temel puan. Süre sınırı yok; teknik veya temel bozulunca çıkış.
// Saf fonksiyonlar: GitHub Actions'ta (Node) ve uygulamada aynı kod çalışır.
const SN = (() => {
  const K_ = typeof KD !== 'undefined' ? KD : require('./islem.js');
  const SAAT = 3600e3, DORT = 4 * SAAT, GUN = 864e5;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16) + 'Z';

  // ---------- Mumlar ----------
  // bars: [[ms, o, h, l, c], ...] tamamlanmış 1 saatlik mumlar. Büyük zaman dilimine toplanır; yalnız biten kovalar alınır.
  function topla(bars, span, simdi) {
    const out = []; let cur = null;
    for (const b of bars) {
      const k = Math.floor(b[0] / span) * span;
      if (!cur || cur[0] !== k) { if (cur) out.push(cur); cur = [k, b[1], b[2], b[3], b[4]]; }
      else { if (b[2] > cur[2]) cur[2] = b[2]; if (b[3] < cur[3]) cur[3] = b[3]; cur[4] = b[4]; }
    }
    if (cur && cur[0] + span <= simdi) out.push(cur);
    return out;
  }
  // Göstergeler: islem.js'teki hesapla() + 50/200 EMA, 50/200 basit ortalama ve bant genişliği.
  function gosterge(B) {
    const X = K_.hesapla({ bar: B.map((b) => [iso(b[0]), b[1], b[2], b[3], b[4]]) });
    X.t = B.map((b) => b[0]);
    X.e50 = K_.ema(X.c, 50); X.e200 = K_.ema(X.c, 200);
    X.g50 = K_.sma(X.c, 50); X.g200 = K_.sma(X.c, 200);
    X.gen = X.s20.map((m, i) => (m === null || m === 0 ? null : (X.ust[i] - X.alt[i]) / m));
    return X;
  }
  // Her A mumu için, o mumun kapanışında bitmiş son B mumunun sırası.
  function asof(tA, tB, span) {
    const out = new Array(tA.length); let j = -1;
    for (let i = 0; i < tA.length; i++) { while (j + 1 < tB.length && tB[j + 1] + span <= tA[i] + SAAT) j++; out[i] = j; }
    return out;
  }
  // Trend: +1 yukarı, −1 aşağı, 0 yatay (EMA veya basit ortalama).
  function trend(X, i, basit) {
    if (i === undefined || i < 0) return null;
    const a = basit ? X.g50[i] : X.e50[i], b = basit ? X.g200[i] : X.e200[i], c = X.c[i];
    if (a === null || b === null) return null;
    return a > b && c > b ? 1 : a < b && c < b ? -1 : 0;
  }

  // ---------- Etiketler ----------
  function formasyon(X, i, y) {
    const o = X.o, h = X.h, l = X.l, c = X.c; if (i < 2) return 'yok';
    const gov = Math.abs(c[i] - o[i]), ar = h[i] - l[i] || 1e-12;
    if (y === 1) {
      if (c[i] > o[i] && c[i - 1] < o[i - 1] && o[i] <= c[i - 1] && c[i] >= o[i - 1]) return 'yutan';
      const f = Math.min(o[i], c[i]) - l[i]; if (f >= 2 * gov && f >= 0.6 * ar && c[i] >= l[i] + ar * 2 / 3) return 'pin';
      if (h[i - 1] <= h[i - 2] && l[i - 1] >= l[i - 2] && c[i] > h[i - 1]) return 'iç bar';
    } else {
      if (c[i] < o[i] && c[i - 1] > o[i - 1] && o[i] >= c[i - 1] && c[i] <= o[i - 1]) return 'yutan';
      const f = h[i] - Math.max(o[i], c[i]); if (f >= 2 * gov && f >= 0.6 * ar && c[i] <= h[i] - ar * 2 / 3) return 'pin';
      if (h[i - 1] <= h[i - 2] && l[i - 1] >= l[i - 2] && c[i] < l[i - 1]) return 'iç bar';
    }
    return 'yok';
  }
  function seans(ms) { const s = new Date(ms).getUTCHours(); return s < 7 ? 'Asya' : s < 12 ? 'Londra' : s < 16 ? 'Londra+New York' : s < 21 ? 'New York' : 'Gece'; }
  const uyum = (tr, y) => (tr === null || tr === undefined ? 'veri yok' : tr === y ? 'uyumlu' : tr === 0 ? 'nötr' : 'zıt');
  const ETIKET_AD = { strateji: 'Teknik', formasyon: 'Fiyat hareketi', trend4s: '4 saatlik trend', gunluk: 'Günlük trend', seans: 'Seans', adx: 'ADX (1s)', temel: 'Temel eğilim', haber: 'Haber filtresi', yuvarlak: 'Yuvarlak sayı (hedef yolu)', carry: 'Faiz farkı (carry)' };
  // Yuvarlak sayı adımı: FX 50 pip (JPY 0,50), altın 10$, endeks 100, BTC 1000$, ETH 50$
  function yuvarlakAdim(ins) {
    if (ins.tip === 'fx') return ins.kotasyon === 'JPY' ? 0.5 : 0.005;
    if (ins.kod === 'XAU') return 10; if (ins.kod === 'BTC') return 1000; if (ins.kod === 'ETH') return 50; if (ins.tip === 'endeks') return 100;
    return null;
  }
  // Giriş ile hedef arasında (uçlar hariç) yuvarlak seviye var mı? Osler (2003): kâr al emirleri bu seviyelerde yığılır, fiyat döner.
  function yuvarlakEngel(tetik, hedef, ins) {
    const a = yuvarlakAdim(ins); if (!a || hedef == null) return 'yok';
    const lo = Math.min(tetik, hedef), hi = Math.max(tetik, hedef), eps = a * 1e-6;
    const ilk = Math.ceil((lo + eps) / a) * a;
    return ilk < hi - eps ? 'hedef önünde seviye' : 'yol açık';
  }
  // Carry: pozisyonu taşımanın faiz getirisi/maliyeti yönde mi? Fark ±0,5 puan altındaysa nötr.
  function carryEtiket(ins, yon, K) {
    const r = K && K.faiz && K.faiz.oranlar; if (!r) return 'yok';
    const o = (p) => (r[p] && typeof r[p].oran === 'number' ? r[p].oran : null);
    let f = null;
    if (ins.tip === 'fx') { const b = o(ins.baz), q = o(ins.kotasyon); if (b !== null && q !== null) f = (b - q) * yon; }
    else if (ins.kod === 'XAU') { const u = o('USD'); if (u !== null) f = -u * yon; }
    if (f === null) return 'yok';
    return f >= 0.5 ? 'uyumlu' : f <= -0.5 ? 'zıt' : 'nötr';
  }

  // ---------- Kısa vade tarama (1 saatlik, i. mum kapanışında) ----------
  // C: { X1, X4, Xd, i4[], id[] }, ins: enstrüman, K: kaldirac.json, temel: −1..+1 ya da null
  function tara1s(C, i, ins, K, temel) {
    const X = C.X1, S = K.stratejiler;
    if (i < 220 || X.atr[i] === null || X.adx[i] === null || X.e200[i] === null || X.s20[i] === null) return null;
    const t4 = trend(C.X4, C.i4[i]), tg = trend(C.Xd, C.id[i], true);
    if (t4 === null) return null;
    const atr = X.atr[i], c = X.c[i], adx = X.adx[i], aday = [];
    const aktif = (k) => S[k] && S[k].aktif !== false;
    // T2 sıkışma kırılımı
    if (aktif('T2')) {
      const w = X.gen.slice(Math.max(0, i - 120), i).filter((x) => x !== null);
      if (w.length >= 100) {
        const s = [...w].sort((a, b) => a - b), esik = s[Math.floor(0.2 * (s.length - 1))];
        let sik = false; for (let j = i - 5; j < i; j++) if (X.gen[j] !== null && X.gen[j] <= esik) sik = true;
        const ust20 = Math.max(...X.h.slice(i - 20, i)), alt20 = Math.min(...X.l.slice(i - 20, i));
        if (sik && c > ust20 && t4 !== -1) aday.push({ strateji: 'T2', yon: 1, tetik: X.h[i], stop: X.h[i] - S.T2.stop_atr * atr, neden: `Bant genişliği son 120 mumun en dar %20'sindeydi; kapanış 20 mumluk tepeyi (${fx(ust20, ins)}) aştı.` });
        else if (sik && c < alt20 && t4 !== 1) aday.push({ strateji: 'T2', yon: -1, tetik: X.l[i], stop: X.l[i] + S.T2.stop_atr * atr, neden: `Bant genişliği son 120 mumun en dar %20'sindeydi; kapanış 20 mumluk dibi (${fx(alt20, ins)}) kırdı.` });
      }
    }
    // T1 trend geri çekilme
    if (aktif('T1') && (t4 === 1 || t4 === -1)) {
      const y = t4, hiza = y === 1 ? X.e20[i] > X.e50[i] : X.e20[i] < X.e50[i];
      const dokundu = y === 1 ? X.l[i] <= X.e20[i] + 0.1 * atr && c > X.e20[i] && c > X.o[i] : X.h[i] >= X.e20[i] - 0.1 * atr && c < X.e20[i] && c < X.o[i];
      // Gerçek geri çekilme: son 12 mumda fiyat 20 EMA'dan en az 1,5 ATR uzaklaşmış (itki), son 8 mumda 50 EMA'nın öbür tarafında kapanış yok
      let itki = false, saglam = true;
      for (let j = i - 12; j < i; j++) if (y === 1 ? X.h[j] >= X.e20[j] + 1.5 * atr : X.l[j] <= X.e20[j] - 1.5 * atr) itki = true;
      for (let j = i - 8; j <= i; j++) if (y === 1 ? X.c[j] < X.e50[j] : X.c[j] > X.e50[j]) saglam = false;
      if (hiza && dokundu && itki && saglam && adx >= 18) {
        const tetik = y === 1 ? X.h[i] : X.l[i];
        let stop = y === 1 ? Math.min(X.l[i], X.l[i - 1]) - 0.2 * atr : Math.max(X.h[i], X.h[i - 1]) + 0.2 * atr;
        if (Math.abs(tetik - stop) < S.T1.stop_atr_min * atr) stop = tetik - y * S.T1.stop_atr_min * atr;
        aday.push({ strateji: 'T1', yon: y, tetik, stop, neden: `4 saatlik trend ${y === 1 ? 'yukarı' : 'aşağı'}; 1 saatlikte 20 EMA 50 EMA'nın ${y === 1 ? 'üstünde' : 'altında'}. Fiyat trend yönünde itki yaptıktan sonra 20 EMA'ya geri çekildi ve trend yönünde kapattı.` });
      }
    }
    // T3 ortalamaya dönüş
    if (aktif('T3') && t4 === 0 && adx < 20) {
      const r = X.r[i], m = X.s20[i];
      if (c < X.alt[i] && r < 30) {
        const tetik = X.h[i], stop = Math.min(X.l[i] - 0.5 * atr, tetik - S.T3.stop_atr_min * atr);
        if (m - tetik >= S.T3.min_r * (tetik - stop)) aday.push({ strateji: 'T3', yon: 1, tetik, stop, hedef: m, neden: `4 saatlikte trend yok, ADX ${Math.round(adx)}. Kapanış alt bandın altında, RSI ${Math.round(r)}. Hedef orta bant.` });
      } else if (c > X.ust[i] && r > 70) {
        const tetik = X.l[i], stop = Math.max(X.h[i] + 0.5 * atr, tetik + S.T3.stop_atr_min * atr);
        if (tetik - m >= S.T3.min_r * (stop - tetik)) aday.push({ strateji: 'T3', yon: -1, tetik, stop, hedef: m, neden: `4 saatlikte trend yok, ADX ${Math.round(adx)}. Kapanış üst bandın üstünde, RSI ${Math.round(r)}. Hedef orta bant.` });
      }
    }
    if (!aday.length) return null;
    const a = aday[0], St = S[a.strateji], R = Math.abs(a.tetik - a.stop);
    const hedef = a.hedef !== undefined ? a.hedef : a.tetik + a.yon * St.hedef_r * R;
    const ts = X.t[i];
    return {
      id: ins.kod + '-' + iso(ts), kod: ins.kod, ts, zaman: iso(ts), strateji: a.strateji, yon: a.yon, tetik: a.tetik, stop: a.stop, hedef,
      atr, gerekce: a.neden,
      etiketler: { strateji: a.strateji, formasyon: formasyon(X, i, a.yon), trend4s: uyum(t4, a.yon), gunluk: uyum(tg, a.yon), seans: seans(ts),
        adx: adx < 20 ? '< 20' : adx < 25 ? '20–25' : '25+', temel: temel === null || temel === undefined ? 'yok' : temel * a.yon >= 0.25 ? 'uyumlu' : temel * a.yon <= -0.25 ? 'zıt' : 'nötr',
        yuvarlak: yuvarlakEngel(a.tetik, hedef, ins), carry: carryEtiket(ins, a.yon, K) },
    };
  }
  const fx = (v, ins) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: ins.ondalik, maximumFractionDigits: ins.ondalik });

  // Sinyalden bekleyen emir: sinyal mumundan sonraki mumdan başlayıp geçerlilik süresi boyunca.
  function emir(sig, ins, K, basMs) {
    const z = K_.buyukluk(sig.tetik, sig.stop, K); if (!z) return null;
    const bas = Math.max(sig.ts + SAAT, basMs || 0);
    return {
      kod: sig.kod, ad: ins.ad, strateji: sig.strateji, durum: 'bekliyor', sinyal_id: sig.id, etiketler: sig.etiketler,
      gecerli_mum: iso(Math.floor(bas / SAAT) * SAAT), gecerli_son: iso(sig.ts + K.kurallar.emir_gecerlilik_saat * SAAT),
      bacaklar: [{ yon: sig.yon, tetik: sig.tetik, stop: sig.stop, hedef: sig.hedef, notional: z.notional, risk: z.risk, spread_tl: K_.spreadTL(ins, sig.tetik, z.notional), tasima_yillik: K_.tasimaYillik(ins, sig.yon, K.faiz) }],
      gerekce: sig.gerekce,
    };
  }
  // "Alınsaydı" sonucu (çetele için): emir → dolum → kural kapanışı.
  function sonucBul(sig, X, ins, K) {
    const t = emir(sig, ins, K); if (!t) return { durum: 'gecersiz' };
    const r = K_.dolum(t, X); if (!r) return { durum: 'bekliyor' };
    if (r.iptal) return { durum: 'dolmadi', tarih: r.iptal.tarih };
    const b = r.dolum.bacak, risk = b.notional * Math.abs(r.dolum.fiyat - b.stop) / r.dolum.fiyat;
    const a = { ...t, durum: 'acik', yon: b.yon, giris: r.dolum.fiyat, stop: b.stop, hedef: b.hedef, acilis: r.dolum.tarih, dolum: r.dolum, notional: b.notional, risk, spread_tl: b.spread_tl, tasima_yillik: b.tasima_yillik };
    const y = K_.yonet(a, X, K);
    if (y.kapat) { const s = K_.sonuc(a, y.kapat.fiyat, y.kapat.tarih); return { durum: 'kapandi', giris: a.giris, acilis: a.acilis, kapanis: y.kapat.tarih, cikis: y.kapat.fiyat, sebep: y.kapat.sebep, R: s.net / t.bacaklar[0].risk, net: s.net }; }
    const s = K_.sonuc(a, y.acik.fiyat, y.acik.tarih);
    return { durum: 'acik', giris: a.giris, acilis: a.acilis, R: s.net / t.bacaklar[0].risk, net: s.net };
  }

  // Haber filtresi: ●●● olayın 2 saat öncesinden 1 saat sonrasına kadar, ilgili para birimindeki enstrümanlara emir yok.
  const ULKE_PARA = { ABD: 'USD', AB: 'EUR', Euro: 'EUR', Almanya: 'EUR', 'İngiltere': 'GBP', UK: 'GBP', Japonya: 'JPY', Kanada: 'CAD', Avustralya: 'AUD', TR: 'TRY' };
  function insParalar(ins) { if (ins.tip === 'fx') return [ins.baz, ins.kotasyon]; if (ins.tip === 'kripto') return ['USD']; return [ins.para]; }
  function haberVar(sig, ins, olaylar, K) {
    const p = insParalar(ins), giris = sig.ts + SAAT, once = K.kurallar.haber_once_saat * SAAT, sonra = K.kurallar.haber_sonra_saat * SAAT;
    for (const e of olaylar || []) {
      if (e.onem !== 3 || !e.tarih) continue;
      const para = ULKE_PARA[e.ulke]; if (!para || !p.includes(para)) continue;
      const ms = Date.parse(e.tarih + 'T' + (e.saat || '12:00') + ':00+03:00');
      if (giris + K.kurallar.emir_gecerlilik_saat * SAAT >= ms - once && giris <= ms + sonra) return e.baslik;
    }
    return null;
  }

  // ---------- Çetele ----------
  // Yalnız dolup kapanmış sinyaller sayılır; dolmayanlar ayrıca gösterilir.
  function cetele(liste, K) {
    const min = K.kurallar.cetele_min_sinyal || 30;
    const grup = () => ({ n: 0, kazanan: 0, topR: 0, dolmadi: 0 });
    const ekle = (g, s) => { if (s.sonuc?.durum === 'kapandi') { g.n++; g.topR += s.sonuc.R; if (s.sonuc.R > 0) g.kazanan++; } else if (s.sonuc?.durum === 'dolmadi') g.dolmadi++; };
    const genel = grup(), et = {};
    for (const s of liste) {
      ekle(genel, s);
      for (const [k, v] of Object.entries(s.etiketler || {})) { et[k] = et[k] || {}; et[k][v] = et[k][v] || grup(); ekle(et[k][v], s); }
      const hk = s.bastirildi ? 'filtrelendi' : 'filtre dışı'; et.haber = et.haber || {}; et.haber[hk] = et.haber[hk] || grup(); ekle(et.haber[hk], s);
    }
    const bitir = (g) => ({ n: g.n, dolmadi: g.dolmadi, kazanma: g.n ? Math.round(g.kazanan / g.n * 100) : null, ortR: g.n ? +(g.topR / g.n).toFixed(2) : null, topR: +g.topR.toFixed(1), zayif: g.n >= min && g.topR / g.n < 0, yeterli: g.n >= min });
    const out = { genel: bitir(genel), etiketler: {} };
    for (const [k, vs] of Object.entries(et)) { out.etiketler[k] = {}; for (const [v, g] of Object.entries(vs)) out.etiketler[k][v] = bitir(g); }
    return out;
  }

  // ---------- Orta/uzun vade (ana portföy) ----------
  // Mevduat endeksi (net, 32 gün yenilemeli): uygulamadaki hesapla aynı.
  function mevduatEndeksi(MF, yedek) {
    const oran = new Map((MF?.aylar || []).map(([ay, brut]) => [ay, brut / 100 * (1 - (ay < '2025-07' ? 0.15 : 0.175))]));
    const sonOran = [...oran.values()].pop() ?? yedek ?? 0.3;
    const E = new Map(); let v = 1; const d = new Date('2023-01-01T00:00:00Z');
    while (d.getUTCFullYear() < 2030) { E.set(d.toISOString().slice(0, 10), v); v *= Math.pow(1 + (oran.get(d.toISOString().slice(0, 7)) ?? sonOran) * 32 / 365, 1 / 32); d.setUTCDate(d.getUTCDate() + 1); }
    return (ms) => E.get(new Date(ms).toISOString().slice(0, 10)) ?? v;
  }
  // Fiyatı TL'ye çevirip mevduat endeksine böler (kurBars: USDTRY 1 saatlik; usd=false ise fiyat zaten TL).
  function goreli(B, kurB, usd, mev) {
    let j = 0; const out = [];
    for (const b of B) {
      let k = 1;
      if (usd) { while (j + 1 < kurB.length && kurB[j + 1][0] <= b[0]) j++; if (!kurB.length || kurB[j][0] > b[0] + 3 * GUN) continue; k = kurB[j][4]; }
      const m = mev(b[0]) / k; out.push([b[0], b[1] / m, b[2] / m, b[3] / m, b[4] / m]);
    }
    return out;
  }
  function temelSkor(VS, varlik, ufuk) {
    const p = VS?.varliklar?.[varlik]?.[ufuk], w = VS?.agirlik?.[ufuk]; if (!p || !w) return null;
    let s = 0, ws = 0; for (const k of ['makro', 'politik', 'temel', 'mikro']) if (p[k] && typeof p[k].puan === 'number') { s += w[k] * p[k].puan; ws += w[k]; }
    return ws ? +(s / ws / 2).toFixed(2) : null;
  }
  // Bir varlığın orta ve uzun vade durumu: al koşulu (pozisyon yoksa) ve sat koşulu (pozisyon varsa).
  function portfoyDurum(varlik, Brel, simdi, VS, P) {
    const out = {};
    for (const [ufuk, span, basit] of [['orta', DORT, false], ['uzun', GUN, true]]) {
      const cfg = P[ufuk], B = topla(Brel, span, simdi), X = gosterge(B), i = X.L - 1;
      const tk = trend(X, i, basit), temel = temelSkor(VS, varlik, ufuk), ort = basit ? X.g200 : X.e200, kisa = basit ? X.g50 : X.e50;
      let alti = 0; for (let j = i; j >= 0 && j > i - cfg.cikis_mum && ort[j] !== null && X.c[j] < ort[j]; j--) alti++;
      const bozuk = tk === null ? false : alti >= cfg.cikis_mum || (kisa[i] !== null && ort[i] !== null && kisa[i] < ort[i]);
      const al = tk === 1 && temel !== null && temel >= cfg.giris_temel;
      const sat = bozuk || (temel !== null && temel <= cfg.cikis_temel);
      const ad = basit ? '200 günlük' : '200 mumluk (4s)';
      const nedenler = [];
      nedenler.push(tk === null ? 'Teknik: veri yetersiz.' : tk === 1 ? `Teknik: mevduata göre fiyat ${ad} ortalamanın üstünde ve kısa ortalama uzunun üstünde (yukarı trend).` : tk === -1 ? `Teknik: mevduata göre ${ad} ortalamanın altında (aşağı trend).` : 'Teknik: trend belirsiz.');
      if (alti >= cfg.cikis_mum) nedenler.push(`Son ${alti} kapanış ${ad} ortalamanın altında: teknik bozuldu.`);
      nedenler.push(temel === null ? 'Temel: puan yok.' : `Temel puan ${temel > 0 ? '+' : ''}${temel.toLocaleString('tr-TR')} (eşik +${cfg.giris_temel.toLocaleString('tr-TR')} / ${cfg.cikis_temel.toLocaleString('tr-TR')}).`);
      out[ufuk] = { teknik: tk, temel, al, sat, bozuk_teknik: bozuk, bozuk_temel: temel !== null && temel <= cfg.cikis_temel, neden: nedenler.join(' '), son_mum: i >= 0 ? iso(X.t[i]) : null, goreli: i >= 0 ? X.c[i] : null };
    }
    return out;
  }

  // ---------- Fırsat alımı (nakit rezerv) ----------
  // Temeli güçlü varlık son 3 ayın tepesinden sert düştü, son günlerde aşırı satıldı ve dönüş teyidi geldi.
  // Ölçüm varlığın kendi fiyatında (dolar bazlı varlıklarda dolar, BIST'te TL), günlük kapanışla.
  function firsatDurum(varlik, B, simdi, VS, F, kripto) {
    const Bd = topla(B, GUN, simdi), X = gosterge(Bd), i = X.L - 1; if (i < 60) return null;
    let tepe = -Infinity; for (let j = i; j >= 0 && X.t[j] >= X.t[i] - 92 * GUN; j--) if (X.h[j] > tepe) tepe = X.h[j];
    const dusus = (1 - X.c[i] / tepe) * 100, esik = kripto ? F.dusus_pct_kripto : F.dusus_pct, temel = temelSkor(VS, varlik, 'uzun');
    let minRsi = Infinity; for (let j = i - F.rsi_gun + 1; j <= i; j++) if (X.r[j] !== null && X.r[j] < minRsi) minRsi = X.r[j];
    const teyit = X.c[i] > X.h[i - 1];
    const k = { temel: temel !== null && temel >= F.temel_min, dusus: dusus >= esik, asiri: minRsi < F.rsi_max, teyit };
    const al = k.temel && k.dusus && k.asiri && k.teyit;
    const tr = (v, d = 1) => Number(v).toLocaleString('tr-TR', { maximumFractionDigits: d });
    const neden = `3 aylık tepeden %${tr(dusus)} aşağıda (eşik %${esik})${k.dusus ? ' ✓' : ''}; son ${F.rsi_gun} günde en düşük RSI ${minRsi === Infinity ? '—' : Math.round(minRsi)} (eşik ${F.rsi_max})${k.asiri ? ' ✓' : ''}; ${teyit ? 'kapanış dünkü tepenin üstünde, dönüş teyidi var ✓' : 'dönüş teyidi yok'}; uzun vade temel puan ${temel === null ? 'yok' : (temel > 0 ? '+' : '') + tr(temel, 2)} (en az +${tr(F.temel_min, 2)})${k.temel ? ' ✓' : ''}.`;
    return { al, kosul: k, son: X.c[i], sma50: X.g50[i], rsi: X.r[i], min_rsi: minRsi === Infinity ? null : minRsi, dusus: +dusus.toFixed(1), tepe, temel, son_mum: iso(X.t[i]), neden };
  }
  // Açık fırsat pozisyonu için çıkış: stop, 50 günlük ortalamaya dönüş (kâr al), temel bozulması, trend sistemine devir.
  function firsatCikis(giris, f, trendAl, F) {
    if (!f) return null;
    if (f.son <= giris * (1 - F.stop_pct / 100)) return { tur: 'sat', sebep: `stop: girişten %${F.stop_pct} aşağıda` };
    if (f.temel !== null && f.temel <= F.temel_cikis) return { tur: 'sat', sebep: 'temel puan bozuldu' };
    if (trendAl) return { tur: 'devir', sebep: 'trend sistemi de alım koşulunda: pozisyon trend takibine devredilir' };
    if (f.sma50 !== null && f.son >= f.sma50) return { tur: 'sat', sebep: 'fiyat 50 günlük ortalamaya döndü: kâr al' };
    return null;
  }

  return { SAAT, DORT, GUN, iso, firsatDurum, firsatCikis, topla, gosterge, asof, trend, formasyon, seans, tara1s, emir, sonucBul, haberVar, cetele, mevduatEndeksi, goreli, temelSkor, portfoyDurum, ETIKET_AD, yuvarlakAdim, yuvarlakEngel, carryEtiket };
})();
if (typeof module !== 'undefined') module.exports = SN;
