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

  // ---------- Kurallar ----------
  function tara(X, K, i = X.L - 1) {
    const S = K.stratejiler;
    if (i < 60 || X.adx[i] === null || X.atr[i] === null || X.s20[i] === null) return { rejim: null, durum: 'Veri yetersiz', adx: X.adx[i] };
    const adx = X.adx[i], atr = X.atr[i], c = X.c[i];
    let sikisma = false; for (let j = Math.max(0, i - 4); j <= i; j++) if (X.sik[j]) sikisma = true;
    const rejim = sikisma ? 'C' : adx >= 25 ? 'A' : adx <= 20 ? 'B' : null;
    const out = { rejim, adx, rsi: X.r[i], atr, kapanis: c, tarih: X.d[i], sinyal: null, durum: '', haftalik: !!X.haftalik[i] };
    const sinyal = (strateji, yon, stopAtr, hedef, gerekce) => {
      const stop = c - yon * stopAtr * atr;
      out.sinyal = { strateji, yon, giris: c, stop, hedef, gerekce };
    };
    if (rejim === null) { out.durum = 'ADX 20–25 arası: rejim belirsiz, işlem yok'; return out; }
    if (rejim === 'C') {
      const ust = enYuksek(X.h, i - 20, i - 1), alt = enDusuk(X.l, i - 20, i - 1);
      if (c > ust) sinyal('C', 1, S.C.stop_atr, null, `Bollinger sıkışmasından sonra kapanış 20 günlük tepenin (${+ust.toPrecision(6)}) üstünde.`);
      else if (c < alt) sinyal('C', -1, S.C.stop_atr, null, `Bollinger sıkışmasından sonra kapanış 20 günlük dibin (${+alt.toPrecision(6)}) altında.`);
      else out.durum = 'Sıkışma var; 20 günlük tepe/dip kırılımı bekleniyor';
    } else if (rejim === 'A') {
      if (X.s50[i] === null || X.s200[i] === null) { out.durum = 'Trend ölçümü için veri yetersiz'; return out; }
      const yon = X.s50[i] > X.s200[i] ? 1 : -1;
      if (yon === 1 ? c <= X.s200[i] : c >= X.s200[i]) { out.durum = `Ortalamalar ${yon === 1 ? '↑' : '↓'} ama fiyat 200 günlük ortalamanın ${yon === 1 ? 'altında' : 'üstünde'}; işlem yok`; return out; }
      let geri = false; for (let j = i - 4; j <= i; j++) if (yon === 1 ? X.l[j] <= X.e20[j] : X.h[j] >= X.e20[j]) geri = true;
      const tetik = yon === 1 ? c > X.h[i - 1] : c < X.l[i - 1];
      if (geri && tetik) {
        const R = S.A.stop_atr * atr;
        sinyal('A', yon, S.A.stop_atr, c + yon * S.A.hedef_r * R, `Güçlü trend (ADX ${fmtN(adx, 0)}), ${yon === 1 ? '50 > 200 günlük ort.' : '50 < 200 günlük ort.'}; son 5 günde 20 EMA'ya geri çekildi, kapanış önceki günün ${yon === 1 ? 'tepesinin üstünde' : 'dibinin altında'}.`);
      } else out.durum = `Trend ${yon === 1 ? '↑' : '↓'}; ${geri ? 'geri çekildi, dönüş mumu bekleniyor' : '20 EMA\'ya geri çekilme bekleniyor'}`;
    } else {
      const r = X.r[i];
      if (c < X.alt[i] && r < 30) sinyal('B', 1, S.B.stop_atr, X.s20[i], `Yatay piyasa (ADX ${fmtN(adx, 0)}); kapanış alt bandın altında, RSI ${fmtN(r, 0)}.`);
      else if (c > X.ust[i] && r > 70) sinyal('B', -1, S.B.stop_atr, X.s20[i], `Yatay piyasa (ADX ${fmtN(adx, 0)}); kapanış üst bandın üstünde, RSI ${fmtN(r, 0)}.`);
      else out.durum = `Yatay; bant içinde (RSI ${fmtN(r, 0)})`;
    }
    if (out.sinyal) out.durum = 'Sinyal';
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
    const tasima = t.notional * t.tasima_yillik / 100 * gunFark(t.acilis, tarih) / 365;
    const net = brut - t.spread_tl - tasima;
    return { brut, tasima, net, R: net / t.risk };
  }

  // ---------- Açık işlemi takip: stop, hedef, başa baş, karşı uç, zaman ----------
  function yonet(t, X, K) {
    const S = K.stratejiler[t.strateji]; const y = t.yon;
    let i0 = X.d.findIndex((d) => d > t.acilis); if (i0 < 0) i0 = X.L;
    let stop = t.stop, basabas = false; const R1 = Math.abs(t.giris - t.stop);
    for (let i = i0; i < X.L; i++) {
      const tut = i - i0 + 1, lo = X.l[i], hi = X.h[i], op = X.o[i];
      let efStop = stop;
      if (t.strateji === 'C' && i >= 10) { const uc = y === 1 ? enDusuk(X.l, i - 10, i - 1) : enYuksek(X.h, i - 10, i - 1); efStop = y === 1 ? Math.max(stop, uc) : Math.min(stop, uc); }
      const sebepStop = efStop !== stop ? '10 günlük karşı uç' : basabas ? 'başa baş stop' : 'stop';
      if (y === 1 ? op <= efStop : op >= efStop) return { kapat: { tarih: X.d[i], fiyat: op, sebep: sebepStop + ' (boşlukla açılış)' } };
      if (y === 1 ? lo <= efStop : hi >= efStop) return { kapat: { tarih: X.d[i], fiyat: efStop, sebep: sebepStop } };
      if (t.strateji === 'A' && t.hedef && (y === 1 ? hi >= t.hedef : lo <= t.hedef)) return { kapat: { tarih: X.d[i], fiyat: t.hedef, sebep: 'hedef (2R)' } };
      if (t.strateji === 'B' && i > 0 && X.s20[i - 1] !== null) { const m = X.s20[i - 1]; if (y === 1 ? hi >= m : lo <= m) return { kapat: { tarih: X.d[i], fiyat: m, sebep: 'orta bant' } }; }
      if (t.strateji === 'A' && !basabas && (y === 1 ? hi >= t.giris + R1 * S.basabas_r : lo <= t.giris - R1 * S.basabas_r)) { basabas = true; stop = t.giris; }
      if (tut >= S.zaman_gun) return { kapat: { tarih: X.d[i], fiyat: X.c[i], sebep: `zaman stopu (${S.zaman_gun} gün)` } };
    }
    const son = X.L - 1, tut = Math.max(0, X.L - i0);
    return { acik: { fiyat: X.c[son], tarih: X.d[son], stop, basabas, tutulan: tut, kalan: S.zaman_gun - tut } };
  }

  // ---------- Frenler ----------
  function frenler(defter, bugun, K, olaylar, yuksekKova) {
    const k = K.kurallar, kapanan = defter.filter((t) => t.kapanis).sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? -1 : 1));
    const acik = defter.filter((t) => !t.kapanis);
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
    const yarin = new Date(bd); yarin.setUTCDate(bd.getUTCDate() + 1); const yarinS = yarin.toISOString().slice(0, 10);
    const olay = (olaylar || []).filter((e) => e.onem === 3 && e.tarih === yarinS);
    if (olay.length) F.push({ tur: 'dur', metin: `Yarın ●●● olay: ${olay.map((e) => e.baslik).join(', ')}. Bu akşam yeni işlem yok.` });
    if (acik.length >= k.max_acik) F.push({ tur: 'dolu', metin: `${acik.length} açık işlem var (en fazla ${k.max_acik}).` });
    return { liste: F, haftaKZ, acik: acik.length, yeniIslem: !F.some((f) => f.tur !== 'bilgi') };
  }

  // Aynı akşam yer sayısından fazla sinyal varsa ADX'i yüksek olan seçilir.
  function sec(sinyaller, acikKodlar, yer) {
    const uygun = sinyaller.filter((s) => !acikKodlar.includes(s.kod)).sort((a, b) => b.adx - a.adx);
    return { secilen: uygun.slice(0, Math.max(0, yer)).map((s) => s.kod), elenen: uygun.slice(Math.max(0, yer)).map((s) => s.kod) };
  }

  function degerlendir(defter) {
    const k = defter.filter((t) => t.kapanis);
    const ozet = (L) => {
      const n = L.length, kaz = L.filter((t) => t.net > 0).length, top = L.reduce((s, t) => s + t.net, 0), Rt = L.reduce((s, t) => s + t.R, 0);
      return { n, kazanma: n ? kaz / n * 100 : null, toplam: top, ortR: n ? Rt / n : null, spread: L.reduce((s, t) => s + t.spread_tl, 0), tasima: L.reduce((s, t) => s + (t.tasima_tl || 0), 0) };
    };
    let tepe = 0, kum = 0, dd = 0;
    for (const t of [...k].sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? -1 : 1))) { kum += t.net; tepe = Math.max(tepe, kum); dd = Math.min(dd, kum - tepe); }
    return { genel: { ...ozet(k), dusus: dd }, A: ozet(k.filter((t) => t.strateji === 'A')), B: ozet(k.filter((t) => t.strateji === 'B')), C: ozet(k.filter((t) => t.strateji === 'C')) };
  }

  return { sma, ema, rsi, atrAdx, stdev, hesapla, tara, buyukluk, spreadTL, tasimaYillik, sonuc, yonet, frenler, sec, degerlendir, gunFark };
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
  function sbYukle() {
    if (sb) return Promise.resolve(sb);
    return new Promise((ok, hata) => {
      const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      sc.onload = () => { sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'portfoy_oturum' } }); ok(sb); };
      sc.onerror = () => hata(new Error('Bağlantı kütüphanesi yüklenemedi'));
      document.head.append(sc);
    });
  }
  function bulutDurum(m, kotu) { const n = document.querySelector('#b-durum'); if (n) { n.textContent = m; n.classList.toggle('bad', !!kotu); } }
  async function bulutYaz(t, silindi) {
    if (!sb || !oturum) return;
    const { error } = await sb.from('islemler').upsert({ id: t.id, veri: t, silindi: !!silindi, degisti: t.degisti || simdi() }, { onConflict: 'user_id,id' });
    bulutDurum(error ? 'Buluta yazılamadı: ' + error.message : 'Eşitlendi · ' + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }), !!error);
  }
  async function esitle() {
    if (!sb || !oturum) return;
    bulutDurum('Eşitleniyor…');
    const { data, error } = await sb.from('islemler').select('id, veri, silindi, degisti');
    if (error) { bulutDurum('Eşitleme hatası: ' + error.message, true); return; }
    const yerel = defterOku(), harita = new Map(yerel.map((t) => [t.id, t])), sunucu = new Map(data.map((r) => [r.id, r]));
    for (const r of data) {
      const l = harita.get(r.id), sd = r.degisti, ld = l?.degisti || '';
      if (r.silindi) { if (l && ld <= sd) harita.delete(r.id); } else if (!l || ld < sd) harita.set(r.id, { ...r.veri, degisti: sd });
    }
    const gonder = [...harita.values()].filter((t) => { const r = sunucu.get(t.id); return !r || (t.degisti || '') > r.degisti; });
    for (const t of gonder) { if (!t.degisti) t.degisti = simdi(); }
    defterYaz([...harita.values()]);
    if (gonder.length) {
      const { error: e2 } = await sb.from('islemler').upsert(gonder.map((t) => ({ id: t.id, veri: t, silindi: false, degisti: t.degisti })), { onConflict: 'user_id,id' });
      if (e2) { bulutDurum('Buluta yazılamadı: ' + e2.message, true); return; }
    }
    bulutDurum(`Eşitlendi · ${harita.size} işlem · ` + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    if (hazir) ciz();
  }
  function hesapCiz() {
    const g = document.querySelector('#b-giris'), a = document.querySelector('#b-acik');
    g.hidden = !!oturum; a.hidden = !oturum;
    if (oturum) document.querySelector('#b-eposta').textContent = oturum.user.email;
    document.querySelector('#b-ozet').textContent = oturum ? 'Bulutta · ' + oturum.user.email : 'Yalnızca bu cihazda';
  }
  async function bulutBaslat() {
    try {
      await sbYukle();
      const { data } = await sb.auth.getSession(); oturum = data.session; hesapCiz();
      sb.auth.onAuthStateChange((_o, s) => { const ilk = !oturum && s; oturum = s; hesapCiz(); if (ilk) esitle(); });
      if (oturum) await esitle();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && oturum) esitle(); });
    } catch (e) { bulutDurum(e.message, true); }
    const ep = () => document.querySelector('#b-email').value.trim(), sf = () => document.querySelector('#b-sifre').value;
    document.querySelector('#b-gir').onclick = async () => {
      await sbYukle(); bulutDurum('Giriş yapılıyor…');
      const { error } = await sb.auth.signInWithPassword({ email: ep(), password: sf() });
      if (error) bulutDurum(error.message === 'Email not confirmed' ? 'E-posta henüz onaylanmadı: gelen kutundaki onay bağlantısına bas.' : 'Giriş olmadı: ' + error.message, true);
      else document.querySelector('#b-sifre').value = '';
    };
    document.querySelector('#b-kayit').onclick = async () => {
      await sbYukle(); if (sf().length < 8) { bulutDurum('Şifre en az 8 karakter olmalı.', true); return; }
      const { data, error } = await sb.auth.signUp({ email: ep(), password: sf(), options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) bulutDurum('Hesap açılamadı: ' + error.message, true);
      else if (!data.session) bulutDurum('Onay e-postası gönderildi. Bağlantıya bastıktan sonra buraya dönüp "Giriş yap"a bas.');
    };
    document.querySelector('#b-cik').onclick = async () => { await sb.auth.signOut(); oturum = null; hesapCiz(); bulutDurum('Çıkış yapıldı; defter bu cihazda kalmaya devam ediyor.'); };
    document.querySelector('#b-esitle').onclick = () => esitle();
  }

  const trBugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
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

  // ---------- İşlem aç ----------
  function islemAcForm(kod, s) {
    const ins = insBul(kod), F = K.faiz;
    const f = E('form', 'is-form'); f.onsubmit = (e) => e.preventDefault();
    const st = K.stratejiler[s.strateji];
    f.append(E('p', 'small muted', `${st.ad} (${s.strateji}) · ${yonYaz(s.yon)} · sinyal mumu ${tarihK(s.tarih)}`));
    f.append(alan('Giriş fiyatı', +s.giris.toFixed(ins.ondalik + 1), 'giris'), alan('Stop', +s.stop.toFixed(ins.ondalik + 1), 'stop'));
    if (s.hedef) f.append(alan('Hedef', +s.hedef.toFixed(ins.ondalik + 1), 'hedef'));
    const ozet = E('div', 'is-ozet');
    const notA = E('label', 'alan'); notA.append(E('span', 'lbl', 'Not (isteğe bağlı)')); const nt = E('input'); nt.type = 'text'; nt.name = 'not'; notA.append(nt);
    f.append(ozet, notA);
    const hesap = () => {
      const g = sayiHam(f, 'giris'), sp = sayiHam(f, 'stop'); ozet.replaceChildren();
      const b = g && sp ? KD.buyukluk(g, sp, K) : null;
      if (!b || (s.yon === 1 ? sp >= g : sp <= g)) { ozet.append(E('p', 'bad small', 'Stop, girişin ' + (s.yon === 1 ? 'altında' : 'üstünde') + ' olmalı.')); return null; }
      const spr = KD.spreadTL(ins, g, b.notional), ty = KD.tasimaYillik(ins, s.yon, F), gunluk = b.notional * ty / 100 / 365;
      const kur = usdtry();
      const satir = (a, v) => { const d = E('div', 'is-satir'); d.append(E('span', 'muted', a), E('b', '', v)); ozet.append(d); };
      satir('İşlem büyüklüğü', tl(b.notional) + (kur ? ` (≈ $${Math.round(b.notional / kur).toLocaleString('tr-TR')})` : ''));
      const bazUsd = ins.baz === 'USD' ? 1 : X[ins.baz + 'USD'] ? X[ins.baz + 'USD'].c[X[ins.baz + 'USD'].L - 1] : null;
      if (ins.tip === 'fx' && kur && bazUsd) { const baz = b.notional / kur / bazUsd; satir('Lot', (baz / 100000).toLocaleString('tr-TR', { maximumFractionDigits: 3 }) + ` (${Math.round(baz).toLocaleString('tr-TR')} ${ins.baz})`); }
      satir('Stop mesafesi', '%' + (b.stopPct * 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));
      satir('Risk (1R)', tl(b.risk) + (b.tavan ? ' · büyüklük tavanı devrede' : ''));
      satir('Spread maliyeti', tl(spr));
      satir('Taşıma (günlük)', (gunluk >= 0 ? '' : 'gelir ') + Math.abs(gunluk).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' TL · zaman stopuna kadar en fazla ' + tl(Math.abs(gunluk) * st.zaman_gun * 1.4));
      return { g, sp, b, spr, ty };
    };
    f.addEventListener('input', hesap); hesap();
    const kaydet = E('button', 'primary', 'İşlemi deftere yaz'); kaydet.type = 'button';
    kaydet.onclick = () => {
      const h = hesap(); if (!h) return;
      const t = { id: Date.now().toString(36), kod, ad: ins.ad, strateji: s.strateji, yon: s.yon, acilis: trBugun(), sinyal_tarih: s.tarih, giris: h.g, stop: h.sp, hedef: s.hedef ? sayiHam(f, 'hedef') : null, notional: h.b.notional, risk: h.b.risk, spread_tl: h.spr, tasima_yillik: h.ty, gerekce: s.gerekce, not: f.querySelector('[name=not]').value.trim() };
      t.degisti = simdi(); const L = defterOku(); L.push(t); defterYaz(L); sheetKapat(); ciz(); bulutYaz(t);
    };
    const vaz = E('button', 'btn', 'Vazgeç'); vaz.type = 'button'; vaz.onclick = sheetKapat;
    const r = E('div', 'row'); r.append(kaydet, vaz); f.append(r);
    f.append(E('p', 'small muted', 'Demo işlemdir; giriş olarak son kapanış önerilir, istersen o anki fiyatı yaz. Endeks ve altında fiyatlar ETF muadilinden gelir; büyüklük TL olarak hesaplandığı için sonuç aynıdır.'));
    sheet(`${ins.ad} · işlem aç`, [f]);
  }

  // ---------- İşlem kapat ----------
  function islemKapatForm(t, oneri, sonFiyat) {
    const ins = insBul(t.kod);
    const f = E('form', 'is-form'); f.onsubmit = (e) => e.preventDefault();
    f.append(E('p', 'small muted', `${K.stratejiler[t.strateji].ad} · ${yonYaz(t.yon)} · giriş ${fiyatYaz(t.giris, ins)} (${tarihK(t.acilis)})`));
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
      x.kapanis = { tarih: ti.value || trBugun(), fiyat: h.c, sebep: se.value }; x.net = h.r.net; x.R = h.r.R; x.brut = h.r.brut; x.tasima_tl = h.r.tasima; x.degisti = simdi();
      defterYaz(L); bulutYaz(x); sheetKapat(); ciz(); if (window._D && typeof cizPortfoy === 'function') cizPortfoy(window._D);
    };
    const sil = E('button', 'btn', 'Yanlış girildi, sil'); sil.type = 'button';
    sil.onclick = () => { if (sil.dataset.emin) { defterYaz(defterOku().filter((y) => y.id !== t.id)); sheetKapat(); ciz(); bulutYaz({ ...t, degisti: simdi() }, true); } else { sil.dataset.emin = '1'; sil.textContent = 'Silmek için tekrar bas'; } };
    const r = E('div', 'row'); r.append(kaydet, sil); f.append(r);
    sheet(`${t.ad} · işlemi kapat`, [f]);
  }

  // ---------- Çizim ----------
  function ciz() {
    const bugun = trBugun(), defter = defterOku(), acik = defter.filter((t) => !t.kapanis);
    // açık işlemler
    let acikKZ = 0; const takip = acik.map((t) => { const Xi = X[t.kod]; const y = Xi ? KD.yonet(t, Xi, K) : null; let anlik = null; if (y?.acik) { anlik = KD.sonuc(t, y.acik.fiyat, bugun); acikKZ += anlik.net; } return { t, y, anlik }; });
    const FR = KD.frenler(defter, bugun, K, A?.takvim, yuksekKova(acikKZ));
    const kasa = K.kasa_tl + window.kasaKZ();

    // özet
    $('#i-kasa').textContent = tl(kasa);
    const kz = $('#i-kasa-kz'); kz.textContent = tlS(kasa - K.kasa_tl) + ' kapanan işlemler'; renk(kz, kasa - K.kasa_tl);
    $('#i-acik-sayi').textContent = `${acik.length}/${K.kurallar.max_acik}`;
    const hk = $('#i-hafta'); hk.textContent = tlS(FR.haftaKZ); renk(hk, FR.haftaKZ);
    const fr = $('#i-fren'); fr.replaceChildren();
    if (FR.yeniIslem) fr.append(E('span', 'fren ok', 'Yeni işlem açılabilir'));
    for (const x of FR.liste) fr.append(E('span', 'fren ' + (x.tur === 'dolu' ? 'uyari' : 'dur'), x.metin));

    // tarama
    const satirlar = K.enstrumanlar.map((ins) => { const Xi = X[ins.kod]; const s = Xi && Xi.L ? KD.tara(Xi, K) : { rejim: null, durum: 'Veri yok', adx: null }; return { ins, s }; });
    const sinyaller = satirlar.filter((r) => r.s.sinyal).map((r) => ({ kod: r.ins.kod, adx: r.s.adx }));
    const yer = FR.yeniIslem ? K.kurallar.max_acik - acik.length : 0;
    const SC = KD.sec(sinyaller, acik.map((t) => t.kod), yer);
    const sonTarih = satirlar.map((r) => r.s.tarih).filter(Boolean).sort().pop();
    $('#i-veri').textContent = sonTarih ? `Son tamamlanan günlük mumlar (${tarihK(sonTarih)}) · Kontrol saati 21:00–23:00` : 'Günlük mum verisi henüz yok; ilk otomatik güncellemeden sonra dolacak.';

    const kartlar = $('#i-sinyaller'); kartlar.replaceChildren();
    for (const r of satirlar.filter((x) => x.s.sinyal)) {
      const s = { ...r.s.sinyal, tarih: r.s.tarih }, ins = r.ins, st = K.stratejiler[s.strateji];
      const b = KD.buyukluk(s.giris, s.stop, K), ty = KD.tasimaYillik(ins, s.yon, K.faiz);
      const kart = E('div', 'box sinyal ' + (s.yon === 1 ? 'al' : 'sat'));
      const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', `${ins.ad} · ${yonYaz(s.yon)}`), E('span', 'chip', `${s.strateji} · ${st.ad}`)); kart.append(bas);
      const dl = E('div', 'sinyal-sayi');
      const kutu = (a, v) => { const d = E('div'); d.append(E('span', 'lbl', a), E('b', '', v)); dl.append(d); };
      kutu('Giriş', fiyatYaz(s.giris, ins)); kutu('Stop', fiyatYaz(s.stop, ins)); kutu('Hedef', s.hedef ? fiyatYaz(s.hedef, ins) : s.strateji === 'C' ? '10g karşı uç' : '—');
      kutu('Büyüklük', b ? tl(b.notional) : '—'); kutu('Risk', b ? tl(b.risk) : '—'); kutu('Taşıma/gün', b ? (b.notional * ty / 100 / 365).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' TL' : '—');
      kart.append(dl, E('p', 'small', s.gerekce));
      const haftaSonu = [0, 6].includes(new Date(bugun + 'T12:00:00Z').getUTCDay()) && ins.tip !== 'kripto';
      const durum = haftaSonu ? 'Hafta sonu piyasa kapalı; pazartesi akşamı tarama yeni mumla tekrarlanır.' : SC.secilen.includes(ins.kod) ? null : acik.some((t) => t.kod === ins.kod) ? 'Bu enstrümanda zaten açık işlem var.' : !FR.yeniIslem ? 'Fren devrede: bu akşam yeni işlem yok.' : 'Yer yok: aynı akşam ADX\'i daha yüksek sinyal seçildi.';
      if (durum) kart.append(E('p', 'small muted', durum));
      else { const btn = E('button', 'primary', 'İşlemi aç'); btn.type = 'button'; btn.onclick = () => islemAcForm(ins.kod, s); kart.append(btn); }
      kartlar.append(kart);
    }
    if (!sinyaller.length) kartlar.append(E('p', 'muted small', sonTarih ? 'Bu akşam kurallara uyan sinyal yok. İşlem açmamak da sistemin parçası.' : ''));

    const tb = $('#i-tarama'); tb.replaceChildren();
    for (const { ins, s } of satirlar) {
      const tr = E('tr'); const a = E('td'); const lnk = E('button', 'lnk', ins.ad); lnk.type = 'button'; lnk.onclick = () => { git('piyasa'); piyasaBaslat(ins.tv).catch(() => {}); };
      a.append(lnk); if (ins.veri) a.append(E('span', 'k', ins.veri + ' verisi' + (s.haftalik ? ' · 40h ort.' : '')));
      const rj = E('td', '', s.rejim ? s.rejim : '—'); if (s.rejim) rj.title = K.stratejiler[s.rejim].ad;
      const d = E('td', 'durum', s.durum || ''); if (s.sinyal) d.classList.add(s.sinyal.yon === 1 ? 'good' : 'bad');
      tr.append(a, rj, E('td', 'num', s.adx === null || s.adx === undefined ? '—' : Math.round(s.adx).toString()), d); tb.append(tr);
    }

    // açık işlemler
    const ak = $('#i-acik'); ak.replaceChildren();
    if (!takip.length) ak.append(E('p', 'muted small', 'Açık işlem yok.'));
    for (const { t, y, anlik } of takip) {
      const ins = insBul(t.kod); const k = E('div', 'box islem');
      const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', `${t.ad} · ${yonYaz(t.yon)}`), E('span', 'chip', `${t.strateji} · ${tarihK(t.acilis)}`)); k.append(bas);
      const dl = E('div', 'sinyal-sayi'); const kutu = (a, v, ton) => { const d = E('div'); const b = E('b', '', v); if (ton !== undefined) renk(b, ton); d.append(E('span', 'lbl', a), b); dl.append(d); };
      kutu('Giriş', fiyatYaz(t.giris, ins)); kutu('Son', y?.acik ? fiyatYaz(y.acik.fiyat, ins) : '—'); kutu('Stop', fiyatYaz(y?.acik ? y.acik.stop : t.stop, ins));
      kutu('K/Z', anlik ? tlS(anlik.net) : '—', anlik?.net); kutu('R', anlik ? rYaz(anlik.R) : '—', anlik?.R); kutu('Kalan gün', y?.acik ? String(Math.max(0, y.acik.kalan)) : '—');
      k.append(dl);
      if (y?.acik?.basabas) k.append(E('p', 'small good', '1R görüldü: stop başa başa çekildi.'));
      if (y?.kapat) k.append(E('p', 'small uyari-metin', `Kural kapanışı: ${y.kapat.sebep}, ${tarihK(y.kapat.tarih)} (${fiyatYaz(y.kapat.fiyat, ins)}). Deftere işle.`));
      const btn = E('button', y?.kapat ? 'primary' : 'btn', y?.kapat ? 'Kapanışı işle' : 'Elle kapat'); btn.type = 'button'; btn.onclick = () => islemKapatForm(t, y?.kapat || null, y?.acik?.fiyat); k.append(btn);
      ak.append(k);
    }

    // kapananlar
    const kp = $('#i-kapanan'); kp.replaceChildren();
    const kapanan = defter.filter((t) => t.kapanis).sort((a, b) => (a.kapanis.tarih < b.kapanis.tarih ? 1 : -1));
    $('#i-kapanan-wrap').hidden = !kapanan.length; $('#i-kapanan-bos').hidden = !!kapanan.length;
    for (const t of kapanan) {
      const tr = E('tr'); const a = E('td'); a.append(E('span', '', `${t.ad} ${t.yon === 1 ? '↑' : '↓'}`), E('span', 'k', `${t.strateji} · ${tarihK(t.acilis)}–${tarihK(t.kapanis.tarih)} · ${t.kapanis.sebep}`));
      const n = E('td', 'num'); n.append(E('span', '', tlS(t.net)), E('span', 'k', `spread ${Math.round(t.spread_tl)} · taşıma ${Math.round(t.tasima_tl || 0)}`)); renk(n, t.net);
      const r = E('td', 'num', rYaz(t.R)); renk(r, t.R); tr.append(a, n, r); kp.append(tr);
    }

    // değerlendirme
    const D = KD.degerlendir(defter), g = D.genel, kr = K.kurallar;
    const bas = K.baslangic, bit = new Date(bas + 'T00:00:00Z'); bit.setUTCMonth(bit.getUTCMonth() + K.degerlendirme_ay);
    const bitS = bit.toISOString().slice(0, 10), gecen = KD.gunFark(bas, bugun < bas ? bas : bugun);
    const mev = K.kasa_tl * (Math.pow(1 + (window._D?.param?.mevduat_net_yillik ?? 0.29) * 32 / 365, gecen / 32) - 1);
    const kart = (id, v, ton) => { const n = $(id); n.textContent = v; if (ton !== undefined) renk(n, ton); };
    kart('#i-d-toplam', tlS(g.toplam), g.toplam); kart('#i-d-mev', tlS(mev));
    $('#i-d-fark').textContent = `Fark: ${tlS(g.toplam - mev)} · ${tarihK(bas)}–${tarihK(bitS)} (${gecen} gün geçti)`;
    kart('#i-d-n', `${g.n} işlem`); $('#i-d-kaz').textContent = g.n ? `kazanma %${Math.round(g.kazanma)} · ort. ${rYaz(g.ortR)}` : 'henüz kapanan yok';
    kart('#i-d-dd', tlS(g.dusus), g.dusus); $('#i-d-maliyet').textContent = `spread ${Math.round(g.spread)} · taşıma ${Math.round(g.tasima)} TL`;
    const tbs = $('#i-strateji'); tbs.replaceChildren();
    for (const k of ['A', 'B', 'C']) {
      const s = D[k], tr = E('tr'); const a = E('td'); a.append(E('span', '', `${k} · ${K.stratejiler[k].ad}`), E('span', 'k', s.n >= kr.strateji_yargi_min_islem ? 'yorum yapılabilir' : `yargı için ${kr.strateji_yargi_min_islem - s.n} işlem daha`));
      const top = E('td', 'num', s.n ? tlS(s.toplam) : '—'); renk(top, s.toplam);
      tr.append(a, E('td', 'num', String(s.n)), E('td', 'num', s.n ? '%' + Math.round(s.kazanma) : '—'), E('td', 'num', s.n ? rYaz(s.ortR) : '—'), top); tbs.append(tr);
    }
    $('#i-kural-kilit').textContent = g.n >= kr.kural_degisikligi_min_islem ? `${g.n} işlem tamamlandı; kurallar gözden geçirilebilir.` : `Kural değişikliği için en az ${kr.kural_degisikligi_min_islem} işlem gerekir; ${kr.kural_degisikligi_min_islem - g.n} kaldı.`;

    // faiz tablosu
    const ft = $('#i-faiz'); ft.replaceChildren();
    for (const [k, v] of Object.entries(K.faiz.oranlar)) { const tr = E('tr'); tr.append(E('td', '', k), E('td', 'num', '%' + v.oran.toLocaleString('tr-TR')), E('td', 'small muted kaynak', v.kaynak)); ft.append(tr); }
    $('#i-faiz-not').textContent = `${K.faiz.aciklama} Tablo tarihi: ${K.faiz.tarih.split('-').reverse().join('.')}.`;
  }

  async function islemBaslat() {
    if (hazir) { ciz(); return; }
    hazir = true;
    const get = (f, bosDeger) => fetch('data/' + f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : bosDeger)).catch(() => bosDeger);
    [K, O, A] = await Promise.all([get('kaldirac.json', null), get('ohlc.json', { enstrumanlar: {} }), get('analiz.json', null)]);
    if (!K) { $('#i-veri').textContent = 'Ayarlar yüklenemedi.'; hazir = false; return; }
    for (const ins of K.enstrumanlar) { const s = O.enstrumanlar[ins.kod]; if (s && s.bar && s.bar.length) X[ins.kod] = KD.hesapla(s); }
    $('#is-kapat').onclick = sheetKapat;
    $('#islem-sheet').addEventListener('click', (e) => { if (e.target.id === 'islem-sheet') sheetKapat(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sheetKapat(); });
    $('#i-disa').onclick = async () => {
      const metin = JSON.stringify(defterOku(), null, 1), ad = `islem-defteri-${trBugun()}.json`;
      try { const dosya = new File([metin], ad, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [dosya] })) { await navigator.share({ files: [dosya], title: 'İşlem defteri' }); return; } } catch (e) { if (e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([metin], { type: 'application/json' })); a.download = ad; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#i-ice').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const L = JSON.parse(await f.text()); if (!Array.isArray(L)) throw new Error('liste değil');
        const mevcut = defterOku(), idler = new Set(mevcut.map((t) => t.id)); let n = 0;
        for (const t of L) if (t && t.id && t.kod && !idler.has(t.id)) { mevcut.push(t); n++; }
        defterYaz(mevcut); $('#i-ice-durum').textContent = `${n} işlem eklendi.`; ciz(); esitle();
      } catch (err) { $('#i-ice-durum').textContent = 'Dosya okunamadı: ' + err.message; }
      e.target.value = '';
    };
    ciz();
    bulutBaslat();
  }
  window.islemBaslat = islemBaslat;
}
if (typeof document !== 'undefined' && location.hash === '#islem') window.islemBaslat().catch(() => {});
