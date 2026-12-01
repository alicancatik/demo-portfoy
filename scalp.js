'use strict';
// Scalp paneli (EUR/USD, 1 dk). Veri yalnız bu panel ekrandayken çekilir: açılışta 500 adet 1 dk ve 260 adet 15 dk mum,
// sonra dakikada bir son 3 mum (1 kredi), 15 dakikada bir son 3 adet 15 dk mum. Twelve Data ücretsiz plan: 8/dk, 800/gün.
(() => {
  if (typeof document === 'undefined' || !window.SC) return;
  const SC = window.SC, A = SC.AYAR, PIP = SC.PIP, TD = 'https://api.twelvedata.com/time_series';
  const $ = (s) => document.querySelector(s);
  const E = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const tl = (v) => Math.round(v).toLocaleString('tr-TR') + ' TL', tlS = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' TL';
  const fy = (v) => (v == null ? '—' : v.toLocaleString('tr-TR', { minimumFractionDigits: 5, maximumFractionDigits: 5 }));
  const rY = (r) => (r == null ? '—' : (r >= 0 ? '+' : '−') + Math.abs(r).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + 'R');
  const saat = (ms) => new Date(ms).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
  const renk = (n, v) => { n.classList.remove('good', 'bad'); if (v > 0) n.classList.add('good'); else if (v < 0) n.classList.add('bad'); };

  // ---------- Defter (yerel + Supabase scalp_islemler) ----------
  const ANAHTAR = 'scalp_defter';
  const oku = () => { try { return JSON.parse(localStorage.getItem(ANAHTAR) || '[]'); } catch (e) { return []; } };
  const yaz = (L) => { try { localStorage.setItem(ANAHTAR, JSON.stringify(L)); } catch (e) { /* dolu */ } };
  window.scOku = oku; window.scYaz = yaz;
  function kaydet(k) { k.degisti = new Date().toISOString(); const L = oku(), i = L.findIndex((x) => x.id === k.id); if (i >= 0) L[i] = k; else L.push(k); yaz(L); if (window.bulutYaz) window.bulutYaz(k, false, 'scalp_islemler').catch(() => {}); }
  const islemler = () => oku().filter((x) => x.tur === 'islem');
  window.scalpKZ = () => islemler().filter((t) => t.durum === 'kapali').reduce((s, t) => s + (t.net_tl || 0), 0);

  // ---------- Veri ----------
  let B1 = [], B15 = [], sonCekim = 0, son15 = 0, zaman = null, hata = '', calisiyor = false;
  const anahtar = () => { try { return localStorage.getItem('td_key'); } catch (e) { return null; } };
  async function seri(aralik, adet) {
    const u = `${TD}?symbol=EUR/USD&interval=${aralik}&outputsize=${adet}&timezone=UTC&apikey=${encodeURIComponent(anahtar())}`;
    const j = await (await fetch(u, { cache: 'no-store' })).json();
    if (j.status === 'error' || !j.values) throw new Error(j.code === 429 ? 'Dakikalık kota doldu, birazdan tekrar denenecek' : (j.message || 'veri gelmedi'));
    return j.values.map((v) => [Date.parse(v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close]).reverse();
  }
  const birlestir = (eski, yeni, sinir) => { const m = new Map(eski.map((b) => [b[0], b])); for (const b of yeni) m.set(b[0], b); return [...m.values()].sort((a, b) => a[0] - b[0]).slice(-sinir); };
  async function guncelle() {
    if (!gorunur()) return dur();
    try {
      const ilk = !B1.length;
      const [y1, y15] = await Promise.all([seri('1min', ilk ? 500 : 3), (ilk || Date.now() - son15 > 15 * 60000) ? seri('15min', ilk ? 260 : 3) : Promise.resolve(null)]);
      B1 = birlestir(B1, y1, 600); if (y15) { B15 = birlestir(B15, y15, 300); son15 = Date.now(); }
      sonCekim = Date.now(); hata = ''; isle();
    } catch (e) { hata = e.message || String(e); }
    ciz();
  }
  function gorunur() { const p = $('#panel-scalp'); return p && !p.hidden && !$('#tab-islem').hidden && document.visibilityState === 'visible' && !document.body.classList.contains('kilitli'); }
  function basla() {
    if (calisiyor || !gorunur()) return; if (!anahtar()) { hata = 'anahtar'; ciz(); return; }
    calisiyor = true; window.scalpAcik = true; guncelle();
    const dongu = () => { zaman = setTimeout(async () => { await guncelle(); if (calisiyor) dongu(); }, 60000 - (Date.now() % 60000) + 4000); }; // her dakikanın 4. saniyesi
    dongu();
  }
  function dur() { calisiyor = false; window.scalpAcik = false; clearTimeout(zaman); }
  document.addEventListener('visibilitychange', () => { if (gorunur()) basla(); else dur(); });
  window.scalpGoster = (ac) => { if (ac) basla(); else dur(); };
  { const t = $('#tab-islem'); if (t) new MutationObserver(() => { if (gorunur()) { basla(); ciz(); } else dur(); }).observe(t, { attributes: true, attributeFilter: ['hidden'] }); }
  new MutationObserver(() => { if (gorunur()) basla(); else dur(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---------- İşleme: sinyal, açık işlem, çetele ----------
  const kapali = () => B1.slice(0, -1); // son mum oluşuyor
  const usdtry = () => { const f = window._D?.fiyat; const r = f && f[f.length - 1]; return r?.usdtry || 50; };
  function bugunIslem() { const g = SC.trGun(Date.now()); return islemler().filter((t) => SC.trGun(t.ts) === g); }
  function gunDurum() {
    const L = bugunIslem(), kap = L.filter((t) => t.durum === 'kapali').sort((a, b) => a.cikis_ts - b.cikis_ts);
    let seri = 0; for (let i = kap.length - 1; i >= 0 && kap[i].net_tl < 0; i--) seri++;
    const net = kap.reduce((s, t) => s + t.net_tl, 0);
    const neden = L.length >= A.gunluk_islem ? `günlük ${A.gunluk_islem} işlem doldu` : seri >= A.gunluk_kayip_seri ? `üst üste ${seri} kayıp` : net <= -A.gunluk_zarar_tl ? `günlük zarar ${tl(-net)}` : '';
    return { sayi: L.length, net, seri, bitti: !!neden, neden };
  }
  function isle() {
    const B = kapali(); if (B.length < 40) return;
    const G = SC.gosterge(B), i = B.length - 1, yon = SC.yon15(B15.filter((b) => b[0] + 900000 <= B[i][0] + 60000));
    const L = oku(), sonS = L.filter((x) => x.tur === 'sinyal').reduce((m, x) => Math.max(m, x.ts), 0);
    const s = SC.degerlendir(B, i, G, yon, window._D?.analiz?.takvim || []);
    // Günlük tarama sayacı: sistem çalışıyor mu, neden sinyal yok?
    try {
      const g = SC.trGun(B[i][0]), T = JSON.parse(localStorage.getItem('scalp_tarama') || '{}'), t = T.gun === g ? T : { gun: g, dk: 0, seans: 0, trendYok: 0, kurulumYok: 0, atrDusuk: 0, son: 0 };
      if (B[i][0] > t.son) {
        t.son = B[i][0]; t.dk++;
        if (SC.seans(B[i][0] + 60000)) { t.seans++; if (!yon.yon) t.trendYok++; else if (!s) t.kurulumYok++; if (G.a[i] != null && G.a[i] / PIP < A.atr_min_pip) t.atrDusuk++; }
        localStorage.setItem('scalp_tarama', JSON.stringify(t));
      }
    } catch (e) { /* yok */ }
    if (s && s.ts > sonS && s.ts - sonS >= A.bekleme_dk * 60000) {
      kaydet({ id: 's' + s.ts, tur: 'sinyal', ...s });
      if (s.gecerli) { try { navigator.vibrate?.([80, 60, 80]); } catch (e) { /* yok */ } }
    }
    // açık işlem ve sonucu belli olmayan sinyaller
    for (const x of oku()) {
      if (x.tur === 'islem' && x.durum === 'acik') { const r = SC.sonuc(B.filter((b) => b[0] >= Math.ceil(x.ts / 60000) * 60000), x); if (r) islemKapat(x, r); }
      if (x.tur === 'sinyal' && x.r == null && !x.belirsiz) {
        const r = SC.sonuc(B.filter((b) => b[0] >= x.ts), x);
        if (r) kaydet({ ...x, ...r }); else if (B.length && B[0][0] > x.ts) kaydet({ ...x, belirsiz: true }); // veri penceresinin dışında kaldı
      }
    }
  }
  function islemKapat(x, r) { kaydet({ ...x, ...r, durum: 'kapali', net_tl: +SC.tlKZ(r.net_pip, x.birim, x.usdtry).toFixed(2) }); }
  function isleme_gir(s) {
    const B = B1; if (!B.length) return; const mid = B[B.length - 1][4], d = s.yon;
    const u = usdtry(), b = SC.buyukluk(s.stop_pip, u);
    const t = { id: 'i' + Date.now(), tur: 'islem', sinyal_id: s.id, ts: Date.now(), yon: d, giris: mid, stop_pip: s.stop_pip, stop: mid - d * s.stop_pip * PIP, hedef: mid + d * A.hedef_r * s.stop_pip * PIP, birim: b.birim, lot: +b.lot.toFixed(4), usdtry: u, durum: 'acik', seans: s.seans };
    kaydet(t); kaydet({ ...s, alindi: t.id }); ciz();
  }
  function elleKapat(t) { const B = B1; if (!B.length) return; islemKapat(t, { ...SC.kapanis(t, B[B.length - 1][4], Date.now(), 'elle'), }); ciz(); }

  // ---------- Çizim ----------
  function grafik(B, acik) {
    const w = 340, h = 150, son = B.slice(-60); if (son.length < 5) return E('div');
    const G = SC.gosterge(B), e20 = G.e20.slice(-60);
    let mn = Math.min(...son.map((b) => b[3])), mx = Math.max(...son.map((b) => b[2]));
    if (acik) { mn = Math.min(mn, acik.stop, acik.hedef); mx = Math.max(mx, acik.stop, acik.hedef); }
    const pad = (mx - mn) * 0.08 || PIP, y = (v) => h - (v - mn + pad) / (mx - mn + 2 * pad) * h, bw = w / son.length;
    let s = `<svg viewBox="0 0 ${w} ${h}" class="sc-grafik" preserveAspectRatio="none">`;
    son.forEach((b, i) => { const x = i * bw + bw / 2, up = b[4] >= b[1], c = up ? 'var(--good)' : 'var(--bad)'; s += `<line x1="${x}" x2="${x}" y1="${y(b[2])}" y2="${y(b[3])}" stroke="${c}" stroke-width="1"/><rect x="${x - bw * 0.35}" y="${Math.min(y(b[1]), y(b[4]))}" width="${bw * 0.7}" height="${Math.max(1, Math.abs(y(b[1]) - y(b[4])))}" fill="${c}"/>`; });
    s += `<polyline fill="none" stroke="var(--accent)" stroke-width="1.4" points="${e20.map((v, i) => (v == null ? '' : `${i * bw + bw / 2},${y(v)}`)).join(' ')}"/>`;
    if (acik) for (const [v, c] of [[acik.giris, 'var(--fg)'], [acik.stop, 'var(--bad)'], [acik.hedef, 'var(--good)']]) s += `<line x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${c}" stroke-dasharray="4 3" stroke-width="1"/>`;
    const k = E('div', 'sc-grafik-kutu'); k.innerHTML = s + '</svg>'; return k;
  }
  function ciz() {
    const P = $('#panel-scalp'); if (!P || P.hidden) return;
    P.replaceChildren();
    const kz = window.scalpKZ(), gd = gunDurum(), L = oku(), acik = L.find((x) => x.tur === 'islem' && x.durum === 'acik');
    const hero = E('div', 'box hero'); hero.append(E('span', 'lbl', 'Scalp hesabı · EUR/USD'), E('div', 'buyuk', tl(A.hesap_tl + kz)));
    const alt = E('p', 'small'); alt.textContent = `Bugün ${gd.sayi}/${A.gunluk_islem} işlem · ${tlS(gd.net)}`; renk(alt, gd.net); hero.append(alt);
    if (gd.bitti) hero.append(E('p', 'small bad', `Bugünlük bitti: ${gd.neden}. Sinyaller yalnız çeteleye yazılır.`));
    P.append(hero);
    if (hata === 'anahtar') { P.append(E('p', 'bad small', 'Canlı veri için Twelve Data anahtarı gerekli (Ayarlar → Fiyatlar).')); return; }
    const B = kapali(), son = B1[B1.length - 1];
    // durum satırı
    const ms = Date.now(), sns = SC.seans(ms), yon = SC.yon15(B15.filter((b) => b[0] + 900000 <= ms)), G = B.length > 20 ? SC.gosterge(B) : null;
    const atrP = G ? G.a[G.a.length - 1] / PIP : null, haber = SC.haberYakin(ms, window._D?.analiz?.takvim || []);
    const fiyat = E('div', 'sc-fiyat');
    fiyat.append(E('b', '', son ? fy(son[4]) : '—'), E('span', 'small muted', son ? `alış ${fy(son[4] + 0.5 * PIP)} · satış ${fy(son[4] - 0.5 * PIP)} · ${sonCekim ? saat(sonCekim) : ''}` : 'Veri bekleniyor…'));
    P.append(fiyat);
    if (hata) P.append(E('p', 'bad small', hata));
    const ch = E('div', 'chips sc-durum');
    const chip = (t, iyi) => { const c = E('span', 'chip ' + (iyi === true ? 'good' : iyi === false ? 'bad' : ''), t); ch.append(c); };
    chip(sns ? `Seans: ${sns}` : `Seans kapalı · ${sonrakiSeans(ms)}`, !!sns);
    chip(yon.yon === 1 ? '15 dk: yukarı (yalnız alış)' : yon.yon === -1 ? '15 dk: aşağı (yalnız satış)' : '15 dk: trend yok', yon.yon ? true : false);
    if (atrP != null) chip(`ATR ${atrP.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} pip`, atrP >= A.atr_min_pip);
    if (haber) chip(`Haber: ${haber.saat} ${haber.baslik}`, false);
    P.append(ch);
    if (B.length > 5) P.append(grafik(B, acik));

    // açık işlem
    if (acik && son) {
      const k = E('div', 'box islem acik-scalp'), r = SC.kapanis(acik, son[4], ms, 'anlık'), kzTL = SC.tlKZ(r.net_pip, acik.birim, acik.usdtry);
      const kalan = Math.max(0, Math.round((acik.ts + A.sure_dk * 60000 - ms) / 60000));
      k.append(E('div', 'sinyal-bas', `${acik.yon === 1 ? 'ALIŞ' : 'SATIŞ'} açık · ${saat(acik.ts)}`));
      const p = E('p', 'seviye', `${tlS(kzTL)} · ${rY(r.r)} · ${r.net_pip.toLocaleString('tr-TR')} pip (masraf dahil)`); renk(p, kzTL); k.append(p);
      k.append(E('p', 'small muted', `Giriş ${fy(acik.giris)} · Stop ${fy(acik.stop)} · Hedef ${fy(acik.hedef)} · ${acik.lot.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} lot · ${kalan} dk kaldı`));
      const b = E('button', 'btn', 'Şimdi kapat (kural dışı)'); b.type = 'button'; b.onclick = () => { if (!b.dataset.e) { b.dataset.e = 1; b.textContent = 'Emin misin? Tekrar bas'; return; } elleKapat(acik); };
      k.append(b); P.append(k);
    }
    // sinyal
    const sinyal = L.filter((x) => x.tur === 'sinyal' && !x.alindi && x.gecerli && ms - x.ts < 2 * 60000).sort((a, b) => b.ts - a.ts)[0];
    if (sinyal && !acik) {
      const k = E('div', 'box islem sc-sinyal'), b = SC.buyukluk(sinyal.stop_pip, usdtry());
      k.append(E('div', 'sinyal-bas', `${sinyal.yon === 1 ? 'ALIŞ' : 'SATIŞ'} sinyali · ${saat(sinyal.ts)} · ${sinyal.seans}`));
      k.append(E('p', 'small', sinyal.neden));
      k.append(E('p', 'small muted', `Stop ${sinyal.stop_pip.toLocaleString('tr-TR')} pip · hedef ${(sinyal.stop_pip * A.hedef_r).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} pip · ${b.lot.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} lot · risk ${A.risk_tl} TL (masraf dahil) · 30 dk süre`));
      const btn = E('button', 'primary', gd.bitti ? `Bugünlük bitti (${gd.neden})` : `${sinyal.yon === 1 ? 'Al' : 'Sat'} · tek tuş`); btn.type = 'button'; btn.disabled = gd.bitti;
      btn.onclick = () => isleme_gir(sinyal); k.append(btn); P.append(k);
    } else if (!acik) P.append(E('p', 'muted small sc-bekle', sns ? 'Sinyal bekleniyor. Her dakika kapanışında kontrol ediliyor.' : 'Seans dışı: sinyal üretilir ama işleme açılmaz, çeteleye yazılır.'));
    { let t = {}; try { t = JSON.parse(localStorage.getItem('scalp_tarama') || '{}'); } catch (e) { /* yok */ }
      if (t.gun === SC.trGun(Date.now()) && t.dk) P.append(E('p', 'small muted', `Bugün ${t.dk} dakika tarandı, ${t.seans}'i seans içinde: ${t.trendYok} dakikada 15 dk trend yoktu, ${t.kurulumYok} dakikada trend vardı ama giriş kurulumu oluşmadı; ${t.atrDusuk} dakikada volatilite eşiğin altındaydı.`)); }

    // puan ve çetele
    P.append(E('h2', '', 'Puan tablosu'));
    const kap = islemler().filter((t) => t.durum === 'kapali'), toplR = kap.reduce((s, t) => s + t.r, 0), kaz = kap.filter((t) => t.r > 0).length;
    const kurala = kap.filter((t) => t.sebep !== 'elle').length, gunler = [...new Set(kap.map((t) => SC.trGun(t.ts)))].sort();
    let seri = 0; for (let i = gunler.length - 1; i >= 0; i--) { const g = gunler[i]; if (kap.some((t) => SC.trGun(t.ts) === g && t.sebep === 'elle')) break; seri++; }
    const kartlar = E('div', 'cards');
    const kart = (l, v, s, ton) => { const c = E('div', 'card'); c.append(E('span', 'lbl', l)); const b = E('span', 'big', v); if (ton !== undefined) renk(b, ton); c.append(b); if (s) c.append(E('span', 'sub muted', s)); kartlar.append(c); };
    kart('Puan', String(Math.round(toplR * 10)), `${kap.length} işlem · ${rY(toplR)}`, toplR);
    kart('Kazanma', kap.length ? '%' + Math.round(kaz / kap.length * 100) : '—', 'başa baş ≈ %52');
    kart('Kural serisi', `${seri} gün`, `${kurala}/${kap.length} işlem kurala uygun`);
    P.append(kartlar);

    P.append(E('h2', '', 'Çetele'));
    const S = L.filter((x) => x.tur === 'sinyal' && x.r != null);
    const grup = (ad, f) => { const g = S.filter(f), n = g.length, ort = n ? g.reduce((s, x) => s + x.r, 0) / n : null, w = n ? g.filter((x) => x.r > 0).length / n : null; return [ad, n, w, ort]; };
    const satirlar = [grup('Geçerli sinyaller (alınsaydı)', (x) => x.gecerli), grup('· Londra açılışı', (x) => x.gecerli && x.seans === 'Londra açılışı'), grup('· Londra–New York', (x) => x.gecerli && x.seans === 'Londra–New York'),
      grup('· RSI çok derin (<20 / >80)', (x) => x.gecerli && (x.rsi_derin < 20 || x.rsi_derin > 80)), grup('Filtreye takılanlar', (x) => !x.gecerli), grup('Aldıkların', (x) => x.gecerli && x.alindi)];
    const tw = E('div', 'tablewrap'), tb = E('table'), th = E('tr'); ['', 'Sinyal', 'Kazanma', 'Ort. R'].forEach((t, i) => th.append(E('th', i ? 'num' : '', t)));
    const thead = E('thead'); thead.append(th); tb.append(thead); const body = E('tbody');
    for (const [ad, n, w, o] of satirlar) { const tr = E('tr'), r = E('td', 'num', o == null ? '—' : rY(o)); renk(r, o); tr.append(E('td', '', ad), E('td', 'num', String(n)), E('td', 'num', w == null ? '—' : '%' + Math.round(w * 100)), r); body.append(tr); }
    tb.append(body); tw.append(tb); P.append(tw);
    P.append(E('p', 'small muted', `Bir sonuca varmak için en az 30 geçerli sinyal gerekiyor (şu an ${S.filter((x) => x.gecerli).length}).`));
    const son10 = L.filter((x) => x.tur === 'sinyal').sort((a, b) => b.ts - a.ts).slice(0, 10);
    if (son10.length) {
      const ul = E('ul', 'sc-liste small');
      for (const x of son10) {
        const li = E('li'), sonucM = x.r != null ? `${x.sebep} ${rY(x.r)}` : x.belirsiz ? 'veri yok' : 'sürüyor';
        li.append(E('b', '', `${saat(x.ts)} ${x.yon === 1 ? 'ALIŞ' : 'SATIŞ'}`), ` ${x.gecerli ? '' : '(' + x.engel.join(', ') + ') '}${sonucM}${x.alindi ? ' · alındı' : ''}`);
        if (x.r != null) renk(li, x.r); ul.append(li);
      }
      P.append(ul);
    }
  }
  function sonrakiSeans(ms) {
    for (let g = 0; g < 4; g++) for (const [a] of A.seanslar) {
      const d = new Date(ms + 3 * 3600e3 + g * 864e5).toISOString().slice(0, 10), t = Date.parse(`${d}T${a}:00+03:00`), gun = new Date(t + 3 * 3600e3).getUTCDay();
      if (t > ms && gun !== 0 && gun !== 6) return `sonraki ${g ? new Date(t).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'short' }) + ' ' : ''}${a}`;
    }
    return '';
  }
  // Panel açıkken sayaç ve anlık K/Z için 15 sn'de bir yeniden çiz (ek istek yok)
  setInterval(() => { if (gorunur()) ciz(); }, 15000);
  window.scalpCiz = ciz;
})();
