'use strict';
// Scalp paneli (EUR/USD, 1 dk). Sinyal, otomatik giriş ve işlem yönetimi sunucudaki motorda (Supabase scalp-motor, her dakika).
// Panel yalnız görüntüler: scalp_durum (son mumlar, yön, ATR, tarama) ve scalp_islemler (defter) 20 sn'de bir okunur.
(() => {
  if (typeof document === 'undefined' || !window.SC) return;
  const SC = window.SC, A = SC.AYAR;
  let SEC = (() => { try { return localStorage.getItem('scalp_ens') || 'EURUSD'; } catch (e) { return 'EURUSD'; } })(), AE = SC.ayar(SEC);
  const ensOf = (x) => x.ens || 'EURUSD';
  const $ = (s) => document.querySelector(s);
  const E = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const tl = (v) => Math.round(v).toLocaleString('tr-TR') + ' TL', tlS = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' TL';
  const fy = (v) => (v == null ? '—' : v.toLocaleString('tr-TR', { minimumFractionDigits: AE.ond, maximumFractionDigits: AE.ond }));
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

  // ---------- Veri (sunucu motoru) ----------
  let DUR = {}, B1 = [], hata = '', zaman = null, calisiyor = false;
  const ED = () => (DUR.ens && DUR.ens[SEC]) || (SEC === 'EURUSD' && DUR.bars ? DUR : {});
  const sb = () => window.SBhazir;
  async function guncelle() {
    if (!gorunur()) return dur();
    try {
      const c = await sb(); if (!c || !c.from) throw new Error('oturum hazır değil');
      const [d, l] = await Promise.all([c.from('scalp_durum').select('veri').maybeSingle(), c.from('scalp_islemler').select('veri').eq('silindi', false)]);
      if (d.error) throw d.error; if (l.error) throw l.error;
      DUR = d.data?.veri || {}; B1 = ED().bars || [];
      // sunucu kaydı esastır; yerelde sunucuya henüz gitmemiş kayıt varsa korunur
      const sun = (l.data || []).map((x) => x.veri), ids = new Set(sun.map((x) => x.id));
      yaz([...sun, ...oku().filter((x) => !ids.has(x.id))]); hata = '';
    } catch (e) { hata = e.message || String(e); }
    ciz();
  }
  function gorunur() { const p = $('#panel-scalp'); return p && !p.hidden && !$('#tab-islem').hidden && document.visibilityState === 'visible' && !document.body.classList.contains('kilitli'); }
  function basla() { if (calisiyor || !gorunur()) return; calisiyor = true; guncelle(); zaman = setInterval(guncelle, 20000); }
  function dur() { calisiyor = false; clearInterval(zaman); }
  document.addEventListener('visibilitychange', () => { if (gorunur()) basla(); else dur(); });
  window.scalpGoster = (ac) => { if (ac) basla(); else dur(); };
  { const t = $('#tab-islem'); if (t) new MutationObserver(() => { if (gorunur()) { basla(); ciz(); } else dur(); }).observe(t, { attributes: true, attributeFilter: ['hidden'] }); }
  new MutationObserver(() => { if (gorunur()) basla(); else dur(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  async function otomatikAyarla(ac) {
    const c = await sb(); if (!c || !c.from) return;
    const { error } = await c.from('ayarlar').upsert({ user_id: window.OTURUM?.user?.id, anahtar: 'scalp_otomatik', deger: ac ? '1' : '0', guncelleme: new Date().toISOString() }, { onConflict: 'user_id,anahtar' });
    if (error) hata = 'Ayar kaydedilemedi: ' + error.message; else DUR.otomatik = ac; ciz();
  }

  // ---------- İşleme: sinyal, açık işlem, çetele ----------
  const kapali = () => B1.slice(0, -1); // son mum oluşuyor
  const usdtry = () => DUR.usdtry || (() => { const f = window._D?.fiyat; const r = f && f[f.length - 1]; return r?.usdtry || 50; })();
  function bugunIslem() { const g = SC.trGun(Date.now()); return islemler().filter((t) => SC.trGun(t.ts) === g); }
  function gunDurum() {
    const L = bugunIslem(), kap = L.filter((t) => t.durum === 'kapali').sort((a, b) => a.cikis_ts - b.cikis_ts);
    let seri = 0; for (let i = kap.length - 1; i >= 0 && kap[i].net_tl < 0; i--) seri++;
    const net = kap.reduce((s, t) => s + t.net_tl, 0);
    const neden = L.length >= A.gunluk_islem ? `günlük ${A.gunluk_islem} işlem doldu` : seri >= A.gunluk_kayip_seri ? `üst üste ${seri} kayıp` : net <= -A.gunluk_zarar_tl ? `günlük zarar ${tl(-net)}` : '';
    return { sayi: L.length, net, seri, bitti: !!neden, neden };
  }
  function islemKapat(x, r) { kaydet({ ...x, ...r, durum: 'kapali', net_tl: +SC.tlKZ(r.net_pip, x.birim, x.usdtry, SC.ayar(ensOf(x)), x.giris).toFixed(2) }); }
  function isleme_gir(s) {
    const B = B1; if (!B.length) return; const mid = B[B.length - 1][4], d = s.yon, A = SC.ayar(ensOf(s));
    const u = usdtry(), b = SC.buyukluk(s.stop_pip, u, A, mid);
    const t = { id: 'i' + Date.now() + (ensOf(s) === 'EURUSD' ? '' : ensOf(s)), tur: 'islem', ens: ensOf(s), sinyal_id: s.id, ts: Date.now(), yon: d, giris: mid, stop_pip: s.stop_pip, stop: mid - d * s.stop_pip * A.pip, hedef: mid + d * A.hedef_r * s.stop_pip * A.pip, birim: b.birim, lot: +b.lot.toFixed(6), usdtry: u, durum: 'acik', seans: s.seans };
    kaydet(t); kaydet({ ...s, alindi: t.id }); ciz();
  }
  function elleKapat(t) { const B = B1; if (!B.length) return; islemKapat(t, { ...SC.kapanis(t, B[B.length - 1][4], Date.now(), 'elle', SC.ayar(ensOf(t))) }); ciz(); }

  // ---------- Çizim ----------
  function grafik(B, acik) {
    const w = 340, h = 150, son = B.slice(-60); if (son.length < 5) return E('div');
    const G = SC.gosterge(B), e20 = G.e20.slice(-60);
    let mn = Math.min(...son.map((b) => b[3])), mx = Math.max(...son.map((b) => b[2]));
    if (acik) { mn = Math.min(mn, acik.stop, acik.hedef); mx = Math.max(mx, acik.stop, acik.hedef); }
    const pad = (mx - mn) * 0.08 || AE.pip, y = (v) => h - (v - mn + pad) / (mx - mn + 2 * pad) * h, bw = w / son.length;
    let s = `<svg viewBox="0 0 ${w} ${h}" class="sc-grafik" preserveAspectRatio="none">`;
    son.forEach((b, i) => { const x = i * bw + bw / 2, up = b[4] >= b[1], c = up ? 'var(--good)' : 'var(--bad)'; s += `<line x1="${x}" x2="${x}" y1="${y(b[2])}" y2="${y(b[3])}" stroke="${c}" stroke-width="1"/><rect x="${x - bw * 0.35}" y="${Math.min(y(b[1]), y(b[4]))}" width="${bw * 0.7}" height="${Math.max(1, Math.abs(y(b[1]) - y(b[4])))}" fill="${c}"/>`; });
    s += `<polyline fill="none" stroke="var(--accent)" stroke-width="1.4" points="${e20.map((v, i) => (v == null ? '' : `${i * bw + bw / 2},${y(v)}`)).join(' ')}"/>`;
    if (acik) for (const [v, c] of [[acik.giris, 'var(--fg)'], [acik.stop, 'var(--bad)'], [acik.hedef, 'var(--good)']]) s += `<line x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${c}" stroke-dasharray="4 3" stroke-width="1"/>`;
    const k = E('div', 'sc-grafik-kutu'); k.innerHTML = s + '</svg>'; return k;
  }
  function ciz() {
    const P = $('#panel-scalp'); if (!P || P.hidden) return;
    P.replaceChildren();
    const kz = window.scalpKZ(), gd = gunDurum(), L = oku(), acik = L.find((x) => x.tur === 'islem' && x.durum === 'acik' && ensOf(x) === SEC);
    const hero = E('div', 'box hero'); hero.append(E('span', 'lbl', 'Scalp hesabı'), E('div', 'buyuk', tl(A.hesap_tl + kz)));
    const alt = E('p', 'small'); alt.textContent = `Bugün ${gd.sayi}/${A.gunluk_islem} işlem · ${tlS(gd.net)}`; renk(alt, gd.net); hero.append(alt);
    if (gd.bitti) hero.append(E('p', 'small bad', `Bugünlük bitti: ${gd.neden}. Sinyaller yalnız çeteleye yazılır.`));
    P.append(hero);
    { const sg = E('div', 'seg sc-ens'); for (const k of Object.keys(SC.ENS)) { const b = E('button', '', SC.ayar(k).ad); b.type = 'button'; b.setAttribute('aria-pressed', String(k === SEC));
        const ac = oku().some((x) => x.tur === 'islem' && x.durum === 'acik' && ensOf(x) === k); if (ac) b.textContent += ' ●';
        b.onclick = () => { SEC = k; AE = SC.ayar(k); try { localStorage.setItem('scalp_ens', k); } catch (e) { /* yok */ } B1 = ED().bars || []; ciz(); }; sg.append(b); } P.append(sg); }
    const E_ = ED(), B = kapali(), son = B1[B1.length - 1];
    // durum satırı
    const ms = Date.now(), sns = SC.seans(ms), yon = E_.yon || { yon: 0 };
    const atrP = E_.atr_pip ?? null, haber = SC.haberYakin(ms, window._D?.analiz?.takvim || [], AE);
    const fiyat = E('div', 'sc-fiyat');
    fiyat.append(E('b', '', son ? fy(son[4]) : '—'), E('span', 'small muted', son ? `alış ${fy(son[4] + AE.masraf_pip / 3 * AE.pip)} · satış ${fy(son[4] - AE.masraf_pip / 3 * AE.pip)} · ${E_.fiyat_ts ? saat(E_.fiyat_ts) : ''}` : 'Motor verisi bekleniyor (seans saatlerinde dakikada bir güncellenir)…'));
    P.append(fiyat);
    if (hata) P.append(E('p', 'bad small', hata));
    if (DUR.hata) P.append(E('p', 'bad small', 'Motor: ' + DUR.hata));
    if (sns && DUR.motor_ts && ms - DUR.motor_ts > 3 * 60000) P.append(E('p', 'bad small', `Motor ${Math.round((ms - DUR.motor_ts) / 60000)} dakikadır güncellenmedi.`));
    { const r = E('label', 'row small sc-oto'), c = E('input'); c.type = 'checkbox'; c.checked = DUR.otomatik !== false; c.onchange = () => otomatikAyarla(c.checked);
      r.append(c, ' Otomatik işlem (geçerli sinyalde motor işlemi kendisi açar; uygulama kapalı olsa da)'); P.append(r); }
    const ch = E('div', 'chips sc-durum');
    const chip = (t, iyi) => { const c = E('span', 'chip ' + (iyi === true ? 'good' : iyi === false ? 'bad' : ''), t); ch.append(c); };
    chip(sns ? `Seans: ${sns}` : `Seans kapalı · ${sonrakiSeans(ms)}`, !!sns);
    chip(yon.yon === 1 ? '15 dk: yukarı (yalnız alış)' : yon.yon === -1 ? '15 dk: aşağı (yalnız satış)' : '15 dk: trend yok', yon.yon ? true : false);
    if (atrP != null) chip(`ATR ${atrP.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ${AE.pip_ad}`, atrP >= AE.atr_min_pip);
    if (haber) chip(`Haber: ${haber.saat} ${haber.baslik}`, false);
    P.append(ch);
    if (B.length > 5) P.append(grafik(B, acik));

    // açık işlem
    if (acik && son) {
      const k = E('div', 'box islem acik-scalp'), r = SC.kapanis(acik, son[4], ms, 'anlık', AE), kzTL = SC.tlKZ(r.net_pip, acik.birim, acik.usdtry, AE, acik.giris);
      const kalan = Math.max(0, Math.round((acik.ts + AE.sure_dk * 60000 - ms) / 60000));
      k.append(E('div', 'sinyal-bas', `${acik.yon === 1 ? 'ALIŞ' : 'SATIŞ'} açık · ${saat(acik.ts)}${acik.otomatik ? ' · otomatik' : ''}`));
      const p = E('p', 'seviye', `${tlS(kzTL)} · ${rY(r.r)} · ${r.net_pip.toLocaleString('tr-TR')} ${AE.pip_ad} (masraf dahil)`); renk(p, kzTL); k.append(p);
      k.append(E('p', 'small muted', `Giriş ${fy(acik.giris)} · ${AE.iz ? `İlk stop ${fy(acik.stop)} · iz süren stop, hedef yok` : `Stop ${fy(acik.stop)} · Hedef ${fy(acik.hedef)}`} · ${acik.lot.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} lot · ${kalan} dk kaldı`));
      const b = E('button', 'btn', 'Şimdi kapat (kural dışı)'); b.type = 'button'; b.onclick = () => { if (!b.dataset.e) { b.dataset.e = 1; b.textContent = 'Emin misin? Tekrar bas'; return; } elleKapat(acik); };
      k.append(b); P.append(k);
    }
    // sinyal
    const sinyal = L.filter((x) => x.tur === 'sinyal' && ensOf(x) === SEC && !x.alindi && x.gecerli && ms - x.ts < 2 * 60000).sort((a, b) => b.ts - a.ts)[0];
    if (sinyal && !acik) {
      const k = E('div', 'box islem sc-sinyal'), b = SC.buyukluk(sinyal.stop_pip, usdtry(), AE, sinyal.giris);
      k.append(E('div', 'sinyal-bas', `${sinyal.yon === 1 ? 'ALIŞ' : 'SATIŞ'} sinyali · ${saat(sinyal.ts)} · ${sinyal.seans}`));
      k.append(E('p', 'small', sinyal.neden));
      k.append(E('p', 'small muted', `Stop ${sinyal.stop_pip.toLocaleString('tr-TR')} ${AE.pip_ad} · ${AE.iz ? 'iz süren stop, hedef yok' : `hedef ${(sinyal.stop_pip * A.hedef_r).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ${AE.pip_ad}`} · ${b.lot.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} lot · risk ${A.risk_tl} TL (masraf dahil) · ${AE.sure_dk} dk süre`));
      if (DUR.otomatik !== false) k.append(E('p', 'small', gd.bitti ? `Bugünlük bitti (${gd.neden}); işlem açılmadı.` : 'Otomatik mod: motor işlemi açıyor…'));
      else { const btn = E('button', 'primary', gd.bitti ? `Bugünlük bitti (${gd.neden})` : `${sinyal.yon === 1 ? 'Al' : 'Sat'} · tek tuş`); btn.type = 'button'; btn.disabled = gd.bitti; btn.onclick = () => isleme_gir(sinyal); k.append(btn); }
      P.append(k);
    } else if (!acik) P.append(E('p', 'muted small sc-bekle', sns ? 'Sinyal bekleniyor. Motor her dakika kapanışında kontrol ediyor.' : `Seans dışı. Motor ${SC.AYAR.seanslar.map((x) => x[0] + '–' + x[1]).join(' ve ')} arasında çalışır.`));
    { const t = E_.tarama || {};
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
    const satirlar = [grup('Geçerli sinyaller (alınsaydı)', (x) => x.gecerli), ...Object.keys(SC.ENS).map((k) => grup('· ' + SC.ayar(k).ad, (x) => x.gecerli && ensOf(x) === k)), grup('· Londra açılışı', (x) => x.gecerli && x.seans === 'Londra açılışı'), grup('· Londra–New York', (x) => x.gecerli && x.seans === 'Londra–New York'),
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
        li.append(E('b', '', `${saat(x.ts)} ${SC.ayar(ensOf(x)).ad} ${x.yon === 1 ? 'ALIŞ' : 'SATIŞ'}`), ` ${x.gecerli ? '' : '(' + x.engel.join(', ') + ') '}${sonucM}${x.alindi ? ' · alındı' : ''}`);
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
  window.scalpCiz = ciz;
})();
