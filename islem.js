'use strict';
// İşlemler sekmesi: kaldıraçlı işlemler için kurallı sinyal tarayıcı, işlem defteri ve değerlendirme.
// Hesaplar saf fonksiyonlardır (Node'da test edilir); arayüz yalnızca tarayıcıda kurulur.

const KD = (() => {
  // ---------- Göstergeler ----------
  const bos = (n) => Array(n).fill(null);
  function sma(a, n) { const o = bos(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
  function ema(a, n) {
    const o = bos(a.length), k = 2 / (n + 1); let e = null;
    for (let i = 0; i < a.length; i++) {
      if (i === n - 1) { e = a.slice(0, n).reduce((s, x) => s + x, 0) / n; } else if (i >= n) e = a[i] * k + e * (1 - k);
      if (i >= n - 1) o[i] = e;
    }
    return o;
  }
  function stdev(a, n) {
    const o = bos(a.length);
    for (let i = n - 1; i < a.length; i++) { let s = 0, s2 = 0; for (let j = i - n + 1; j <= i; j++) { s += a[j]; s2 += a[j] * a[j]; } const m = s / n; o[i] = Math.sqrt(Math.max(0, s2 / n - m * m)); }
    return o;
  }
  function rsi(c, n = 14) {
    const o = bos(c.length); let g = 0, l = 0;
    const deg = () => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
      if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; o[i] = deg(); } } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = deg(); }
    }
    return o;
  }
  function atrAdx(h, l, c, n = 14) {
    const L = c.length, atr = bos(L), adx = bos(L); let sTR = 0, sP = 0, sM = 0, ax = null; const dxs = [];
    for (let i = 1; i < L; i++) {
      const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
      const up = h[i] - h[i - 1], dn = l[i - 1] - l[i];
      const pdm = up > dn && up > 0 ? up : 0, mdm = dn > up && dn > 0 ? dn : 0;
      if (i <= n) { sTR += tr; sP += pdm; sM += mdm; if (i === n) atr[i] = sTR / n; } else { sTR = sTR - sTR / n + tr; sP = sP - sP / n + pdm; sM = sM - sM / n + mdm; atr[i] = (atr[i - 1] * (n - 1) + tr) / n; }
      if (i >= n && sTR > 0) {
        const pdi = 100 * sP / sTR, mdi = 100 * sM / sTR, dx = pdi + mdi === 0 ? 0 : 100 * Math.abs(pdi - mdi) / (pdi + mdi);
        if (ax === null) { dxs.push(dx); if (dxs.length === n) { ax = dxs.reduce((s, x) => s + x, 0) / n; adx[i] = ax; } } else { ax = (ax * (n - 1) + dx) / n; adx[i] = ax; }
      }
    }
    return { atr, adx };
  }
  // Günlük veri 200 günden kısaysa (ETF'ler birikene kadar) 40 haftalık ortalama 200 günlüğün yerine geçer.
  function haftalikSma(hafta, tarih, kapanis, n) {
    const v = hafta.filter((x) => x[0] < tarih).map((x) => x[1]); v.push(kapanis);
    return v.length >= n ? v.slice(-n).reduce((s, x) => s + x, 0) / n : null;
  }

  function hesapla(seri) {
    const B = seri.bar || [], hafta = seri.hafta || [];
    const d = B.map((b) => b[0]), o = B.map((b) => b[1]), h = B.map((b) => b[2]), l = B.map((b) => b[3]), c = B.map((b) => b[4]);
    const L = c.length, s20 = sma(c, 20), sd = stdev(c, 20), e20 = ema(c, 20), r = rsi(c), { atr, adx } = atrAdx(h, l, c);
    const g50 = sma(c, 50), g200 = sma(c, 200);
    const s50 = bos(L), s200 = bos(L), haftalik = bos(L);
    for (let i = 0; i < L; i++) {
      s50[i] = g50[i] ?? haftalikSma(hafta, d[i], c[i], 10);
      s200[i] = g200[i]; if (s200[i] === null) { s200[i] = haftalikSma(hafta, d[i], c[i], 40); haftalik[i] = s200[i] !== null; }
    }
    const ust = s20.map((m, i) => (m === null ? null : m + 2 * sd[i])), alt = s20.map((m, i) => (m === null ? null : m - 2 * sd[i]));
    const gen = s20.map((m, i) => (m === null || m === 0 ? null : 4 * sd[i] / m));
    const sik = bos(L), sikVeri = bos(L);
    for (let i = 0; i < L; i++) {
      if (gen[i] === null) continue;
      const w = gen.slice(Math.max(0, i - 119), i + 1).filter((x) => x !== null);
      if (w.length < 60) continue;
      const s = [...w].sort((a, b) => a - b); sik[i] = gen[i] <= s[Math.floor(0.1 * (s.length - 1))]; sikVeri[i] = w.length;
    }
    return { d, o, h, l, c, s20, ust, alt, e20, s50, s200, haftalik, r, atr, adx, sik, sikVeri, L };
  }

  const enYuksek = (a, i0, i1) => Math.max(...a.slice(i0, i1 + 1));
  const enDusuk = (a, i0, i1) => Math.min(...a.slice(i0, i1 + 1));

  // ---------- Kurallar: her kural bekleyen emir üretir (giriş tetiği, stop, hedef önceden belli) ----------
  function tara(X, K, i = X.L - 1) {
    const S = K.stratejiler;
    if (i < 60 || X.adx[i] === null || X.atr[i] === null || X.s20[i] === null) return { rejim: null, durum: 'Veri yetersiz', adx: X.adx[i] };
    const adx = X.adx[i], atr = X.atr[i], c = X.c[i];
    let sikisma = false; for (let j = Math.max(0, i - 4); j <= i; j++) if (X.sik[j]) sikisma = true;
    const rejim = sikisma ? 'C' : adx >= 25 ? 'A' : adx <= 20 ? 'B' : null;
    const out = { rejim, adx, rsi: X.r[i], atr, kapanis: c, tarih: X.d[i], emir: null, durum: '', haftalik: !!X.haftalik[i] };
    const bacak = (yon, tetik, stopAtr, hedef) => ({ yon, tetik, stop: tetik - yon * stopAtr * atr, hedef });
    if (rejim === null) { out.durum = 'ADX 20–25 arası: rejim belirsiz, emir yok'; return out; }
    if (rejim === 'C') {
      const ust = enYuksek(X.h, i - 19, i), alt = enDusuk(X.l, i - 19, i);
      out.emir = { strateji: 'C', bacaklar: [bacak(1, ust, S.C.stop_atr, null), bacak(-1, alt, S.C.stop_atr, null)],
        gerekce: `Bollinger sıkışması (bant genişliği 120 günün en dar %10'unda). Hangi yöne kırılırsa o yönde: 20 günlük tepenin üstüne al-stop, dibinin altına sat-stop; biri dolunca diğeri iptal.` };
    } else if (rejim === 'A') {
      if (X.s50[i] === null || X.s200[i] === null) { out.durum = 'Trend ölçümü için veri yetersiz'; return out; }
      const yon = X.s50[i] > X.s200[i] ? 1 : -1;
      if (yon === 1 ? c <= X.s200[i] : c >= X.s200[i]) { out.durum = `Ortalamalar ${yon === 1 ? '↑' : '↓'} ama fiyat 200 günlük ortalamanın ${yon === 1 ? 'altında' : 'üstünde'}; emir yok`; return out; }
      let geri = false; for (let j = i - 4; j <= i; j++) if (yon === 1 ? X.l[j] <= X.e20[j] : X.h[j] >= X.e20[j]) geri = true;
      if (!geri) { out.durum = `Trend ${yon === 1 ? '↑' : '↓'}; 20 EMA'ya geri çekilme bekleniyor`; return out; }
      const tetik = yon === 1 ? X.h[i] : X.l[i], R = S.A.stop_atr * atr;
      out.emir = { strateji: 'A', bacaklar: [bacak(yon, tetik, S.A.stop_atr, tetik + yon * S.A.hedef_r * R)],
        gerekce: `Güçlü trend (ADX ${fmtN(adx, 0)}), fiyat 200 günlük ortalamanın ${yon === 1 ? 'üstünde' : 'altında'}; son 5 günde 20 EMA'ya geri çekildi. Trend yeniden başlarsa, yani fiyat son mumun ${yon === 1 ? 'tepesini aşarsa' : 'dibini kırarsa'} girilir.` };
    } else {
      const r = X.r[i];
      if (c < X.alt[i] && r < 30 && X.h[i] < X.s20[i]) out.emir = { strateji: 'B', bacaklar: [bacak(1, X.h[i], S.B.stop_atr, X.s20[i])], gerekce: `Yatay piyasa (ADX ${fmtN(adx, 0)}); kapanış alt bandın altında, RSI ${fmtN(r, 0)}. Dönüş teyidi: fiyat son mumun tepesini aşarsa girilir, hedef orta bant.` };
      else if (c > X.ust[i] && r > 70 && X.l[i] > X.s20[i]) out.emir = { strateji: 'B', bacaklar: [bacak(-1, X.l[i], S.B.stop_atr, X.s20[i])], gerekce: `Yatay piyasa (ADX ${fmtN(adx, 0)}); kapanış üst bandın üstünde, RSI ${fmtN(r, 0)}. Dönüş teyidi: fiyat son mumun dibini kırarsa girilir, hedef orta bant.` };
      else out.durum = `Yatay; bant içinde (RSI ${fmtN(r, 0)})`;
    }
    if (out.emir) out.durum = out.emir.bacaklar.length > 1 ? 'Emir: iki yönlü kırılım' : (out.emir.bacaklar[0].yon === 1 ? 'Emir: al-stop' : 'Emir: sat-stop');
    return out;
  }
  const fmtN = (v, d) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }));

  // ---------- Büyüklük ve maliyetler ----------
  function buyukluk(giris, stop, K) {
    const stopPct = Math.abs(giris - stop) / giris;
    if (!(stopPct > 0)) return null;
    const ham = K.kurallar.risk_tl / stopPct, notional = Math.min(ham, K.kurallar.buyukluk_tavan_tl);
    return { notional, risk: notional * stopPct, stopPct, tavan: ham > K.kurallar.buyukluk_tavan_tl };
  }
  const spreadTL = (ins, giris, notional) => (ins.spread !== undefined ? ins.spread / giris : (ins.spread_pct || 0) / 100) * notional;
  function tasimaYillik(ins, yon, F) {
    const r = (k) => F.oranlar[k]?.oran ?? 0, p = F.pay[ins.tip] ?? 0;
    if (ins.tip === 'fx') return yon === 1 ? r(ins.kotasyon) - r(ins.baz) + p : r(ins.baz) - r(ins.kotasyon) + p;
    if (ins.tip === 'kripto') return p;
    return yon === 1 ? r(ins.para) + p : p - r(ins.para);
  }
  const gunFark = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));
  function sonuc(t, cikis, tarih) {
    const brut = t.yon * (cikis - t.giris) / t.giris * t.notional;
    const gun = Math.max(0, (Date.parse(tarih) - Date.parse(t.acilis)) / 864e5); // saatlik işlemlerde kesirli gün
    const tasima = t.notional * t.tasima_yillik / 100 * gun / 365;
    const net = brut - t.spread_tl - tasima;
    return { brut, tasima, net, R: net / t.risk };
  }

  // ---------- Bekleyen emir: ilk geçerli mumda tetik görüldü mü? Emir tek mum geçerlidir. ----------
  // Emir, sinyal mumundan sonraki ilk işlem gününün mumunda geçerlidir (gecerli_mum). Eski kayıtlar: sabah/akşam kuralı.
  // Saatlik emirler: gecerli_mum ile gecerli_son arasındaki mumlarda (ikisi dahil) geçerlidir.
  function dolum(t, X) {
    const bas = t.gecerli_mum, son = t.gecerli_son || t.gecerli_mum;
    let i = X.d.findIndex((d) => (bas ? d >= bas : t.sabah ? d >= t.emir_tarih : d > t.emir_tarih));
    if (i < 0) return null;
    const ilk = i;
    for (; i < X.L && (!son || X.d[i] <= son); i++) {
      const o = X.o[i], h = X.h[i], l = X.l[i];
      const vur = t.bacaklar.map((b) => (b.yon === 1 ? (h >= b.tetik ? { b, fiyat: Math.max(b.tetik, o) } : null) : (l <= b.tetik ? { b, fiyat: Math.min(b.tetik, o) } : null))).filter(Boolean);
      if (vur.length) {
        vur.sort((a, c) => Math.abs(a.fiyat - o) - Math.abs(c.fiyat - o)); // iki yön de tetiklendiyse açılışa yakın olan önce dolmuş sayılır
        return { dolum: { tarih: X.d[i], fiyat: vur[0].fiyat, bacak: vur[0].b, bosluk: vur[0].fiyat !== vur[0].b.tetik } };
      }
      if (!son) break;
    }
    // Geçerlilik bitti mi? (son geçerli mumdan sonrası verideyse ya da son mum geçerlilik sonuna ulaştıysa)
    const sonMum = i - 1 >= ilk ? X.d[i - 1] : X.d[ilk];
    if (!son || i < X.L || sonMum >= son) return { iptal: { tarih: sonMum } };
    return null;
  }

  // ---------- Açık işlemi takip: stop, hedef, başa baş, karşı uç, zaman (stop ve hedef sabit fiyatlı emirlerdir) ----------
  function yonet(t, X, K) {
    const S = K.stratejiler[t.strateji] || {}; const y = t.yon;
    const cikis = S.cikis || { A: 'hedef', B: 'orta_bant', C: 'karsi_uc' }[t.strateji] || 'hedef';
    let i0 = X.d.findIndex((d) => (t.dolum ? d >= t.acilis : d > t.acilis)); if (i0 < 0) i0 = X.L;
    let stop = t.stop, basabas = false; const R1 = Math.abs(t.giris - t.stop);
    for (let i = i0; i < X.L; i++) {
      const tut = i - i0 + 1, lo = X.l[i], hi = X.h[i], op = X.o[i], cl = X.c[i];
      const ilkMum = !!t.dolum && i === i0; // dolum mumunda gün içi sıra bilinmez: yalnız kapanış stop/hedef ötesindeyse say
      let efStop = stop;
      if (cikis === 'karsi_uc' && i >= 10 && !ilkMum) { const uc = y === 1 ? enDusuk(X.l, i - 10, i - 1) : enYuksek(X.h, i - 10, i - 1); efStop = y === 1 ? Math.max(stop, uc) : Math.min(stop, uc); }
      const sebepStop = efStop !== stop ? '10 günlük karşı uç' : basabas ? 'başa baş stop' : 'stop';
      if (ilkMum) {
        if (y === 1 ? cl <= efStop : cl >= efStop) return { kapat: { tarih: X.d[i], fiyat: efStop, sebep: 'stop (dolum günü)' } };
        if (cikis === 'hedef' && t.hedef && (y === 1 ? cl >= t.hedef : cl <= t.hedef)) return { kapat: { tarih: X.d[i], fiyat: t.hedef, sebep: 'hedef' } };
      } else {
        if (y === 1 ? op <= efStop : op >= efStop) return { kapat: { tarih: X.d[i], fiyat: op, sebep: sebepStop + ' (boşlukla açılış)' } };
        if (y === 1 ? lo <= efStop : hi >= efStop) return { kapat: { tarih: X.d[i], fiyat: efStop, sebep: sebepStop } };
        if (cikis === 'hedef' && t.hedef && (y === 1 ? hi >= t.hedef : lo <= t.hedef)) return { kapat: { tarih: X.d[i], fiyat: y === 1 ? Math.max(t.hedef, op) : Math.min(t.hedef, op), sebep: 'hedef' } };
        if (cikis === 'orta_bant' && X.s20[i - 1] !== null) { const m = X.s20[i - 1]; if (y === 1 ? hi >= m : lo <= m) return { kapat: { tarih: X.d[i], fiyat: y === 1 ? Math.max(m, op) : Math.min(m, op), sebep: 'orta bant' } }; }
      }
      if (S.basabas_r && !basabas && (y === 1 ? (ilkMum ? cl : hi) >= t.giris + R1 * S.basabas_r : (ilkMum ? cl : lo) <= t.giris - R1 * S.basabas_r)) { basabas = true; stop = t.giris; }
      if (S.zaman_gun && tut >= S.zaman_gun) return { kapat: { tarih: X.d[i], fiyat: cl, sebep: `zaman stopu (${S.zaman_gun} mum)` } };
    }
    const son = X.L - 1, tut = Math.max(0, X.L - i0);
    return { acik: { fiyat: X.c[son], tarih: X.d[son], stop, basabas, tutulan: tut, kalan: S.zaman_gun - tut } };
  }

  // ---------- Frenler ----------
  function frenler(defter, bugun, K, olaylar, yuksekKova) {
    const k = K.kurallar, kapanan = defter.filter((t) => t.kapanis).sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? -1 : 1));
    const acik = defter.filter((t) => !t.kapanis && t.durum !== 'iptal' && t.durum !== 'bekliyor');
    const bd = new Date(bugun + 'T00:00:00Z'), pzt = new Date(bd); pzt.setUTCDate(bd.getUTCDate() - ((bd.getUTCDay() + 6) % 7));
    const pztS = pzt.toISOString().slice(0, 10);
    const haftaKZ = kapanan.filter((t) => t.kapanis.tarih >= pztS).reduce((s, t) => s + t.net, 0);
    const F = [];
    if (yuksekKova !== null && yuksekKova < k.deney_bitis_kova_tl) F.push({ tur: 'bitti', metin: `Yüksek risk kovası ${Math.round(yuksekKova).toLocaleString('tr-TR')} TL; ${k.deney_bitis_kova_tl.toLocaleString('tr-TR')} TL altında deney biter.` });
    if (haftaKZ <= -k.haftalik_zarar_tl) F.push({ tur: 'dur', metin: `Bu hafta ${Math.round(haftaKZ)} TL; haftalık ${k.haftalik_zarar_tl} TL zarar sınırı aşıldı, pazara kadar yeni işlem yok.` });
    const sonN = kapanan.slice(-k.ust_uste_kayip);
    if (sonN.length === k.ust_uste_kayip && sonN.every((t) => t.net < 0)) {
      const bit = new Date(sonN[sonN.length - 1].kapanis.tarih + 'T00:00:00Z'); bit.setUTCDate(bit.getUTCDate() + k.mola_gun);
      const bitS = bit.toISOString().slice(0, 10);
      if (bugun < bitS) F.push({ tur: 'dur', metin: `Üst üste ${k.ust_uste_kayip} kayıp: ${bitS.split('-').reverse().join('.')} tarihine kadar mola.` });
    }
    const ig = new Date(bd); while ([0, 6].includes(ig.getUTCDay())) ig.setUTCDate(ig.getUTCDate() + 1); const igS = ig.toISOString().slice(0, 10);
    const olay = (olaylar || []).filter((e) => e.onem === 3 && e.tarih === igS);
    if (olay.length) F.push({ tur: 'dur', metin: `${igS === bugun ? 'Bugün' : 'Pazartesi'} ●●● olay: ${olay.map((e) => e.baslik).join(', ')}. O gün için yeni emir yok.` });
    if (acik.length >= k.max_acik) F.push({ tur: 'dolu', metin: `${acik.length} açık işlem var (en fazla ${k.max_acik}). Emir verebilirsin, ama bir işlem kapanmadan tetiklenen emir aktive edilmez.` });
    return { liste: F, haftaKZ, acik: acik.length, yeniIslem: !F.some((f) => f.tur === 'dur' || f.tur === 'bitti') };
  }

  // Emir sayısı sınırsız; bir enstrümanda aynı anda tek emir/işlem. Yer sınırı dolum anında uygulanır.
  function sec(sinyaller, doluKodlar) {
    return { secilen: sinyaller.filter((s) => !doluKodlar.includes(s.kod)).map((s) => s.kod) };
  }

  function degerlendir(defter, kodlar = []) {
    const k = defter.filter((t) => t.kapanis);
    const ozet = (L) => {
      const n = L.length, kaz = L.filter((t) => t.net > 0).length, top = L.reduce((s, t) => s + t.net, 0), Rt = L.reduce((s, t) => s + t.R, 0);
      return { n, kazanma: n ? kaz / n * 100 : null, toplam: top, ortR: n ? Rt / n : null, spread: L.reduce((s, t) => s + t.spread_tl, 0), tasima: L.reduce((s, t) => s + (t.tasima_tl || 0), 0) };
    };
    let tepe = 0, kum = 0, dd = 0;
    for (const t of [...k].sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? -1 : 1))) { kum += t.net; tepe = Math.max(tepe, kum); dd = Math.min(dd, kum - tepe); }
    const out = { genel: { ...ozet(k), dusus: dd } };
    for (const s of new Set(['A', 'B', 'C', ...kodlar, ...k.map((t) => t.strateji)])) out[s] = ozet(k.filter((t) => t.strateji === s));
    return out;
  }

  // ---------- Emir penceresi ----------
  // Sinyal mumundan sonraki ilk işlem günü (kriptoda hafta sonu da işlem günü).
  function gecerliGun(sinyalTarih, kripto) {
    const d = new Date(sinyalTarih + 'T12:00:00Z');
    do { d.setUTCDate(d.getUTCDate() + 1); } while (!kripto && [0, 6].includes(d.getUTCDay()));
    return d.toISOString().slice(0, 10);
  }
  // Emir, geçerli mumun günü gelmeden veya o gün saat 10:00'dan (TR) önce verilebilir. Sonrası ileriye bakmak olur.
  function pencere(sinyalTarih, kripto, bugun, saat) {
    const gun = gecerliGun(sinyalTarih, kripto);
    if (bugun < gun || (bugun === gun && saat < 10)) return { acik: true, gun };
    return { acik: false, gun, bayat: bugun > gun };
  }

  // ---------- Defteri mumlarla işle: emir dolumları ve kural kapanışları (uygulama ve haftalık rapor aynı fonksiyonu kullanır) ----------
  function maruziyet(K, kod, yon) {
    const ins = K.enstrumanlar.find((x) => x.kod === kod); if (!ins) return {};
    if (ins.tip === 'fx') return { [ins.baz]: yon, [ins.kotasyon]: -yon };
    if (ins.tip === 'emtia') return { XAU: yon, USD: -yon };
    if (ins.tip === 'endeks') return { [kod === 'EWG' ? 'Alman hisse' : 'ABD hisse']: yon };
    return { [ins.ad]: yon };
  }
  function isle(L, XS, K, zaman) {
    const yaz = new Set();
    const kapanisGunu = (t) => t.kapanis?.tarih ?? (XS[t.kod] ? yonet(t, XS[t.kod], K).kapat?.tarih : undefined);
    const acikMi = (t, gun) => t.durum !== 'bekliyor' && t.durum !== 'iptal' && t.acilis && t.acilis <= gun && !((kapanisGunu(t) ?? '9999') < gun);
    const acikSayisi = (gun) => L.filter((t) => acikMi(t, gun)).length;
    const paraAsimi = (kod, yon, gun) => {
      const say = {};
      for (const t of L) if (acikMi(t, gun)) for (const [k, v] of Object.entries(maruziyet(K, t.kod, t.yon))) say[k + v] = (say[k + v] || 0) + 1;
      for (const [k, v] of Object.entries(maruziyet(K, kod, yon))) if ((say[k + v] || 0) >= K.kurallar.ayni_para_ayni_yon) return k;
      return null;
    };
    const adaylar = [];
    for (const t of L) { if (t.durum !== 'bekliyor' || !XS[t.kod]) continue; const r = dolum(t, XS[t.kod]); if (r) adaylar.push({ t, r }); }
    const gunu = (a) => a.r.dolum?.tarih || a.r.iptal.tarih;
    adaylar.sort((x, y) => (gunu(x) < gunu(y) ? -1 : gunu(x) > gunu(y) ? 1 : (y.t.adx || 0) - (x.t.adx || 0)));
    for (const { t, r } of adaylar) {
      if (r.iptal) t.iptal = { tarih: r.iptal.tarih, sebep: 'süresi doldu (tetik gelmedi)' };
      else if (acikSayisi(r.dolum.tarih) >= K.kurallar.max_acik) t.iptal = { tarih: r.dolum.tarih, sebep: `tetiklendi ama ${K.kurallar.max_acik} açık işlem vardı; aktive edilmedi` };
      else { const pa = paraAsimi(t.kod, r.dolum.bacak.yon, r.dolum.tarih);
        if (pa) t.iptal = { tarih: r.dolum.tarih, sebep: `tetiklendi ama ${pa} tarafında aynı yönde ${K.kurallar.ayni_para_ayni_yon} işlem vardı; aktive edilmedi` };
        else { const b = r.dolum.bacak, risk = b.notional * Math.abs(r.dolum.fiyat - b.stop) / r.dolum.fiyat;
          Object.assign(t, { durum: 'acik', yon: b.yon, giris: r.dolum.fiyat, stop: b.stop, hedef: b.hedef, acilis: r.dolum.tarih, dolum: { tarih: r.dolum.tarih, fiyat: r.dolum.fiyat, bosluk: r.dolum.bosluk }, notional: b.notional, risk, spread_tl: b.spread_tl, tasima_yillik: b.tasima_yillik }); } }
      if (t.iptal) t.durum = 'iptal';
      t.degisti = zaman; yaz.add(t);
    }
    // Kural kapanışları otomatik işlenir (stop, hedef, orta bant, karşı uç, zaman).
    for (const t of L) {
      if (t.kapanis || t.durum !== 'acik' || !XS[t.kod]) continue;
      const y = yonet(t, XS[t.kod], K); if (!y.kapat) continue;
      const r = sonuc(t, y.kapat.fiyat, y.kapat.tarih);
      t.kapanis = { tarih: y.kapat.tarih, fiyat: y.kapat.fiyat, sebep: y.kapat.sebep, otomatik: true };
      Object.assign(t, { net: r.net, R: r.R, brut: r.brut, tasima_tl: r.tasima, degisti: zaman }); yaz.add(t);
    }
    return [...yaz];
  }

  return { sma, ema, rsi, atrAdx, stdev, hesapla, tara, buyukluk, spreadTL, tasimaYillik, sonuc, dolum, yonet, frenler, sec, degerlendir, gunFark, gecerliGun, pencere, maruziyet, isle };
})();
if (typeof module !== 'undefined') module.exports = KD;

