'use strict';
// Masa paneli (mikroyapı masası, kâğıt). Sinyal, giriş ve yönetim sunucudaki motorda (Supabase masa-motor, 5 dakikada bir).
// Panel görüntüler: masa_durum (rejim, fiyat, çift eğitimi) ve masa_islemler (sinyaller ve işlemler) 30 sn'de bir okunur.
(() => {
  if (typeof document === 'undefined' || !window.MS) return;
  const MS = window.MS, M = MS.MASA, K = MS.KOL;
  const $ = (s) => document.querySelector(s);
  const E = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const tl = (v) => Math.round(v).toLocaleString('tr-TR') + ' TL', tlS = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' TL';
  const rY = (r) => (r == null ? '—' : (r >= 0 ? '+' : '−') + Math.abs(r).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + 'R');
  const pct = (v, d = 2) => (v == null ? '—' : '%' + (v * 100).toLocaleString('tr-TR', { maximumFractionDigits: d }));
  const zaman = (ms) => new Date(ms).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const renk = (n, v) => { n.classList.remove('good', 'bad'); if (v > 0) n.classList.add('good'); else if (v < 0) n.classList.add('bad'); };
  const sb = () => window.SBhazir;
  let DUR = {}, L = [], hata = '', zmn = null, calisiyor = false;

  function gorunur() { const p = $('#panel-masa'); return p && !p.hidden && !$('#tab-islem').hidden && document.visibilityState === 'visible' && !document.body.classList.contains('kilitli'); }
  async function guncelle() {
    if (!gorunur()) return dur();
    try {
      const c = await sb(); if (!c || !c.from) throw new Error('oturum hazır değil');
      const [d, l] = await Promise.all([c.from('masa_durum').select('veri').maybeSingle(), c.from('masa_islemler').select('veri').eq('silindi', false)]);
      if (d.error) throw d.error; if (l.error) throw l.error;
      DUR = d.data?.veri || {}; L = (l.data || []).map((x) => x.veri); hata = '';
    } catch (e) { hata = e.message || String(e); }
    ciz();
  }
  function basla() { if (calisiyor || !gorunur()) return; calisiyor = true; guncelle(); zmn = setInterval(guncelle, 30000); }
  function dur() { calisiyor = false; clearInterval(zmn); }
  document.addEventListener('visibilitychange', () => { if (gorunur()) basla(); else dur(); });
  window.masaGoster = (ac) => { if (ac) basla(); else dur(); };
  { const t = $('#tab-islem'); if (t) new MutationObserver(() => { if (gorunur()) basla(); else dur(); }).observe(t, { attributes: true, attributeFilter: ['hidden'] }); }
  new MutationObserver(() => { if (gorunur()) basla(); else dur(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  async function ayarYaz(anahtar, deger) {
    const c = await sb(); if (!c || !c.from) return;
    const { error } = await c.from('ayarlar').upsert({ user_id: window.OTURUM?.user?.id, anahtar, deger, guncelleme: new Date().toISOString() }, { onConflict: 'user_id,anahtar' });
    if (error) hata = 'Ayar kaydedilemedi: ' + error.message;
  }
  async function devamEt(kol) { // durmuş kolu (veya masayı) yeniden aç: motor bir sonraki turda okur
    const c = await sb(); const { data } = await c.from('ayarlar').select('deger').eq('anahtar', 'masa_onay').maybeSingle();
    let o = {}; try { o = JSON.parse(data?.deger || '{}'); } catch (e) { o = {}; }
    o[kol] = Date.now(); await ayarYaz('masa_onay', JSON.stringify(o)); ciz();
  }

  function anlikTL(x) {
    if (x.kol === 'range' || x.kol === 'vwap') { const f = DUR.ens?.[x.ens]?.fiyat; return f ? MS.anlik(x, f) : null; }
    return x.anlik_tl ?? null;
  }
  const durumAd = (c) => (c === 1 ? 'AÇIK' : c === 0.5 ? 'YARIM' : 'KAPALI');

  function ciz() {
    const P = $('#panel-masa'); if (!P || P.hidden) return;
    P.replaceChildren();
    const H = MS.hesap(L), ms = Date.now(), acikTL = H.acik.reduce((s, t) => s + (anlikTL(t) || 0), 0);
    // Özet
    const hero = E('div', 'hero');
    hero.append(E('span', 'lbl', `${M.ad} · ${M.mod}`), E('div', 'hero-deger', tl(H.deger + acikTL)));
    const alt = E('div', 'hero-alt'); alt.textContent = `Kapanmış ${tlS(H.deger - M.hesap_tl)} · açık ${tlS(acikTL)} · bugün (UTC) ${tlS(H.gunNet)}`; renk(alt, H.deger + acikTL - M.hesap_tl); hero.append(alt);
    const kartlar = E('div', 'cards i-mini');
    const kart = (l, v, s) => { const c = E('div', 'card'); c.append(E('span', 'lbl', l), E('span', 'big', v)); if (s) c.append(E('span', 'sub muted', s)); kartlar.append(c); };
    kart('Isı', `${Math.round(H.isi)} / ${Math.round(M.isi * H.deger)}`, 'açık risk / tavan (TL)');
    kart('Düşüş', pct(H.dd, 1), `masa durağı %${M.masa_stop * 100}`);
    kart('Nominal', `${(H.nominal / H.deger).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}×`, `tavan ${M.kaldirac}×`);
    hero.append(kartlar);
    if (DUR.masa_durdu) { const p = E('p', 'small bad', 'Masa durdu (zirveden %10 düşüş). Yeni giriş yok; açık işlemlerin korumaları sürüyor. '); const b = E('button', 'btn sm', 'İnceledim, yeniden başlat'); b.type = 'button'; b.onclick = () => devamEt('masa'); p.append(b); hero.append(p); }
    if (H.gunNet <= -M.gunluk_stop * H.deger) hero.append(E('p', 'small bad', `Günlük zarar durağı (%${M.gunluk_stop * 100}) doldu; yeni giriş sonraki UTC gününde.`));
    P.append(hero);
    if (hata) P.append(E('p', 'bad small', hata));
    if (DUR.hata) P.append(E('p', 'bad small', 'Motor: ' + DUR.hata));
    if (!DUR.motor_ts) P.append(E('p', 'muted small', 'Motor verisi bekleniyor (5 dakikada bir çalışır)…'));
    else if (ms - DUR.motor_ts > 12 * 60000) P.append(E('p', 'bad small', `Motor ${Math.round((ms - DUR.motor_ts) / 60000)} dakikadır güncellenmedi.`));
    { const r = E('label', 'row small sc-oto'), c = E('input'); c.type = 'checkbox'; c.checked = DUR.otomatik !== false;
      c.onchange = async () => { await ayarYaz('masa_otomatik', c.checked ? '1' : '0'); DUR.otomatik = c.checked; ciz(); };
      r.append(c, ' Otomatik kâğıt işlem'); P.append(r); }

    // Rejim
    P.append(E('h2', '', 'Rejim'));
    const ch = E('div', 'chips sc-durum');
    for (const e of MS.ENS) {
      const R = DUR.rejim?.[e], f = DUR.ens?.[e];
      const c = E('span', 'chip ' + (R?.durum === 'dengeli' ? 'good' : R?.durum === 'yönlü' ? '' : 'bad'), `${e} ${f?.fiyat ? MS.fmt(f.fiyat) : '—'} · ${R?.durum || '—'}`); c.title = R?.neden || ''; ch.append(c);
    }
    P.append(ch);
    const rn = E('p', 'small muted'); rn.textContent = MS.ENS.map((e) => `${e}: ${DUR.rejim?.[e]?.neden || '—'}`).join(' · '); P.append(rn);

    // Kollar (anahtar tablosu + kol sonuçları)
    P.append(E('h2', '', 'Kollar'));
    const tw = E('div', 'tablewrap'), tb = E('table'), th = E('tr');
    ['Kol', 'BTC', 'ETH', 'Değer', 'Bölüm', 'Ort. R'].forEach((t, i) => th.append(E('th', i > 2 ? 'num' : '', t)));
    const thead = E('thead'); thead.append(th); tb.append(thead); const body = E('tbody');
    const ciftR = MS.kotu(DUR.rejim?.BTC?.durum || 'bayat', DUR.rejim?.ETH?.durum || 'bayat');
    for (const [k, A] of Object.entries(K)) {
      const S = DUR.kollar?.[k] || {}, h = H.kol[k], tr = E('tr');
      const ad = E('td'); ad.append(E('b', '', A.ad), E('div', 'small muted', A.cerceve));
      if (S.durdu) { const b = E('button', 'lnk acik small', 'durdu · yeniden başlat'); b.type = 'button'; b.title = S.neden || ''; b.onclick = () => devamEt(k); ad.append(b); }
      tr.append(ad);
      if (A.kapali) { const td = E('td', 'small muted', 'kapalı: veri yok'); td.colSpan = 2; td.title = A.kapali; tr.append(td); }
      else if (k === 'pair') { const td = E('td', 'small', `ETH/BTC · ${durumAd(MS.ANAHTAR[ciftR].pair)}`); td.colSpan = 2; tr.append(td); }
      else for (const e of MS.ENS) { const c = MS.ANAHTAR[DUR.rejim?.[e]?.durum || 'bayat'][k], td = E('td', 'small', durumAd(c)); if (c === 1) td.classList.add('good'); else if (c === 0) td.classList.add('muted'); tr.append(td); }
      const dg = E('td', 'num', tl(h.deger)); renk(dg, h.net); tr.append(dg, E('td', 'num', `${h.n}/30`));
      const r = E('td', 'num', h.n ? rY(h.R / h.n) : '—'); renk(r, h.R); tr.append(r);
      body.append(tr);
    }
    tb.append(body); tw.append(tb); P.append(tw);
    P.append(E('p', 'small muted', 'Pilota geçiş: kol başına 30 bölüm + onayın.'));

    // Baz ve çift durumu
    { const p = E('p', 'small'), parca = [];
      for (const e of MS.ENS) { const b = DUR.ens?.[e]?.baz; if (b) parca.push(`${e} baz ${pct(b.baz, 3)} (eşik ${pct(M.masraf_baz + K.basis.bant)}) · fonlama ${pct(b.fonlama_saat, 4)}/sa`); }
      const C = DUR.cift; if (C) parca.push(`Çift: β ${C.beta?.toFixed(2)}, z ${C.z ?? '—'}${C.stabil ? '' : ` · hedge kararsız (${C.beta_yarilar?.join(' / ')})`}`);
      p.textContent = parca.join(' · '); P.append(p); }

    // Açık işlemler
    if (H.acik.length) {
      P.append(E('h2', '', 'Açık işlemler'));
      for (const x of H.acik.sort((a, b) => b.ts - a.ts)) {
        const k = E('div', 'box islem'), a = anlikTL(x);
        const yonAd = x.kol === 'basis' ? 'spot AL + perp SAT' : x.kol === 'pair' ? (x.yon === 1 ? 'ETH AL + BTC SAT' : 'ETH SAT + BTC AL') : x.yon === 1 ? 'ALIŞ' : 'SATIŞ';
        k.append(E('div', 'sinyal-bas', `${K[x.kol].ad} · ${x.ens} · ${yonAd} · ${zaman(x.ts)}`));
        const p = E('p', 'seviye', a == null ? '—' : `${tlS(a)} · ${rY(a / x.risk_tl)} (masraf dahil)`); renk(p, a); k.append(p);
        const ayr = x.kol === 'basis' ? `Giriş bazı ${pct(x.giris_baz, 3)} · şimdi ${pct(x.anlik_baz, 3)} · fonlama ${tlS(x.fonlama_tl || 0)}`
          : x.kol === 'pair' ? `Giriş z ${x.giris_z} · şimdi ${x.anlik_z ?? '—'} · çıkış |z|<${K.pair.cikis_z}, stop |z|>${K.pair.stop_z}`
          : `Giriş ${MS.fmt(x.giris)} · Stop ${MS.fmt(x.stop)} · Hedef ${MS.fmt(x.hedef)}`;
        k.append(E('p', 'small muted', `${ayr} · nominal ${tl(x.nominal_tl)} · risk ${tl(x.risk_tl)}`), E('p', 'small', x.neden));
        P.append(k);
      }
    } else P.append(E('p', 'muted small', 'Açık işlem yok.'));

    // Çetele: sinyaller (gölge sonuçlar dahil)
    P.append(E('h2', '', 'Çetele'));
    const S = L.filter((x) => x.tur === 'sinyal');
    const ozet = (f) => { const g = S.filter(f), s = g.filter((x) => x.r != null); return s.length ? `${g.length} · ${rY(s.reduce((t, x) => t + x.r, 0) / s.length)}` : String(g.length); };
    const tw2 = E('div', 'tablewrap'), tb2 = E('table'), th2 = E('tr'); ['Kol', 'Geçerli', 'Engellenen'].forEach((t, i) => th2.append(E('th', i ? 'num' : '', t)));
    const h2 = E('thead'); h2.append(th2); tb2.append(h2); const b2 = E('tbody');
    for (const [k, A] of Object.entries(K)) { if (A.kapali) continue; const tr = E('tr'); tr.append(E('td', '', A.ad), E('td', 'num', ozet((x) => x.kol === k && x.gecerli)), E('td', 'num', ozet((x) => x.kol === k && !x.gecerli))); b2.append(tr); }
    tb2.append(b2); tw2.append(tb2); P.append(tw2);
    P.append(E('p', 'small muted', 'Sinyal sayısı · ortalama R; engellenenler "alınsaydı" sonucuyla.'));
    const son = [...S].sort((a, b) => b.ts - a.ts).slice(0, 12);
    if (son.length) {
      const ul = E('ul', 'sc-liste small');
      for (const x of son) {
        const li = E('li'), sonuc = x.r != null ? `${x.sebep} ${rY(x.r)}` : x.belirsiz ? 'veri yok' : x.kol === 'range' || x.kol === 'vwap' ? 'sürüyor' : '';
        li.append(E('b', '', `${zaman(x.ts)} ${K[x.kol].ad} ${x.ens}`), ` ${x.gecerli ? '' : '(' + (x.engel || []).join(', ') + ') '}${sonuc}${x.alindi ? ' · alındı' : ''}`);
        li.title = x.neden || ''; if (x.r != null) renk(li, x.r); ul.append(li);
      }
      P.append(ul);
    }

    // Kapanmış işlemler
    const kap = [...H.kap].sort((a, b) => b.cikis_ts - a.cikis_ts);
    if (kap.length) {
      P.append(E('h2', '', 'Kapanan işlemler'));
      const tw3 = E('div', 'tablewrap'), tb3 = E('table'), th3 = E('tr'); ['Kapanış', 'Kol', 'Sebep', 'Masraf', 'Net', 'R'].forEach((t, i) => th3.append(E('th', i > 2 ? 'num' : '', t)));
      const h3 = E('thead'); h3.append(th3); tb3.append(h3); const b3 = E('tbody');
      for (const t of kap.slice(0, 30)) { const tr = E('tr'), n = E('td', 'num', tlS(t.net_tl)), r = E('td', 'num', rY(t.r)); renk(n, t.net_tl); renk(r, t.r); tr.append(E('td', 'small', zaman(t.cikis_ts)), E('td', 'small', `${K[t.kol].ad} ${t.ens}`), E('td', 'small', t.sebep), E('td', 'num', tl(t.masraf_tl || 0)), n, r); b3.append(tr); }
      tb3.append(b3); tw3.append(tb3); P.append(tw3);
    }
  }
  window.masaCiz = ciz;
})();