// ---------- Arayüz ----------
if (typeof document !== 'undefined') {
  const DEFTER_ANAHTAR = 'kaldirac_defter_v1';
  const defterOku = () => { try { return JSON.parse(localStorage.getItem(DEFTER_ANAHTAR) || '[]'); } catch (e) { return []; } };
  const defterYaz = (L) => { try { localStorage.setItem(DEFTER_ANAHTAR, JSON.stringify(L)); } catch (e) { /* depolama yok */ } };
  // ---------- Bulut eşitleme (Supabase; her kullanıcı yalnızca kendi kayıtlarını görür) ----------
  const SB_URL = 'https://kwnbqivkkdnsbgxnwylv.supabase.co', SB_KEY = 'sb_publishable_udSb1h21vAED71clTUG_Lw_RfnhKqeB';
  let sb = null, oturum = null;
  const simdi = () => new Date().toISOString();
  async function sbYukle() { if (!sb) sb = await window.SBhazir; oturum = window.OTURUM || null; return sb; }
  function bulutDurum(m, kotu) { const n = document.querySelector('#b-durum'); if (n) { n.textContent = m; n.classList.toggle('bad', !!kotu); } }
  const KOLEKSIYON = {
    islemler: { oku: () => defterOku(), yaz: (L) => defterYaz(L) },
    portfoy_islemleri: { oku: () => window.pdOku(), yaz: (L) => window.pdYaz(L) },
    scalp_islemler: { oku: () => (window.scOku ? window.scOku() : []), yaz: (L) => window.scYaz && window.scYaz(L) },
  };
  // Her değişiklik önce kuyruğa yazılır, sonra gönderilir. İnternet yoksa kuyrukta bekler; bağlantı gelince gider.
  const KUYRUK = 'bulut_kuyruk';
  const kOku = () => { try { return JSON.parse(localStorage.getItem(KUYRUK) || '{}'); } catch (e) { return {}; } };
  const kYaz = (Q) => { try { localStorage.setItem(KUYRUK, JSON.stringify(Q)); } catch (e) { /* yok */ } rozet(); };
  function rozet() {
    const n = Object.keys(kOku()).length, el = document.querySelector('#esitle-rozet'); if (!el) return;
    el.hidden = !n; el.textContent = `⚠ ${n} kayıt buluta gitmedi`;
  }
  let gonderim = null;
  async function kuyrukGonder() {
    if (!sb || !oturum) return false;
    if (gonderim) { await gonderim; }
    gonderim = (async () => {
      let hata = null;
      for (let tur = 0; tur < 3 && !hata; tur++) {
        const Q = kOku(), anahtarlar = Object.keys(Q); if (!anahtarlar.length) break;
        for (const k of anahtarlar) {
          const r = Q[k];
          const { error } = await sb.from(r.tablo).upsert({ id: r.id, veri: r.veri, silindi: r.silindi, degisti: r.degisti }, { onConflict: 'user_id,id' });
          if (error) { hata = error; break; }
          const Q2 = kOku(); if (Q2[k] && Q2[k].degisti === r.degisti) { delete Q2[k]; kYaz(Q2); }
        }
      }
      bulutDurum(hata ? 'Buluta yazılamadı (kuyrukta bekliyor): ' + hata.message : 'Eşitlendi · ' + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }), !!hata);
      return !hata;
    })();
    try { return await gonderim; } catch (e) { bulutDurum('Buluta yazılamadı (kuyrukta bekliyor): ' + e.message, true); return false; } finally { gonderim = null; rozet(); }
  }
  async function bulutYaz(t, silindi, tablo = 'islemler') {
    const Q = kOku(); Q[tablo + ':' + t.id] = { tablo, id: t.id, veri: t, silindi: !!silindi, degisti: t.degisti || simdi() }; kYaz(Q);
    return kuyrukGonder();
  }
  window.bulutYaz = bulutYaz; window.kuyrukGonder = kuyrukGonder;
  window.addEventListener('online', () => { kuyrukGonder(); });
  // İşlemler sekmesi açılmasa da bekleyen kayıtlar giriş yapılınca gönderilir.
  const kuyrukBaslat = async () => { try { await sbYukle(); rozet(); if (Object.keys(kOku()).length) await kuyrukGonder(); } catch (e) { /* yok */ } };
  if (window.OTURUM) kuyrukBaslat(); else window.addEventListener('oturum-hazir', kuyrukBaslat, { once: true });
  async function esitleTablo(tablo) {
    const C = KOLEKSIYON[tablo];
    const { data, error } = await sb.from(tablo).select('id, veri, silindi, degisti');
    if (error) throw new Error(error.message);
    const yerel = C.oku(), harita = new Map(yerel.map((t) => [t.id, t])), sunucu = new Map(data.map((r) => [r.id, r])), Q = kOku();
    for (const r of data) {
      if (Q[tablo + ':' + r.id]) continue; // gönderilmeyi bekleyen yerel değişiklik (silme dahil) sunucudakinden önceliklidir
      const l = harita.get(r.id), sd = r.degisti, ld = l?.degisti || '';
      if (r.silindi) { if (l && ld <= sd) harita.delete(r.id); } else if (!l || ld < sd) harita.set(r.id, { ...r.veri, degisti: sd });
    }
    const gonder = [...harita.values()].filter((t) => { if (Q[tablo + ':' + t.id]) return false; const r = sunucu.get(t.id); return !r || (t.degisti || '') > r.degisti; });
    for (const t of gonder) { if (!t.degisti) t.degisti = simdi(); }
    C.yaz([...harita.values()]);
    if (gonder.length) { const { error: e2 } = await sb.from(tablo).upsert(gonder.map((t) => ({ id: t.id, veri: t, silindi: false, degisti: t.degisti })), { onConflict: 'user_id,id' }); if (e2) throw new Error(e2.message); }
    return harita.size;
  }
  async function esitle() {
    if (!sb || !oturum) return;
    bulutDurum('Eşitleniyor…');
    try {
      await kuyrukGonder();
      const n1 = await esitleTablo('islemler'), n2 = await esitleTablo('portfoy_islemleri'); await esitleTablo('scalp_islemler').catch(() => 0);
      bulutDurum(`Eşitlendi · ${n1} kaldıraçlı, ${n2} portföy işlemi · ` + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) { bulutDurum('Eşitleme hatası: ' + e.message, true); return; }
    if (hazir) { ciz(); portfoyCiz(); }
    if (window._D && typeof cizPortfoy === 'function') cizPortfoy(window._D);
  }
  function hesapCiz() {
    const e = document.querySelector('#b-eposta'); if (e) e.textContent = oturum?.user?.email || '—';
    document.querySelector('#b-ozet').textContent = oturum ? 'Bulutta · ' + oturum.user.email : 'Giriş bekleniyor';
  }
  async function bulutBaslat() {
    const hazirla = async () => { await sbYukle(); oturum = window.OTURUM; hesapCiz(); if (oturum) await esitle(); };
    window.addEventListener('oturum-hazir', hazirla);
    if (window.OTURUM) await hazirla();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && oturum) esitle(); });
    document.querySelector('#b-esitle').onclick = () => esitle();
    const rz = document.querySelector('#esitle-rozet'); if (rz) rz.onclick = () => esitle(); rozet();
  }

  const trBugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const trSaat = () => { const p = new Date().toLocaleString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false }).split(':'); return +p[0] + +p[1] / 60; };
  // Saatlik veri: GitHub Actions her saat 'veri' dalına yazar.
  const VERI_URL = 'https://raw.githubusercontent.com/alicancatik/demo-portfoy/veri/saatlik.json';
  let SAAT = null, saatYuklendi = 0;
  async function saatlikYukle() {
    try { const r = await fetch(VERI_URL + '?t=' + Math.floor(Date.now() / 300000), { cache: 'no-store' }); if (r.ok) { SAAT = await r.json(); saatYuklendi = Date.now(); } } catch (e) { /* çevrimdışı */ }
    X = {};
    for (const ins of K.enstrumanlar) { const v = SAAT?.kasa?.enstrumanlar?.[ins.kod]; if (v?.bar?.length > 30) X[ins.kod] = SN.gosterge(v.bar.map((b) => [b[0] * 1000, b[1], b[2], b[3], b[4]])); }
    window._SAAT = SAAT;
  }
  const saatK = (s) => new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const zK = (s) => (s && s.length > 10 ? saatK(s) : tarihK(s));
  const okY = (v) => (v === 1 ? '↑' : v === -1 ? '↓' : v === 0 ? '→' : '—');
  // Emir anında kontrol: sinyalden sonraki mumlarda veya canlı fiyatta tetik geçildiyse emir verilmez (ileriye bakma olur).
  const tdSembol = (ins) => (ins.tip === 'fx' ? ins.kod.slice(0, 3) + '/' + ins.kod.slice(3) : ins.kod === 'BTC' ? 'BTC/USD' : ins.kod === 'ETH' ? 'ETH/USD' : ins.kod === 'XAU' ? 'XAU/USD' : null);
  async function canliKontrol(ins, s) {
    const Xi = X[s.kod];
    if (Xi) for (let i = 0; i < Xi.L; i++) if (Xi.t[i] > s.ts && (s.yon === 1 ? Xi.h[i] >= s.tetik : Xi.l[i] <= s.tetik)) return { durum: 'gecti', metin: `Fiyat ${saatK(Xi.t[i])} mumunda tetiğe geldi; emir artık verilemez.` };
    const sym = tdSembol(ins); let key = null; try { key = localStorage.getItem('td_key'); } catch (e) { /* yok */ }
    if (!sym || !key) return { durum: 'yok', metin: sym ? 'Canlı fiyat anahtarı yok; son saatlik mumlara göre tetik henüz görülmedi.' : 'Bu enstrüman için canlı fiyat yok; son saatlik mumlara göre tetik henüz görülmedi.' };
    try {
      const q = await (await fetch('https://api.twelvedata.com/price?symbol=' + encodeURIComponent(sym) + '&apikey=' + encodeURIComponent(key), { cache: 'no-store' })).json();
      const p = parseFloat(q.price); if (!(p > 0)) throw new Error(q.message || 'fiyat yok');
      if (s.yon === 1 ? p >= s.tetik : p <= s.tetik) return { durum: 'gecti', metin: `Canlı fiyat (${fiyatYaz(p, ins)}) tetiği geçmiş; emir artık verilemez.` };
      return { durum: 'ok', metin: `Canlı fiyat ${fiyatYaz(p, ins)}; tetik henüz görülmedi.` };
    } catch (e) { return { durum: 'yok', metin: 'Canlı fiyat alınamadı; son saatlik mumlara göre tetik henüz görülmedi.' }; }
  }
  const fiyatYaz = (v, ins) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: ins.ondalik, maximumFractionDigits: ins.ondalik }));
  const tl = (v) => Math.round(v).toLocaleString('tr-TR') + ' TL';
  const tlS = (v) => (v > 0.5 ? '+' : v < -0.5 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('tr-TR') + ' TL';
  const rYaz = (v) => (v === null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'R');
  const yonYaz = (y) => (y === 1 ? 'Al (uzun)' : 'Sat (kısa)');
  const tarihK = (s) => { const d = new Date(s + 'T00:00:00Z'); return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const renk = (n, v) => { n.classList.toggle('good', v > 0.5); n.classList.toggle('bad', v < -0.5); };

  let K = null, O = null, A = null, X = {}, hazir = false;

  const insBul = (kod) => K.enstrumanlar.find((x) => x.kod === kod);
  function usdtry() { const r = window._D?.fiyat; return r ? r[r.length - 1].usdtry : null; }
  window.kasaKZ = () => defterOku().filter((t) => t.kapanis).reduce((s, t) => s + t.net, 0);

  function yuksekKova(acikKZ) {
    if (!window._D || typeof guncel !== 'function') return null;
    const G = guncel(window._D); const k = G.kovalar.find((x) => x.kova === 'Yüksek risk');
    return k ? k.deger + acikKZ : null; // guncel() kapanmış işlemlerin K/Z'sini kasaya zaten ekler
  }

  function sheet(baslik, govde) {
    $('#is-baslik').textContent = baslik; const g = $('#is-govde'); g.replaceChildren(...govde);
    $('#islem-sheet').hidden = false; document.body.style.overflow = 'hidden';
  }
  function sheetKapat() { $('#islem-sheet').hidden = true; document.body.style.overflow = ''; }

  function alan(etiket, deger, ad, adim) {
    const l = E('label', 'alan'); l.append(E('span', 'lbl', etiket));
    const i = E('input'); i.type = 'text'; i.inputMode = 'decimal'; i.name = ad; i.value = deger === null || deger === undefined ? '' : String(deger).replace('.', ','); if (adim) i.dataset.adim = adim;
    l.append(i); return l;
  }
  const sayiHam = (form, ad) => { const v = form.querySelector(`[name=${ad}]`)?.value.trim().replace(',', '.'); return v === '' || v === undefined ? null : Number(v); };

  // ---------- İşlem kapat ----------
  function islemKapatForm(t, oneri, sonFiyat) {
    const ins = insBul(t.kod);
    const f = E('form', 'is-form'); f.onsubmit = (e) => e.preventDefault();
    f.append(E('p', 'small muted', `${K.stratejiler[t.strateji]?.ad || t.strateji} · ${yonYaz(t.yon)} · giriş ${fiyatYaz(t.giris, ins)} (${zK(t.acilis)})`));
    if (oneri) f.append(E('p', 'small', `Kurala göre kapanış: ${oneri.sebep}, ${tarihK(oneri.tarih)}, ${fiyatYaz(oneri.fiyat, ins)}.`));
    f.append(alan('Çıkış fiyatı', oneri ? +oneri.fiyat.toFixed(ins.ondalik + 1) : sonFiyat ? +sonFiyat.toFixed(ins.ondalik + 1) : null, 'cikis'));
    const tl2 = E('label', 'alan'); tl2.append(E('span', 'lbl', 'Tarih')); const ti = E('input'); ti.type = 'date'; ti.name = 'tarih'; ti.value = oneri ? oneri.tarih : trBugun(); tl2.append(ti); f.append(tl2);
    const sb = E('label', 'alan'); sb.append(E('span', 'lbl', 'Sebep')); const se = E('select'); se.name = 'sebep';
    const sebepler = ['stop', 'başa baş stop', 'hedef (2R)', 'orta bant', '10 günlük karşı uç', 'zaman stopu', 'elle (kural dışı)'];
    if (oneri && !sebepler.includes(oneri.sebep)) sebepler.unshift(oneri.sebep);
    for (const x of sebepler) { const o = E('option', '', x); o.value = x; if (oneri && oneri.sebep === x) o.selected = true; se.append(o); }
    if (!oneri) se.value = 'elle (kural dışı)';
    sb.append(se); f.append(sb);
    const ozet = E('div', 'is-ozet'); f.append(ozet);
    const hesap = () => {
      ozet.replaceChildren(); const c = sayiHam(f, 'cikis'); if (!c) return null;
      const r = KD.sonuc(t, c, ti.value || trBugun());
      const satir = (a, v, ton) => { const d = E('div', 'is-satir'); const b = E('b', '', v); if (ton !== undefined) renk(b, ton); d.append(E('span', 'muted', a), b); ozet.append(d); };
      satir('Brüt', tlS(r.brut), r.brut); satir('Spread', tlS(-t.spread_tl)); satir('Taşıma', tlS(-r.tasima)); satir('Net', tlS(r.net) + ' · ' + rYaz(r.R), r.net);
      return { c, r };
    };
    f.addEventListener('input', hesap); f.addEventListener('change', hesap); hesap();
    const kaydet = E('button', 'primary', 'Kapat ve kaydet'); kaydet.type = 'button';
    kaydet.onclick = () => {
      const h = hesap(); if (!h) return;
      const L = defterOku(); const x = L.find((y) => y.id === t.id); if (!x) return;
      x.kapanis = { tarih: ti.value || trBugun(), fiyat: h.c, sebep: se.value, kural_disi: se.value.startsWith('elle') }; x.net = h.r.net; x.R = h.r.R; x.brut = h.r.brut; x.tasima_tl = h.r.tasima; x.degisti = simdi();
      defterYaz(L); bulutYaz(x); sheetKapat(); ciz(); if (window._D && typeof cizPortfoy === 'function') cizPortfoy(window._D);
    };
    const sil = E('button', 'btn', 'Yanlış girildi, sil'); sil.type = 'button';
    sil.onclick = () => { if (sil.dataset.emin) { defterYaz(defterOku().filter((y) => y.id !== t.id)); sheetKapat(); ciz(); bulutYaz({ ...t, degisti: simdi() }, true); } else { sil.dataset.emin = '1'; sil.textContent = 'Silmek için tekrar bas'; } };
    const r = E('div', 'row'); r.append(kaydet, sil); f.append(r);
    sheet(`${t.ad} · işlemi kapat`, [f]);
  }

  // ---------- Çizim ----------
  // Bekleyen emirleri mumlarla karşılaştır: dolduysa işleme çevir, dolmadıysa süresini bitir.
  function emirleriIsle() {
    const L = defterOku(); const yaz = KD.isle(L, X, K, simdi());
    if (yaz.length) { defterYaz(L); yaz.forEach((t) => bulutYaz(t)); if (window._D && typeof cizPortfoy === 'function') cizPortfoy(window._D); }
  }
  const gecerliMum = (t) => { if (t.gecerli_mum) return t.gecerli_mum; const d = new Date(t.emir_tarih + 'T12:00:00Z'); if (!t.sabah) { const kripto = insBul(t.kod)?.tip === 'kripto'; do { d.setUTCDate(d.getUTCDate() + 1); } while (!kripto && [0, 6].includes(d.getUTCDay())); } return d.toISOString().slice(0, 10); };
  const seviyeMetni = (b, ins) => `${b.yon === 1 ? 'Buy Stop' : 'Sell Stop'} ${fiyatYaz(b.tetik, ins)} · SL ${fiyatYaz(b.stop, ins)}` + (b.hedef ? ` · TP ${fiyatYaz(b.hedef, ins)}` : '');

  function ciz() {
    emirleriIsle();
    const bugun = trBugun(), simdiMs = Date.now(), defter = defterOku(), aktif = defter.filter((t) => !t.kapanis && t.durum !== 'iptal');
    const acik = aktif.filter((t) => t.durum !== 'bekliyor'), bekleyen = aktif.filter((t) => t.durum === 'bekliyor');
    let acikKZ = 0; const takip = acik.map((t) => { const Xi = X[t.kod]; const y = Xi ? KD.yonet(t, Xi, K) : null; let anlik = null; if (y?.acik) { anlik = KD.sonuc(t, y.acik.fiyat, y.acik.tarih); acikKZ += anlik.net; } return { t, y, anlik }; });
    const FR = KD.frenler(defter, bugun, K, [], yuksekKova(acikKZ)); // ●●● olay filtresi sinyal üretiminde uygulanır
    const kasa = K.kasa_tl + window.kasaKZ();

    // özet
    $('#i-kasa').textContent = tl(kasa);
    const kz = $('#i-kasa-kz'); kz.textContent = tlS(kasa - K.kasa_tl) + ' kapanan işlemler' + (acik.length ? ` · açık işlemler ${tlS(acikKZ)}` : ''); renk(kz, kasa - K.kasa_tl);
    $('#i-acik-sayi').textContent = `${acik.length}/${K.kurallar.max_acik}` + (bekleyen.length ? ` · ${bekleyen.length} emir` : '');
    const hk = $('#i-hafta'); hk.textContent = tlS(FR.haftaKZ); renk(hk, FR.haftaKZ);
    const fr = $('#i-fren'); fr.replaceChildren();
    if (FR.yeniIslem) fr.append(E('span', 'fren ok', 'Yeni emir verilebilir'));
    for (const x of FR.liste) fr.append(E('span', 'fren ' + (x.tur === 'dolu' ? 'uyari' : 'dur'), x.metin));
    // Otomatik emir: sunucudaki motor 15 dakikada bir geçerli sinyallere emri kendisi verir (uygulama kapalı olsa da)
    const otoAcik = (() => { try { return localStorage.getItem('kisa_otomatik') !== '0'; } catch (e) { return true; } })();
    { let o = $('#i-oto'); if (!o) { o = E('label', 'row small'); o.id = 'i-oto'; fr.after(o); } o.replaceChildren();
      const c = E('input'); c.type = 'checkbox'; c.checked = otoAcik;
      c.onchange = async () => { try { localStorage.setItem('kisa_otomatik', c.checked ? '1' : '0'); } catch (e) { /* yok */ }
        try { const sb = await window.SBhazir; await sb.from('ayarlar').upsert({ user_id: window.OTURUM?.user?.id, anahtar: 'kisa_otomatik', deger: c.checked ? '1' : '0', guncelleme: new Date().toISOString() }, { onConflict: 'user_id,anahtar' }); } catch (e) { /* yok */ }
        ciz(); };
      o.append(c, ' Otomatik emir (geçerli sinyale motor emri kendisi verir; uygulama kapalı olsa da)'); }

    // veri durumu
    const gun = SAAT?.guncelleme, eskiMi = gun && simdiMs - Date.parse(gun) > 3 * SN.SAAT;
    const vd = $('#i-veri'); vd.className = 'small ' + (eskiMi ? 'uyari-metin' : 'muted');
    vd.textContent = gun ? `Son güncelleme ${saatK(gun)}${eskiMi ? ' (3 saatten eski; otomatik iş gecikmiş olabilir)' : ''} · veri 15 dakikada bir kontrol edilir, 1 saatlik mum kapanınca işlenir · emir sinyalden sonra ${K.kurallar.emir_gecerlilik_saat} saat verilebilir.` : 'Saatlik veri henüz gelmedi.';

    // sinyaller
    const kartlar = $('#i-sinyaller'); kartlar.replaceChildren();
    const gecerlilik = K.kurallar.emir_gecerlilik_saat * SN.SAAT, alinan = new Set(defter.map((t) => t.sinyal_id).filter(Boolean));
    const sinyaller = (SAAT?.kasa?.sinyaller || []).filter((s) => simdiMs < s.ts + gecerlilik && K.stratejiler[s.strateji]?.aktif !== false && insBul(s.kod)).sort((a, b) => b.ts - a.ts);
    for (const s of sinyaller) {
      const ins = insBul(s.kod), st = K.stratejiler[s.strateji], z = KD.buyukluk(s.tetik, s.stop, K);
      const k = E('div', 'box sinyal ' + (s.yon === 1 ? 'al' : 'sat'));
      const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', `${ins.ad} · ${s.yon === 1 ? 'Al' : 'Sat'}`), E('span', 'chip', `${s.strateji} · ${st.ad}`)); k.append(bas);
      k.append(E('p', 'seviye ' + (s.yon === 1 ? 'good' : 'bad'), `${s.yon === 1 ? 'Buy Stop' : 'Sell Stop'} ${fiyatYaz(s.tetik, ins)} · SL ${fiyatYaz(s.stop, ins)} · TP ${fiyatYaz(s.hedef, ins)}${s.strateji === 'T3' ? ' (orta bant, mumla güncellenir)' : ''}`));
      const dl = E('div', 'sinyal-sayi'); const kutu = (a, v) => { const d = E('div'); d.append(E('span', 'lbl', a), E('b', '', v)); dl.append(d); };
      kutu('Büyüklük', z ? tl(z.notional) : '—'); kutu('Risk', z ? tl(z.risk) : '—');
      const kur = usdtry(), bazUsd = ins.tip === 'fx' ? (ins.baz === 'USD' ? 1 : X[ins.baz + 'USD'] ? X[ins.baz + 'USD'].c[X[ins.baz + 'USD'].L - 1] : null) : null;
      if (ins.tip === 'fx' && z && kur && bazUsd) kutu('Lot', (z.notional / kur / bazUsd / 100000).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));
      kutu('Emir için son', saatK(s.ts + gecerlilik)); k.append(dl);
      if (s.gerekce) k.append(E('p', 'small', s.gerekce));
      const et = E('div', 'chips'); for (const [a, v] of Object.entries(s.etiketler || {})) if (a !== 'strateji') et.append(E('span', 'chip', `${SN.ETIKET_AD[a] || a}: ${v}`)); k.append(et);
      const msg = E('p', 'small'); k.append(msg);
      const durum = alinan.has(s.id) ? (defter.find((t) => t.sinyal_id === s.id)?.otomatik ? 'Bu sinyale motor otomatik emir verdi.' : 'Bu sinyale emir verildi.') : s.bastirildi ? `Haber filtresi: ${s.bastirildi.replace(/^haber: /, '')} yakın; bu sinyale emir yok (çetelede ayrıca izleniyor).`
        : !FR.yeniIslem ? 'Fren devrede: yeni emir yok.' : aktif.some((t) => t.kod === s.kod) ? 'Bu enstrümanda açık işlem veya bekleyen emir var.' : null;
      if (durum) { msg.className = 'small muted'; msg.textContent = durum; }
      else {
        if (acik.length >= K.kurallar.max_acik) k.append(E('p', 'small uyari-metin', `Şu an ${acik.length} açık işlem var: emir tetiklense bile yer yoksa aktive edilmez.`));
        if (otoAcik) { const ol = K.kurallar.oto_enstruman; k.append(E('p', 'small', !ol || ol.includes(s.kod) ? 'Otomatik mod: motor bu sinyale en geç 15 dakika içinde emir verir. Beklemek istemezsen şimdi verebilirsin.' : `Otomatik emir yalnız ${ol.join(', ')} için verilir; bu sinyale emir istersen elle ver.`)); }
        const btn = E('button', otoAcik ? 'btn' : 'primary', otoAcik ? 'Şimdi ver' : 'Tek tuşla emri ver'); btn.type = 'button';
        btn.onclick = async () => {
          btn.disabled = true; btn.textContent = 'Fiyat kontrol ediliyor…';
          const c = await canliKontrol(ins, s);
          if (c.durum === 'gecti') { msg.className = 'small bad'; msg.textContent = c.metin; btn.remove(); return; }
          const t = SN.emir(s, ins, K, Date.now());
          if (!t || Date.parse(t.gecerli_mum) > Date.parse(t.gecerli_son)) { msg.className = 'small bad'; msg.textContent = 'Sinyalin süresi doldu.'; btn.remove(); return; }
          Object.assign(t, { id: Date.now().toString(36), emir_tarih: bugun, canli_kontrol: c.durum, canli_not: c.metin, degisti: simdi() });
          const L = defterOku(); L.push(t); defterYaz(L); bulutYaz(t); ciz();
        };
        k.append(btn);
      }
      kartlar.append(k);
    }
    if (!sinyaller.length) kartlar.append(E('p', 'muted small', SAAT ? 'Şu an emir verilebilecek sinyal yok. Yeni sinyal gelince e-posta gelir. İşlem açmamak da sistemin parçası.' : ''));

    // piyasa durumu
    const tb = $('#i-tarama'); tb.replaceChildren();
    for (const ins of K.enstrumanlar) {
      const d = SAAT?.kasa?.enstrumanlar?.[ins.kod]?.durum, tr = E('tr'); const a = E('td'); const lnk = E('button', 'lnk', ins.ad); lnk.type = 'button'; lnk.onclick = () => { git('piyasa'); piyasaBaslat(ins.tv).catch(() => {}); };
      a.append(lnk); if (d?.zaman) a.append(E('span', 'k', 'son mum ' + saatK(d.zaman)));
      tr.append(a, E('td', 'num', d ? okY(d.trend4s) : '—'), E('td', 'num', d ? okY(d.gunluk) : '—'), E('td', 'num', d?.adx ? String(Math.round(d.adx)) : '—'), E('td', 'num', d ? fiyatYaz(d.son, ins) : '—')); tb.append(tr);
    }

    // bekleyen emirler ve açık işlemler
    const ak = $('#i-acik'); ak.replaceChildren();
    if (!takip.length && !bekleyen.length) ak.append(E('p', 'muted small', 'Açık işlem veya bekleyen emir yok.'));
    for (const t of bekleyen) {
      const ins = insBul(t.kod), Xi = X[t.kod], son = Xi ? Xi.c[Xi.L - 1] : null; const k = E('div', 'box islem bekliyor');
      const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', `${t.ad} · bekleyen emir`), E('span', 'chip', `${t.strateji} · ${zK(t.gecerli_mum || t.emir_tarih)}`)); k.append(bas);
      for (const b of t.bacaklar) k.append(E('p', 'seviye ' + (b.yon === 1 ? 'good' : 'bad'), seviyeMetni(b, ins) + (son ? ` · uzaklık %${Math.abs((b.tetik / son - 1) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}` : '')));
      k.append(E('p', 'small muted', t.gecerli_son && t.gecerli_son.length > 10 ? `Geçerli: ${saatK(t.gecerli_mum)} ile ${saatK(Date.parse(t.gecerli_son) + SN.SAAT)} arası. Dolum ve kapanışlar saatlik veriyle otomatik işlenir.` : `Geçerli olduğu mum: ${tarihK(gecerliMum(t))}.`));
      const row = E('div', 'row');
      const tv = E('button', 'btn', 'Grafikte aç'); tv.type = 'button'; tv.onclick = () => { git('piyasa'); piyasaBaslat(ins.tv).catch(() => {}); };
      const ipt = E('button', 'btn', 'Emri iptal et'); ipt.type = 'button';
      ipt.onclick = () => { if (!ipt.dataset.emin) { ipt.dataset.emin = '1'; ipt.textContent = 'İptal için tekrar bas'; return; } const L = defterOku(); const x = L.find((y) => y.id === t.id); if (x) { x.durum = 'iptal'; x.iptal = { tarih: bugun, sebep: 'elle iptal' }; x.degisti = simdi(); defterYaz(L); bulutYaz(x); } ciz(); };
      row.append(tv, ipt); k.append(row); ak.append(k);
    }
    for (const { t, y, anlik } of takip) {
      const ins = insBul(t.kod); const k = E('div', 'box islem');
      const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', `${t.ad} · ${yonYaz(t.yon)}`), E('span', 'chip', `${t.strateji} · ${zK(t.acilis)}`)); k.append(bas);
      const dl = E('div', 'sinyal-sayi'); const kutu = (a, v, ton) => { const d = E('div'); const b = E('b', '', v); if (ton !== undefined) renk(b, ton); d.append(E('span', 'lbl', a), b); dl.append(d); };
      kutu('Giriş', fiyatYaz(t.giris, ins)); kutu('Son', y?.acik ? fiyatYaz(y.acik.fiyat, ins) : '—'); kutu('Stop', fiyatYaz(y?.acik ? y.acik.stop : t.stop, ins));
      kutu('K/Z', anlik ? tlS(anlik.net) : '—', anlik?.net); kutu('R', anlik ? rYaz(anlik.R) : '—', anlik?.R); kutu('Kalan mum', y?.acik ? String(Math.max(0, y.acik.kalan)) : '—');
      k.append(dl);
      if (t.dolum) k.append(E('p', 'small muted', `Emir ${zK(t.dolum.tarih)} mumunda ${fiyatYaz(t.dolum.fiyat, ins)} fiyatından doldu` + (t.dolum.bosluk ? ' (fiyat tetiğin ötesinde açıldığı için kayma oldu).' : '.')));
      if (t.hedef) k.append(E('p', 'small muted', `Hedef (TP): ${fiyatYaz(t.hedef, ins)}${t.strateji === 'T3' ? ' · çıkış orta bantta, her mumda güncellenir' : ''}`));
      if (y?.acik?.basabas) k.append(E('p', 'small good', '1R görüldü: stop giriş fiyatına çekildi.'));
      const btn = E('button', 'btn', 'Elle kapat (kural dışı)'); btn.type = 'button'; btn.onclick = () => islemKapatForm(t, null, y?.acik?.fiyat); k.append(btn);
      ak.append(k);
    }

    // kapananlar
    const kp = $('#i-kapanan'); kp.replaceChildren();
    const kapanan = defter.filter((t) => t.kapanis).sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? 1 : -1));
    $('#i-kapanan-wrap').hidden = !kapanan.length; $('#i-kapanan-bos').hidden = !!kapanan.length;
    const iptalN = defter.filter((t) => t.durum === 'iptal').length; const yerYok = defter.filter((t) => t.durum === 'iptal' && /aktive edilmedi/.test(t.iptal?.sebep || '')).length;
    $('#i-iptal').textContent = iptalN ? `Sonuçlara girmeyen emirler: ` + [iptalN - yerYok ? `${iptalN - yerYok} tanesinde tetik gelmedi veya elle iptal edildi` : '', yerYok ? `${yerYok} tanesi tetiklendi ama yer veya para birimi sınırı yüzünden aktive edilmedi` : ''].filter(Boolean).join(', ') + '.' : '';
    for (const t of kapanan) {
      const tr = E('tr'); const a = E('td'); a.append(E('span', '', `${t.ad} ${t.yon === 1 ? '↑' : '↓'}`), E('span', 'k', `${t.strateji} · ${zK(t.acilis)}–${zK(t.kapanis.tarih)} · ${t.kapanis.sebep}${t.kapanis.kural_disi ? ' (kural dışı)' : ''}`));
      const n = E('td', 'num'); n.append(E('span', '', tlS(t.net)), E('span', 'k', `spread ${Math.round(t.spread_tl)} · taşıma ${Math.round(t.tasima_tl || 0)}`)); renk(n, t.net);
      const r = E('td', 'num', rYaz(t.R)); renk(r, t.R); tr.append(a, n, r); kp.append(tr);
    }

    // değerlendirme
    const D = KD.degerlendir(defter, Object.keys(K.stratejiler)), g = D.genel, kr = K.kurallar;
    const bas = K.baslangic, bit = new Date(bas + 'T00:00:00Z'); bit.setUTCMonth(bit.getUTCMonth() + K.degerlendirme_ay);
    const bitS = bit.toISOString().slice(0, 10), gecen = KD.gunFark(bas, bugun < bas ? bas : bugun);
    const mev = K.kasa_tl * (Math.pow(1 + (window._D?.param?.mevduat_net_yillik ?? 0.29) * 32 / 365, gecen / 32) - 1);
    const kart = (id, v, ton) => { const n = $(id); n.textContent = v; if (ton !== undefined) renk(n, ton); };
    kart('#i-d-toplam', tlS(g.toplam), g.toplam); kart('#i-d-mev', tlS(mev));
    $('#i-d-fark').textContent = `Fark: ${tlS(g.toplam - mev)} · ${tarihK(bas)}–${tarihK(bitS)} (${gecen} gün geçti)`;
    kart('#i-d-n', `${g.n} işlem`); $('#i-d-kaz').textContent = g.n ? `kazanma %${Math.round(g.kazanma)} · ort. ${rYaz(g.ortR)}` : 'henüz kapanan yok';
    kart('#i-d-dd', tlS(g.dusus), g.dusus); $('#i-d-maliyet').textContent = `spread ${Math.round(g.spread)} · taşıma ${Math.round(g.tasima)} TL`;
    const tbs = $('#i-strateji'); tbs.replaceChildren();
    for (const k of Object.keys(K.stratejiler)) {
      const s = D[k], tr = E('tr'); const a = E('td'); a.append(E('span', '', `${k} · ${K.stratejiler[k].ad}`), E('span', 'k', s.n >= kr.strateji_yargi_min_islem ? 'yorum yapılabilir' : `yargı için ${kr.strateji_yargi_min_islem - s.n} işlem daha`));
      const top = E('td', 'num', s.n ? tlS(s.toplam) : '—'); renk(top, s.toplam);
      tr.append(a, E('td', 'num', String(s.n)), E('td', 'num', s.n ? '%' + Math.round(s.kazanma) : '—'), E('td', 'num', s.n ? rYaz(s.ortR) : '—'), top); tbs.append(tr);
    }
    ceteleCiz();
    $('#i-kural-kilit').textContent = g.n >= kr.kural_degisikligi_min_islem ? `${g.n} işlem tamamlandı; kurallar gözden geçirilebilir.` : `Kural değişikliği için en az ${kr.kural_degisikligi_min_islem} işlem gerekir; ${kr.kural_degisikligi_min_islem - g.n} kaldı.`;

    // faiz tablosu
    const ft = $('#i-faiz'); ft.replaceChildren();
    for (const [k, v] of Object.entries(K.faiz.oranlar)) { const tr = E('tr'); tr.append(E('td', '', k), E('td', 'num', '%' + v.oran.toLocaleString('tr-TR')), E('td', 'small muted kaynak', v.kaynak)); ft.append(tr); }
    $('#i-faiz-not').textContent = `${K.faiz.aciklama} Tablo tarihi: ${K.faiz.tarih.split('-').reverse().join('.')}.`;
  }


  // ---------- Çetele: her sinyalin "alınsaydı" sonucu, teknik ve etiket bazında ----------
  let ceteleMod = 'canli';
  function ceteleCiz() {
    const kutu = $('#i-cetele'); if (!kutu) return; kutu.replaceChildren();
    const C = SAAT?.kasa?.cetele; if (!C) { kutu.append(E('p', 'muted small', 'Çetele saatlik veriyle gelir.')); return; }
    const seg = E('div', 'seg'); seg.setAttribute('role', 'group');
    for (const [m, ad] of [['canli', 'Canlı sinyaller'], ['test', 'Geçmiş test (1 yıl)']]) { const b = E('button', '', ad); b.type = 'button'; b.setAttribute('aria-pressed', String(m === ceteleMod)); b.onclick = () => { ceteleMod = m; ceteleCiz(); }; seg.append(b); }
    kutu.append(seg);
    const c = C[ceteleMod], min = K.kurallar.cetele_min_sinyal, g = c.genel;
    const td = SAAT.kasa.test_donemi;
    kutu.append(E('p', 'small muted', ceteleMod === 'test'
      ? `Kuralların ${td ? zK(td[0]) + '–' + zK(td[1]) : 'son 1 yıl'} verisine uygulanması. Taban çizgisidir; canlı sonuçlar bundan ayrı tutulur. Ayarlar bu döneme göre değiştirilmez (geçmişe uydurma olur).`
      : `Sistemin canlı ürettiği her sinyal, sen emir versen de vermesen de "alınsaydı" sonucu ile sayılır; seçim yanlılığı olmaz. Bir teknik ya da etiket en az ${min} dolan sinyalden sonra değerlendirilir.`));
    const ozet = E('p', 'small');
    ozet.append(E('b', '', g.n ? `${g.n} sonuçlanan sinyal: kazanma %${g.kazanma}, ortalama ${rYaz(g.ortR)}, toplam ${rYaz(g.topR)}.` : 'Henüz sonuçlanan sinyal yok.'), document.createTextNode(g.dolmadi ? ` ${g.dolmadi} sinyalde tetik gelmedi.` : ''));
    kutu.append(ozet);
    const sirala = ['strateji', 'formasyon', 'trend4s', 'gunluk', 'temel', 'seans', 'adx', 'haber'];
    for (const k of sirala) {
      const vs = c.etiketler[k]; if (!vs) continue;
      const det = E('details'); if (k === 'strateji') det.open = true; det.append(E('summary', '', SN.ETIKET_AD[k] || k));
      const tw = E('div', 'tablewrap'), tb = E('table'), th = E('tr'); ['', 'Sinyal', 'Kazanma', 'Ort. R', 'Toplam'].forEach((x, i) => th.append(E('th', i ? 'num' : '', x)));
      const thead = E('thead'); thead.append(th); tb.append(thead); const body = E('tbody');
      for (const [v, x] of Object.entries(vs).sort((a, b) => b[1].n - a[1].n)) {
        const tr = E('tr'), a = E('td'); a.append(E('span', '', k === 'strateji' ? `${v} · ${K.stratejiler[v]?.ad || ''}` : v));
        a.append(E('span', 'k', !x.yeterli ? `yargı için ${min - x.n} sinyal daha` : x.zayif ? 'zayıf: kapatma/filtre adayı' : 'yeterli veri, kârlı'));
        if (x.zayif) a.lastChild.classList.add('bad'); else if (x.yeterli) a.lastChild.classList.add('good');
        const o = E('td', 'num', x.n ? rYaz(x.ortR) : '—'); renk(o, x.ortR); const t2 = E('td', 'num', x.n ? rYaz(x.topR) : '—'); renk(t2, x.topR);
        tr.append(a, E('td', 'num', String(x.n) + (x.dolmadi ? ` (+${x.dolmadi})` : '')), E('td', 'num', x.n ? '%' + x.kazanma : '—'), o, t2); body.append(tr);
      }
      tb.append(body); tw.append(tb); det.append(tw); kutu.append(det);
    }
    kutu.append(E('p', 'small muted', 'Parantez içi: tetik gelmeyen sinyal sayısı. R = risk birimi (1R = 50 TL); spread ve taşıma dahil. "Zayıf" etiketi ortalaması eksi olan ve yeterli veriye ulaşan teknikleri gösterir; kapatma kararı haftalık raporda birlikte verilir.'));
    // senin işlemlerin ve uyum
    const defter = defterOku(), canli = (SAAT.kasa.sinyaller || []).filter((x) => !x.bastirildi);
    const alinan = defter.filter((t) => t.sinyal_id).length, kuralDisi = defter.filter((t) => t.kapanis?.kural_disi).length;
    kutu.append(E('p', 'small', `Son 14 günde ${canli.length} sinyal geldi, ${defter.filter((t) => t.sinyal_id && canli.some((x) => x.id === t.sinyal_id)).length} tanesine emir verdin. Toplam ${alinan} sistem emri, ${kuralDisi} kural dışı elle kapatma.`));
  }

  // ---------- Ana portföy işlemleri (orta/uzun vade) ----------
  const VADE = { kisa: 'Kısa vade', orta: 'Orta vade (4 saatlik trend + temel)', uzun: 'Uzun vade (günlük trend + temel)' };
  let pfTur = 'al';
  function ceyrekBasi(bugun) {
    const d = new Date(bugun + 'T00:00:00Z'), y = d.getUTCFullYear(), m = d.getUTCMonth();
    const sonraki = new Date(Date.UTC(m >= 9 ? y + 1 : y, m >= 9 ? 0 : (Math.floor(m / 3) + 1) * 3, 1));
    while ([0, 6].includes(sonraki.getUTCDay()) || sonraki.toISOString().slice(5, 10) === '01-01') sonraki.setUTCDate(sonraki.getUTCDate() + 1);
    return sonraki.toISOString().slice(0, 10);
  }

  // ---------- Vade dağılımı ve orta/uzun vade sinyalleri ----------
  const VADE_VARLIK = { nakit: 'kisa', mevduat: 'kisa', gold: 'orta', usd: 'orta', spy: 'uzun', qqq: 'uzun', btc: 'uzun', eth: 'uzun', bist: 'uzun' };
  const VADE_HEDEF = { kisa: 30, orta: 25, uzun: 45 }, VADE_AD = { kisa: 'Kısa (0–3 ay)', orta: 'Orta (3–12 ay)', uzun: 'Uzun (1 yıl+)' };
  const VADE_ICERIK = { kisa: 'nakit, mevduat, kaldıraçlı kasa', orta: 'altın, dolar', uzun: 'SPY, QQQ, BIST, BTC, ETH' };
  const OYNAK = ['spy', 'qqq', 'btc', 'eth', 'bist'];
  let VS = null;
  const sinir = (x) => Math.max(-2, Math.min(2, x));
  // Teknik puan: haftalık TL fiyatlar, TL mevduata göre (mevduatı geçiyor mu?)
  function teknikPuan(D, v, ufuk, sonTarih) {
    if (v === 'mevduat') return { puan: 0, neden: 'Mevduat için teknik gösterge yok; diğer varlıklar zaten mevduata göre ölçülür.' };
    const rows = D.fiyat.filter((r) => (!sonTarih || r.tarih <= sonTarih) && (new Date(r.tarih + 'T00:00:00Z').getUTCDay() === 5 || r === D.fiyat[D.fiyat.length - 1]));
    const P = rows.map((r) => fiyatTL(v, r)), i = P.length - 1, n = ufuk === 'orta' ? 13 : 40, m = ufuk === 'orta' ? 13 : 52;
    if (i < Math.max(n, m)) return { puan: 0, neden: 'Yeterli fiyat geçmişi yok.' };
    const ort = P.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n;
    const mevG = mevduatBuyume(rows[i - m].tarih, rows[i].tarih) - 1, getiri = P[i] / P[i - m] - 1, fark = getiri - mevG;
    let puan = (P[i] > ort ? 1 : -1), parca = [`fiyat ${n} haftalık ortalamanın ${P[i] > ort ? 'üstünde' : 'altında'}`];
    if (ufuk === 'orta') {
      puan += fark > 0.03 ? 1 : fark < -0.03 ? -1 : 0; parca.push(`son 13 haftada mevduata göre ${fmt.puan(fark * 100)} puan`);
      const r = KD.rsi(P, 14)[i]; if (r !== null && r > 70) { puan -= 0.5; parca.push(`haftalık RSI ${Math.round(r)} (aşırı alım)`); } else if (r !== null && r < 30) { puan += 0.5; parca.push(`haftalık RSI ${Math.round(r)} (aşırı satım)`); }
    } else {
      puan += fark > 0 ? 1 : -1; parca.push(`son 52 haftada mevduata göre ${fmt.puan(fark * 100)} puan`);
      const zirve = Math.max(...P.slice(i - 51, i + 1)), dd = P[i] / zirve - 1; if (dd < -0.3) { puan -= 0.5; parca.push(`52 haftalık zirveden %${Math.round(-dd * 100)} aşağıda`); }
    }
    return { puan: sinir(puan), neden: parca.join('; ') + '.' };
  }
  const ETIKET = (x) => (x >= 0.75 ? ['Artır', 2] : x >= 0.3 ? ['Hafif artır', 1] : x <= -0.75 ? ['Azalt', -2] : x <= -0.3 ? ['Hafif azalt', -1] : ['Koru', 0]);
  function bilesik(D, v, ufuk, puanlar, sonTarih) {
    const W = VS.agirlik[ufuk], t = teknikPuan(D, v, ufuk, sonTarih), q = puanlar?.[ufuk] || {};
    const bilesen = { teknik: t, makro: q.makro, politik: q.politik, temel: q.temel, mikro: q.mikro };
    let top = 0; for (const [k, w] of Object.entries(W)) top += w * (bilesen[k]?.puan ?? 0);
    return { skor: top, bilesen };
  }
  function vadeSinyalCiz(D, G) {
    // Vade dağılımı
    const vb = { kisa: 0, orta: 0, uzun: 0 };
    for (const x of G.poz) vb[x.kaldirac ? 'kisa' : VADE_VARLIK[x.varlik]] += x.deger;
    const tb = $('#pf-vade-tablo'); tb.replaceChildren();
    for (const k of ['kisa', 'orta', 'uzun']) {
      const pay = vb[k] / G.toplam * 100, sap = pay - VADE_HEDEF[k]; const tr = E('tr'); const a = E('td'); a.append(E('span', '', VADE_AD[k]), E('span', 'k', VADE_ICERIK[k]));
      const sc = E('td', 'num', (Math.abs(sap) < 0.05 ? '' : sap > 0 ? '+' : '−') + Math.abs(sap).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' puan'); if (Math.abs(sap) > 5) sc.classList.add('bad');
      tr.append(a, E('td', 'num', '%' + VADE_HEDEF[k]), E('td', 'num', '%' + pay.toLocaleString('tr-TR', { maximumFractionDigits: 1 })), sc); tb.append(tr);
    }
    if (!VS) return;
    $('#pf-sinyal-tarih').textContent = `Makro, politik, temel ve mikro puanlar ${fmt.tarih(VS.guncelleme)} tarihli (her Pazar güncellenir); teknik puan bugünkü fiyatlarla hesaplandı.`;
    for (const ufuk of ['orta', 'uzun']) {
      const kutu = $('#pf-sinyal-' + ufuk); kutu.replaceChildren();
      const L = Object.keys(VS.varliklar).map((v) => ({ v, ad: D.poz.find((x) => x.varlik === v)?.ad || v, ...bilesik(D, v, ufuk, VS.varliklar[v]) })).sort((a, b) => b.skor - a.skor);
      for (const r of L) {
        const [et, sev] = ETIKET(r.skor), hedef = D.poz.filter((x) => x.varlik === r.v).reduce((s2, x) => s2 + x.tutar_tl, 0) / 1000; // %
        const egilim = Math.max(0, hedef + sev * 1.5);
        const d = E('details', 'vs-satir'); const sm = E('summary');
        const iz = E('div', 'cb-iz cift'); const cb = E('i', 'cb ' + (r.skor >= 0 ? 'pos' : 'neg')); cb.style.width = Math.min(50, Math.abs(r.skor) / 2 * 50) + '%'; cb.style[r.skor >= 0 ? 'left' : 'right'] = '50%'; iz.append(cb);
        sm.append(E('span', 'vs-ad', r.ad), iz, E('span', 'chip vs-' + (sev > 0 ? 'art' : sev < 0 ? 'azal' : 'koru'), et)); d.append(sm);
        const ic = E('div', 'vs-ic');
        ic.append(E('p', 'small', `Bileşik puan ${r.skor >= 0 ? '+' : '−'}${Math.abs(r.skor).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} (−2 ile +2 arası). ` + (sev === 0 ? `Hedef payını (%${hedef.toLocaleString('tr-TR')}) korumak yeterli.` : `Eğilim: hedef payı %${hedef.toLocaleString('tr-TR')} yerine %${egilim.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} civarı. Bu, ±5 puanlık dengeleme bandının içinde kalan bir kaydırmadır.`)));
        const ad = { teknik: 'Teknik', makro: 'Makroekonomik', politik: 'Politik / jeopolitik', temel: 'Temel', mikro: 'Mikro / akış' };
        for (const [k, w] of Object.entries(VS.agirlik[ufuk])) {
          const b = r.bilesen[k] || { puan: 0, neden: '—' }; const p = E('p', 'small vs-bil');
          const pu = E('b', '', (b.puan > 0 ? '+' : b.puan < 0 ? '−' : '') + Math.abs(b.puan).toLocaleString('tr-TR')); renk(pu, b.puan);
          p.append(E('span', 'muted', `${ad[k]} (ağırlık %${Math.round(w * 100)}): `), pu, document.createTextNode(' · ' + b.neden)); ic.append(p);
        }
        if (sev !== 0 && r.v !== 'nakit') {
          const btn = E('button', 'btn sm', `Bu yönde işlem yaz (${ufuk === 'orta' ? 'orta' : 'uzun'} vade)`); btn.type = 'button';
          btn.onclick = () => { document.querySelector(`#pf-tur button[data-t=${sev > 0 ? 'al' : 'sat'}]`).click(); $('#pf-varlik').value = r.v; $('#pf-vade').value = ufuk; $('#pf-gerekce').value = `${ufuk === 'orta' ? 'Orta' : 'Uzun'} vade sinyali: ${et.toLowerCase()} (bileşik ${r.skor.toFixed(2)}). `; portfoyCiz(); $('#pf-tutar').focus(); $('#pf-tutar').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
          ic.append(btn);
        }
        d.append(ic); kutu.append(d);
      }
    }
    // İsabet: 13 hafta önceki orta vade sinyallerinin yönü, sonraki 13 haftada mevduata göre getiriyle tuttu mu?
    const G13 = (VS.gecmis || []).filter((g) => gunFarki(g.tarih, D.fiyat[D.fiyat.length - 1].tarih) >= 91);
    let tut = 0, top = 0;
    for (const g of G13) for (const v of Object.keys(g.puanlar || {})) {
      if (v === 'mevduat') continue;
      const { skor } = bilesik(D, v, 'orta', g.puanlar[v], g.tarih); if (Math.abs(skor) < 0.3) continue;
      const r0 = D.fiyat.filter((r) => r.tarih <= g.tarih).pop(), son = new Date(Date.parse(g.tarih) + 91 * 864e5).toISOString().slice(0, 10), r1 = D.fiyat.filter((r) => r.tarih <= son).pop();
      if (!r0 || !r1) continue; const fark = fiyatTL(v, r1) / fiyatTL(v, r0) - mevduatBuyume(r0.tarih, r1.tarih);
      top++; if (Math.sign(fark) === Math.sign(skor)) tut++;
    }
    $('#pf-isabet').textContent = top >= 5 ? `Orta vade sinyallerinin isabeti: ${top} sinyalin ${tut}'inde (%${Math.round(tut / top * 100)}) yön doğru çıktı. %50 yazı-tura demektir.` : `İsabet ölçümü: sinyallerin 13 hafta sonraki sonuçla karşılaştırılması için geçmiş birikiyor (${(VS.gecmis || []).length} haftalık kayıt).`;
  }

  // ---------- Sistem: orta/uzun vade trend takibi (ana portföy) ----------
  let P = null;
  const UFUK = { orta: 'Orta vade', uzun: 'Uzun vade' };
  function sistemPozlar() {
    const L = window.pdOku(), kapanan = new Set(L.filter((e) => e.sistem?.kapatir).map((e) => e.sistem.kapatir));
    return L.filter((e) => e.sistem?.poz && e.tur === 'al' && !kapanan.has(e.id));
  }
  function firsatPozlar() {
    const L = window.pdOku(), kapanan = new Set(L.filter((e) => e.sistem?.kapatir).map((e) => e.sistem.kapatir));
    return L.filter((e) => e.sistem?.firsat && e.tur === 'al' && !kapanan.has(e.id));
  }
  function sistemUygula(o, msg) {
    const D = window._D, G = guncel(D), son = D.fiyat[D.fiyat.length - 1], bugun = trBugun(); let n = 0;
    const kayit = (tur, varlik, tutar, ek) => { const satir = G.poz.find((x) => x.varlik === varlik && !x.kaldirac); return { id: 'p' + Date.now().toString(36) + (n++), tarih: bugun, fiyat_tarihi: son.tarih, tur, varlik, ad: satir.ad, tutar_tl: tutar, birim: birimFiyat(varlik, son, G.bas), maliyet_tl: tutar * (VARLIK_MALIYET[varlik] || 0) / 100, vade: o.u, gerekce: `Sistem (${UFUK[o.u].toLowerCase()}, ${o.tur === 'al' ? 'giriş' : 'çıkış'}): ${o.d.neden}`, degisti: simdi(), sistem: ek }; };
    const yeni = [];
    if (o.tur === 'firsat_al') {
      const nakit = G.poz.find((x) => x.varlik === 'nakit' && !x.kaldirac).deger, tutar = Math.min(P.firsat.tutar_tl, Math.floor(nakit));
      if (tutar < 100) { msg.className = 'small bad'; msg.textContent = 'Nakit rezervde para kalmadı.'; return; }
      const k = kayit('al', o.v, tutar, { firsat: true, giris_ref: o.f.son }); k.vade = 'orta'; k.gerekce = `Sistem (fırsat alımı, nakit rezerv): ${o.f.neden}`; yeni.push(k);
    } else if (o.tur === 'firsat_sat') {
      const adet = (o.poz.tutar_tl - o.poz.maliyet_tl) / o.poz.birim, deger = Math.floor(adet * birimFiyat(o.v, son, G.bas));
      const k = kayit('sat', o.v, deger, { kapatir: o.poz.id, firsat: true }); k.vade = 'orta'; k.gerekce = `Sistem (fırsat çıkışı): ${o.sebep}`; yeni.push(k); // gelir nakit rezerve döner
    } else if (o.tur === 'firsat_devir') {
      const T0 = JSON.parse(localStorage.getItem('portfoy_defter_v1') || '[]'), x = T0.find((e) => e.id === o.poz.id);
      if (x) { x.sistem = { poz: true, ufuk: o.u, devir: 'firsat', giris_ref: x.sistem?.giris_ref }; x.vade = o.u; x.degisti = simdi(); window.pdYaz(T0); bulutYaz(x, false, 'portfoy_islemleri'); }
      cizPortfoy(D); portfoyCiz(); return;
    } else if (o.tur === 'al') {
      const nakit = G.poz.find((x) => x.varlik === 'nakit' && !x.kaldirac).deger, mev = G.poz.find((x) => x.varlik === 'mevduat').deger;
      const tutar = Math.min(P[o.u].tutar_tl, Math.floor(nakit + mev));
      if (tutar < 100) { msg.className = 'small bad'; msg.textContent = 'TL tarafında (nakit + mevduat) para kalmadı.'; return; }
      if (nakit < tutar) yeni.push(kayit('sat', 'mevduat', Math.ceil(tutar - nakit), { fonlama: true }));
      yeni.push(kayit('al', o.v, tutar, { poz: true, ufuk: o.u }));
    } else {
      const adet = (o.poz.tutar_tl - o.poz.maliyet_tl) / o.poz.birim, deger = Math.floor(adet * birimFiyat(o.v, son, G.bas));
      const s1 = kayit('sat', o.v, deger, { kapatir: o.poz.id, ufuk: o.u }); yeni.push(s1);
      yeni.push(kayit('al', 'mevduat', Math.floor(deger - s1.maliyet_tl), { fonlama: true }));
    }
    const T = JSON.parse(localStorage.getItem('portfoy_defter_v1') || '[]'); T.push(...yeni); window.pdYaz(T);
    yeni.forEach((e) => bulutYaz(e, false, 'portfoy_islemleri'));
    cizPortfoy(D); portfoyCiz();
  }
  function sistemCiz(D, G) {
    const kutu = $('#pf-sistem'); if (!kutu) return; kutu.replaceChildren();
    const V = SAAT?.portfoy?.varliklar;
    if (!V || !P) { kutu.append(E('p', 'muted small', 'Sistem verisi henüz gelmedi.')); return; }
    const son = D.fiyat[D.fiyat.length - 1], pozlar = sistemPozlar(), oneriler = [];
    for (const [v, d] of Object.entries(V)) for (const u of ['orta', 'uzun']) {
      if (!d[u]) continue; const poz = pozlar.find((p) => p.varlik === v && p.sistem.ufuk === u);
      if (!poz && d[u].al) oneriler.push({ tur: 'al', v, u, d: d[u], ad: d.ad });
      if (poz && d[u].sat) oneriler.push({ tur: 'sat', v, u, d: d[u], poz, ad: d.ad });
    }
    // Fırsat alımı (nakit rezerv)
    const fpoz = P.firsat ? firsatPozlar() : [];
    if (P.firsat) {
      for (const p of fpoz) {
        const d = V[p.varlik], c = SN.firsatCikis(p.sistem.giris_ref, d?.firsat, d?.orta?.al || d?.uzun?.al, P.firsat);
        if (c) oneriler.push({ tur: c.tur === 'devir' ? 'firsat_devir' : 'firsat_sat', v: p.varlik, u: d?.uzun?.al ? 'uzun' : 'orta', poz: p, ad: d?.ad || p.ad, sebep: c.sebep, d: { neden: c.sebep } });
      }
      if (fpoz.length < P.firsat.max_acik) for (const [v, d] of Object.entries(V)) if (d.firsat?.al && !fpoz.some((p) => p.varlik === v)) oneriler.push({ tur: 'firsat_al', v, f: d.firsat, ad: d.ad, d: { neden: d.firsat.neden } });
    }
    for (const o of oneriler) {
      if (o.tur.startsWith('firsat')) {
        const k = E('div', 'box sinyal ' + (o.tur === 'firsat_al' ? 'al' : 'sat'));
        const b = E('div', 'sinyal-bas'); b.append(E('b', '', `${o.ad} · ${o.tur === 'firsat_al' ? 'Fırsat alımı' : o.tur === 'firsat_devir' ? 'Trend takibine devret' : 'Fırsat pozisyonunu kapat'}`), E('span', 'chip', 'Nakit rezerv')); k.append(b);
        const tutar = o.tur === 'firsat_al' ? Math.min(P.firsat.tutar_tl, G.poz.find((x) => x.varlik === 'nakit' && !x.kaldirac).deger) : Math.floor((o.poz.tutar_tl - o.poz.maliyet_tl) / o.poz.birim * birimFiyat(o.v, son, G.bas));
        k.append(E('p', 'seviye', o.tur === 'firsat_al' ? `Alış: ${tl(tutar)} · para nakit rezervden · anlık fiyattan` : o.tur === 'firsat_devir' ? `Pozisyon (${tl(tutar)}) satılmaz; çıkışı artık trend kurallarına bağlanır.` : `Satış: ${tl(tutar)} · gelir nakit rezerve döner`));
        k.append(E('p', 'small', o.d.neden));
        if (o.tur === 'firsat_al') k.append(E('p', 'small muted', `Çıkış: fiyat 50 günlük ortalamaya dönünce kâr al; girişten %${P.firsat.stop_pct} daha düşerse stop; temel puan ${P.firsat.temel_cikis} altına inerse çık; trend sistemi de alım verirse trend takibine devredilir.`));
        const msg = E('p', 'small'); const btn = E('button', 'primary', 'Tek tuşla uygula'); btn.type = 'button';
        btn.onclick = () => { if (!btn.dataset.emin) { btn.dataset.emin = '1'; btn.textContent = o.tur === 'firsat_devir' ? 'Onayla: devret' : `Onayla: ${tl(tutar)} ${o.tur === 'firsat_al' ? 'al' : 'sat'}`; return; } btn.disabled = true; sistemUygula(o, msg); };
        k.append(btn, msg); kutu.append(k); continue;
      }
      const k = E('div', 'box sinyal ' + (o.tur === 'al' ? 'al' : 'sat'));
      const b = E('div', 'sinyal-bas'); b.append(E('b', '', `${o.ad} · ${o.tur === 'al' ? 'Al' : 'Sat (pozisyonu kapat)'}`), E('span', 'chip', UFUK[o.u])); k.append(b);
      const tutar = o.tur === 'al' ? P[o.u].tutar_tl : Math.floor((o.poz.tutar_tl - o.poz.maliyet_tl) / o.poz.birim * birimFiyat(o.v, son, G.bas));
      k.append(E('p', 'seviye', `${o.tur === 'al' ? 'Alış' : 'Satış'}: ${tl(tutar)} · ${o.tur === 'al' ? 'para önce nakit rezervden, yetmezse mevduattan' : 'gelir mevduata döner'} · anlık fiyattan`));
      k.append(E('p', 'small', o.d.neden));
      if (o.tur === 'al') k.append(E('p', 'small muted', `Çıkış koşulu: ${o.u === 'orta' ? '4 saatlik' : 'günlük'} kapanış ${P[o.u].cikis_mum} kez üst üste 200'lük ortalamanın altına inerse, kısa ortalama uzunun altına geçerse ya da temel puan ${P[o.u].cikis_temel.toLocaleString('tr-TR')} altına düşerse. Süre sınırı yok.`));
      const msg = E('p', 'small'); const btn = E('button', 'primary', 'Tek tuşla uygula'); btn.type = 'button';
      btn.onclick = () => { if (!btn.dataset.emin) { btn.dataset.emin = '1'; btn.textContent = `Onayla: ${tl(tutar)} ${o.tur === 'al' ? 'al' : 'sat'}`; return; } btn.disabled = true; sistemUygula(o, msg); };
      k.append(btn, msg); kutu.append(k);
    }
    if (!oneriler.length) kutu.append(E('p', 'muted small', 'Şu an sistem önerisi yok. Koşul oluşunca e-posta gelir.'));
    // açık sistem pozisyonları
    if (pozlar.length) {
      kutu.append(E('h3', '', 'Sistem pozisyonları'));
      for (const p of pozlar) {
        const d = V[p.varlik]?.[p.sistem.ufuk], deger = (p.tutar_tl - p.maliyet_tl) / p.birim * birimFiyat(p.varlik, son, G.bas);
        const mevKarsi = p.tutar_tl * mevduatBuyume(p.fiyat_tarihi, son.tarih), fark = deger - mevKarsi;
        const k = E('div', 'box islem'); const b = E('div', 'sinyal-bas'); b.append(E('b', '', `${p.ad} · ${UFUK[p.sistem.ufuk]}`), E('span', 'chip', tarihK(p.tarih))); k.append(b);
        const pp = E('p', 'small'); pp.append(document.createTextNode(`${tl(p.tutar_tl)} → ${tl(deger)} · mevduata göre `)); const f = E('b', '', tlS(fark)); renk(f, fark); pp.append(f); k.append(pp);
        k.append(E('p', 'small muted', d ? `Şimdi: ${d.neden}${d.sat ? ' Çıkış koşulu oluştu.' : ' Çıkış koşulu yok; pozisyon taşınıyor.'}` : 'Durum verisi yok.'));
        kutu.append(k);
      }
    }
    if (fpoz.length) {
      kutu.append(E('h3', '', 'Fırsat pozisyonları (nakit rezerv)'));
      for (const p of fpoz) {
        const d = V[p.varlik], f = d?.firsat, deger = (p.tutar_tl - p.maliyet_tl) / p.birim * birimFiyat(p.varlik, son, G.bas);
        const k = E('div', 'box islem'); const b = E('div', 'sinyal-bas'); b.append(E('b', '', `${p.ad} · fırsat`), E('span', 'chip', tarihK(p.tarih))); k.append(b);
        const pp = E('p', 'small'); pp.append(document.createTextNode(`${tl(p.tutar_tl)} → `)); const f2 = E('b', '', tl(deger)); renk(f2, deger - p.tutar_tl); pp.append(f2); k.append(pp);
        if (f) k.append(E('p', 'small muted', `Hedef (50 günlük ortalama) ${f.sma50 ? f.sma50.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '—'} · stop ${(p.sistem.giris_ref * (1 - P.firsat.stop_pct / 100)).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} · son ${f.son.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} (varlığın kendi fiyatı).`));
        kutu.append(k);
      }
    }
    // durum tablosu
    const tw = E('div', 'tablewrap'), tb = E('table'), th = E('tr'); ['Varlık', 'Orta: trend', 'Orta: temel', 'Uzun: trend', 'Uzun: temel', '3 ay tepeden'].forEach((x, i) => th.append(E('th', i ? 'num' : '', x)));
    const thead = E('thead'); thead.append(th); tb.append(thead); const body = E('tbody');
    const pu = (x) => { const t = E('td', 'num', x === null || x === undefined ? '—' : (x > 0 ? '+' : '') + x.toLocaleString('tr-TR', { minimumFractionDigits: 2 })); renk(t, x * 10); return t; };
    for (const [v, d] of Object.entries(V)) { const tr = E('tr'); const fd = E('td', 'num', d.firsat ? '−%' + d.firsat.dusus.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : '—'); if (d.firsat?.al) fd.classList.add('good');
      tr.append(E('td', '', d.ad), E('td', 'num', okY(d.orta?.teknik)), pu(d.orta?.temel), E('td', 'num', okY(d.uzun?.teknik)), pu(d.uzun?.temel), fd); body.append(tr); }
    tb.append(body); tw.append(tb); kutu.append(tw);
    kutu.append(E('p', 'small muted', `Trend, fiyatın TL'ye çevrilip mevduat getirisine bölünmüş hâli üzerinden ölçülür: ↑ "mevduatı geçiyor". Giriş: trend ↑ ve temel puan ≥ +${P.orta.giris_temel.toLocaleString('tr-TR')}. Temel puan haftalık raporda güncellenir (teknik hariç, −1 ile +1 arası). Güncelleme: ${saatK(SAAT.guncelleme)}.`));
    if (P.firsat) kutu.append(E('p', 'small muted', `Fırsat alımı (nakit rezerv): uzun vade temel puan en az +${P.firsat.temel_min.toLocaleString('tr-TR')}, fiyat 3 aylık tepeden en az %${P.firsat.dusus_pct} (kriptoda %${P.firsat.dusus_pct_kripto}) aşağıda, son ${P.firsat.rsi_gun} günde RSI ${P.firsat.rsi_max} altına inmiş ve kapanış dünkü tepenin üstünde. Tutar ${tl(P.firsat.tutar_tl)}, aynı anda en fazla ${P.firsat.max_acik}. Beklerken nakit rezerv para piyasası fonu gibi mevduat getirisinin ~%90'ını kazanır.`));
    const fc = SAAT.portfoy.firsat_cetele;
    if (fc) kutu.append(E('p', 'small', fc.n ? `Fırsat çetelesi (alınsaydı): ${fc.n} kapanan, %${fc.isabet}'i mevduatı geçti, ortalama ${fc.ort_pct > 0 ? '+' : ''}${fc.ort_pct.toLocaleString('tr-TR')}% mevduata göre.` : `Fırsat çetelesi: henüz kapanan yok; ${fc.acik.length} izleniyor.`));
    const c = SAAT.portfoy.cetele;
    if (c) kutu.append(E('p', 'small', c.genel.n ? `Çetele (her öneri alınsaydı): ${c.genel.n} kapanan pozisyon, %${c.genel.isabet}'i mevduatı geçti, ortalama ${c.genel.ort_pct > 0 ? '+' : ''}${c.genel.ort_pct.toLocaleString('tr-TR')}% mevduata göre. ${c.acik.length} öneri hâlâ açık.` : `Çetele: henüz kapanan sistem önerisi yok; ${c.acik.length} öneri izleniyor.`));
  }

  function portfoyCiz() {
    const D = window._D; if (!D || typeof guncel !== 'function') return;
    const G = guncel(D), bugun = trBugun(), son = D.fiyat[D.fiyat.length - 1], bas = G.bas;
    sistemCiz(D, G);
    // hedef ve sapma
    const tb = $('#pf-kova'); tb.replaceChildren(); let asim = [];
    for (const k of G.kovalar) {
      const sap = k.pay - k.hedef_pay; if (Math.abs(sap) > 5) asim.push(k);
      const tr = E('tr'); const sc = E('td', 'num', (Math.abs(sap) < 0.05 ? '' : sap > 0 ? '+' : '−') + Math.abs(sap).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' puan'); if (Math.abs(sap) > 5) sc.classList.add('bad');
      tr.append(E('td', '', k.kova), E('td', 'num', '%' + Math.round(k.hedef_pay)), E('td', 'num', '%' + k.pay.toLocaleString('tr-TR', { maximumFractionDigits: 1 })), sc); tb.append(tr);
    }
    const dn = $('#pf-denge'); dn.replaceChildren();
    if (asim.length) {
      dn.className = 'fren dur'; dn.append(E('b', '', 'Dengeleme önerilir. '));
      const metin = G.kovalar.map((k) => { const fark = (k.pay - k.hedef_pay) / 100 * G.toplam; return Math.abs(fark) < 500 ? null : `${k.kova}: ${fark > 0 ? 'yaklaşık ' + tl(fark) + ' azalt' : 'yaklaşık ' + tl(-fark) + ' artır'}`; }).filter(Boolean).join(' · ');
      dn.append(document.createTextNode(metin + '. Satışları nakit rezerve alır, oradan alım yaparsın.'));
    } else { dn.className = 'fren ok'; dn.textContent = `Bütün kovalar hedefin ±5 puan içinde. Sonraki çeyrek kontrolü: ${tarihK(ceyrekBasi(bugun))}.`; }

    vadeSinyalCiz(D, G);

    // form bilgisi
    const v = $('#pf-varlik').value, nakit = G.poz.find((x) => x.varlik === 'nakit' && !x.kaldirac), hedefSatir = G.poz.find((x) => x.varlik === v && !x.kaldirac);
    const birim = birimFiyat(v, son, bas), mal = VARLIK_MALIYET[v] || 0;
    $('#pf-bilgi').textContent = `${pfTur === 'al' ? 'Kullanılabilir nakit: ' + tl(nakit.deger) : 'Bu varlıkta: ' + tl(hedefSatir.deger)} · Fiyat ${fmt.tarih(son.tarih)} kapanışı · İşlem maliyeti %${mal.toLocaleString('tr-TR')}` + (v === 'mevduat' && pfTur === 'sat' ? ' · Not: vadesi dolmadan bozulan mevduatta gerçekte faiz kaybı olur, burada hesaba katılmaz.' : '');

    // geçmiş
    const L = window.pdOku().sort((a, b) => (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : (a.degisti < b.degisti ? 1 : -1)));
    const gl = $('#pf-gecmis'); gl.replaceChildren();
    if (!L.length) gl.append(E('p', 'muted small', 'Henüz portföy işlemi yok. Başlangıç dağılımı olduğu gibi duruyor.'));
    for (const e of L) {
      const k = E('div', 'box pf-islem ' + (e.tur === 'al' ? 'al' : 'sat'));
      const b = E('div', 'sinyal-bas'); b.append(E('b', '', e.tur === 'aktar' ? `Aktarım · ${e.ad} → kaldıraçlı kasa · ${tl(e.tutar_tl - e.maliyet_tl)}` : `${e.tur === 'al' ? 'Alış' : 'Satış'} · ${e.ad} · ${tl(e.tutar_tl)}`), E('span', 'chip', `${tarihK(e.tarih)} · ${VADE[e.vade] ? e.vade : ''}`)); k.append(b);
      const simdikiBirim = birimFiyat(e.varlik, son, bas), deg = (simdikiBirim / e.birim - 1) * 100;
      const p = E('p', 'small'); p.append(document.createTextNode(`O günden bu yana ${e.ad.toLowerCase()} fiyatı `)); const sp = E('b', '', fmt.pct(Math.round(deg * 10) / 10)); renk(sp, deg); p.append(sp);
      p.append(document.createTextNode(e.tur === 'al' ? ' (alış için iyi olan yukarı).' : ' (satış için iyi olan aşağı).'));
      if (e.tur === 'aktar') p.replaceChildren(document.createTextNode(`${e.ad} satıldı (${tl(e.tutar_tl)}, maliyet ${tl(e.maliyet_tl)}); net tutar kaldıraçlı kasaya geçti.`)); k.append(p);
      k.append(E('p', 'small muted', `Vade: ${VADE[e.vade] || '—'} · Gerekçe: ${e.gerekce}`));
      const ay = { kisa: 3 }[e.vade]; if (ay && !e.sistem) { const due = new Date(e.tarih + 'T00:00:00Z'); due.setUTCMonth(due.getUTCMonth() + ay); const ds = due.toISOString().slice(0, 10);
        k.append(E('p', 'small ' + (ds <= bugun ? 'uyari-metin' : 'muted'), ds <= bugun ? `Vadesi geldi (${tarihK(ds)}): gerekçen tuttu mu? Pozisyonu koru, artır ya da kapat; kararını yeni bir işlemle kaydet.` : `${e.vade === 'uzun' ? 'Yıllık kontrol' : 'Vade sonu'}: ${tarihK(ds)}`)); }
      const sil = E('button', 'btn sm', 'Sil'); sil.type = 'button';
      sil.onclick = () => { if (!sil.dataset.emin) { sil.dataset.emin = '1'; sil.textContent = 'Silmek için tekrar bas'; return; } const T = JSON.parse(localStorage.getItem('portfoy_defter_v1') || '[]').filter((x) => x.id !== e.id); window.pdYaz(T); bulutYaz({ ...e, degisti: simdi() }, true, 'portfoy_islemleri'); cizPortfoy(D); portfoyCiz(); };
      k.append(sil); gl.append(k);
    }
    const H = guncel(D, { defterYok: true });
    $('#pf-katki').textContent = L.length ? `Portföy ${tl(G.toplam)}; hiç dokunulmasaydı ${tl(H.toplam)}. İşlemlerin katkısı ${tlS(G.toplam - H.toplam)}.` : '';
  }
  async function portfoyKur() {
    const D = window._D;
    try { VS = await fetch('data/vade_sinyal.json', { cache: 'no-cache' }).then((r) => r.json()); } catch (e) { VS = null; }
    try { P = await fetch('data/sistem_portfoy.json', { cache: 'no-cache' }).then((r) => r.json()); } catch (e) { P = null; }
    const sel = $('#pf-varlik'); sel.replaceChildren();
    for (const x of D.poz.filter((x) => x.varlik !== 'nakit')) { const o = E('option', '', x.ad); o.value = x.varlik; sel.append(o); }
    sel.onchange = portfoyCiz; $('#pf-vade').onchange = portfoyCiz;
    document.querySelectorAll('#pf-tur button').forEach((b) => b.addEventListener('click', () => { pfTur = b.dataset.t; document.querySelectorAll('#pf-tur button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); portfoyCiz(); }));
    $('#pf-kaydet').onclick = () => {
      const D = window._D, G = guncel(D), son = D.fiyat[D.fiyat.length - 1], v = sel.value;
      const tutar = Number(String($('#pf-tutar').value).replace(/\./g, '').replace(',', '.')), gerekce = $('#pf-gerekce').value.trim(), vade = $('#pf-vade').value, msg = $('#pf-mesaj');
      const nakit = G.poz.find((x) => x.varlik === 'nakit' && !x.kaldirac), satir = G.poz.find((x) => x.varlik === v && !x.kaldirac);
      msg.className = 'small bad';
      if (!(tutar >= 100)) { msg.textContent = 'Tutar en az 100 TL olmalı.'; return; }
      if (pfTur === 'al' && tutar > nakit.deger + 0.5) { msg.textContent = `Nakit rezerv yetmiyor (${tl(nakit.deger)}). Önce başka bir varlıktan satış yap.`; return; }
      if (pfTur === 'sat' && tutar > satir.deger + 0.5) { msg.textContent = `Bu varlıkta ${tl(satir.deger)} var.`; return; }
      if (!vade) { msg.textContent = 'Vadeyi seç.'; return; }
      if (gerekce.length < 20) { msg.textContent = 'Gerekçeyi bir cümleyle yaz (en az 20 karakter): neden şimdi, ne bekliyorsun?'; return; }
      const e = { id: 'p' + Date.now().toString(36), tarih: trBugun(), fiyat_tarihi: son.tarih, tur: pfTur, varlik: v, ad: satir.ad, tutar_tl: tutar, birim: birimFiyat(v, son, G.bas), maliyet_tl: tutar * (VARLIK_MALIYET[v] || 0) / 100, vade, gerekce, degisti: simdi() };
      const T = JSON.parse(localStorage.getItem('portfoy_defter_v1') || '[]'); T.push(e); window.pdYaz(T); bulutYaz(e, false, 'portfoy_islemleri');
      $('#pf-tutar').value = ''; $('#pf-gerekce').value = ''; $('#pf-vade').value = ''; msg.className = 'small good'; msg.textContent = `${e.tur === 'al' ? 'Alış' : 'Satış'} kaydedildi.`;
      cizPortfoy(D); portfoyCiz();
    };
    document.querySelectorAll('#islem-mod button').forEach((b) => b.addEventListener('click', () => {
      const m = b.dataset.m; $('#panel-kaldirac').hidden = m !== 'kaldirac'; $('#panel-portfoy').hidden = m !== 'portfoy'; $('#panel-scalp').hidden = m !== 'scalp'; $('#panel-masa').hidden = m !== 'masa'; depo.set('islem_mod', m);
      document.querySelectorAll('#islem-mod button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); if (m === 'portfoy') portfoyCiz();
      if (window.scalpGoster) { window.scalpGoster(m === 'scalp'); if (m === 'scalp') window.scalpCiz(); }
      if (window.masaGoster) { window.masaGoster(m === 'masa'); if (m === 'masa') window.masaCiz(); }
    }));
    { const m = depo.get('islem_mod'); if (m === 'portfoy' || m === 'scalp' || m === 'masa') document.querySelector(`#islem-mod button[data-m=${m}]`).click(); }
    portfoyCiz();
  }

  async function islemBaslat() {
    if (hazir) { ciz(); return; }
    hazir = true;
    const get = (f, bosDeger) => fetch('data/' + f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : bosDeger)).catch(() => bosDeger);
    [K, A] = await Promise.all([get('kaldirac.json', null), get('analiz.json', null)]);
    if (!K) { $('#i-veri').textContent = 'Ayarlar yüklenemedi.'; hazir = false; return; }
    await saatlikYukle();
    // Uygulama açıkken veri 10 dakikadan eskiyse yeniden çek (saatlik iş her saat başı +7 dk)
    document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && Date.now() - saatYuklendi > 10 * 60000) { await saatlikYukle(); ciz(); portfoyCiz(); } });
    setInterval(async () => { if (document.visibilityState === 'visible') { await saatlikYukle(); ciz(); portfoyCiz(); } }, 15 * 60000);
    $('#is-kapat').onclick = sheetKapat;
    $('#islem-sheet').addEventListener('click', (e) => { if (e.target.id === 'islem-sheet') sheetKapat(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sheetKapat(); });
    ciz();
    const pfBekle = () => (window._D ? portfoyKur().catch(() => {}) : setTimeout(pfBekle, 200)); pfBekle();
    bulutBaslat();
  }
  window.islemBaslat = islemBaslat;
}
if (typeof document !== 'undefined' && location.hash === '#islem') window.islemBaslat().catch(() => {});
