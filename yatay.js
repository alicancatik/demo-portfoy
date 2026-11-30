'use strict';
// Yatay ikinci ekran: telefon/tablet yan çevrilince fiyat kutuları, öne çıkan grafik, ajanda ve haber akışı.
// Veriler: veri dalındaki saatlik.json (kasa enstrümanlarının 1 saatlik mumları) ve ekran.json (ek fiyatlar + RSS başlıkları);
// BTC/ETH Binance'in herkese açık fiyatından canlı. Kişisel veri kullanılmaz.
(() => {
  if (typeof document === 'undefined') return;
  const HAM = 'https://raw.githubusercontent.com/alicancatik/demo-portfoy/veri/';
  const TZ = 'Europe/Istanbul';
  const LISTE = [ // kod, ad, ondalık, kaynak (k: saatlik kasa, e: ekran.json, t: türetilmiş)
    ['USDTRY', 'Dolar/TL', 3, 'e'], ['EURTRY', 'Euro/TL', 3, 'e'], ['GRAM', 'Gram altın', 0, 't'], ['BIST', 'BIST 100', 0, 'e'],
    ['XAU', 'Altın ons', 0, 'k'], ['XAG', 'Gümüş', 2, 'e'], ['BRENT', 'Brent', 2, 'e'], ['US10Y', 'ABD 10Y', 2, 'e'],
    ['US500', 'S&P 500', 0, 'k'], ['NAS100', 'Nasdaq 100', 0, 'k'], ['DE40', 'DAX', 0, 'k'], ['BTC', 'Bitcoin', 0, 'k'],
    ['ETH', 'Ethereum', 0, 'e'], ['EURUSD', 'EUR/USD', 4, 'k'], ['GBPUSD', 'GBP/USD', 4, 'k'], ['USDJPY', 'USD/JPY', 2, 'k'],
    ['AUDUSD', 'AUD/USD', 4, 'k'], ['USDCAD', 'USD/CAD', 4, 'k'],
  ];
  const ONE_CIKAN = ['USDTRY', 'GRAM', 'BIST', 'US500', 'BTC', 'XAU', 'NAS100', 'BRENT', 'EURUSD'];
  const CANLI = { BTC: 'BTCUSDT', ETH: 'ETHUSDT' };

  const E = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const say = (v, d) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const saatK = (ms) => new Date(ms).toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

  // ---------- DOM ----------
  const kok = E('div', 'yatay'); kok.id = 'yatay'; kok.hidden = true; kok.setAttribute('aria-hidden', 'true');
  kok.innerHTML = `
    <header class="y-ust"><div class="y-saat" id="y-saat"></div><div class="y-tarih" id="y-tarih"></div>
      <div class="y-ajanda" id="y-ajanda"></div><div class="y-taze" id="y-taze"></div><button type="button" class="y-kapat" id="y-kapat" aria-label="İkinci ekranı kapat">✕</button></header>
    <div class="y-govde"><section class="y-grafik" id="y-grafik"></section><section class="y-kutular" id="y-kutular"></section></div>
    <footer class="y-akis"><div class="y-akis-ic" id="y-akis"></div></footer>`;
  document.body.append(kok);
  const $ = (s) => kok.querySelector(s);

  // ---------- Veri ----------
  let SAAT = null, EKR = null, CNL = {}, yuklendi = 0, oneIdx = 0;
  async function getir(f) { try { const r = await fetch(HAM + f + '?t=' + Math.floor(Date.now() / 120000), { cache: 'no-store' }); return r.ok ? r.json() : null; } catch (e) { return null; } }
  let ANALIZ = null;
  async function yukle() {
    const [s, e, a] = await Promise.all([getir('saatlik.json'), getir('ekran.json'), fetch('data/analiz.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    if (s) SAAT = s; if (e) EKR = e; if (a) ANALIZ = a; yuklendi = Date.now(); ciz();
  }
  async function canli() {
    try {
      const r = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbols=' + encodeURIComponent(JSON.stringify(Object.values(CANLI))), { cache: 'no-store' });
      if (!r.ok) return; const j = await r.json();
      for (const [k, s] of Object.entries(CANLI)) { const x = j.find((y) => y.symbol === s); if (x) CNL[k] = { son: +x.lastPrice, deg: +x.priceChangePercent / 100, ts: Date.now() }; }
      kutularCiz();
    } catch (e) { /* çevrimdışı ya da erişim yok */ }
  }
  function seri(kod) { // { bar: [[ts,o,h,l,c]...], son, deg24 }
    if (kod === 'GRAM') {
      const x = seri('XAU'), u = seri('USDTRY'); if (!x || !u) return null;
      const um = new Map(u.bar.map((b) => [b[0], b[4]])); let sonU = u.son;
      const bar = x.bar.map((b) => { const v = um.get(b[0]); if (v) sonU = v; return [b[0], 0, 0, 0, b[4] * sonU / 31.1035]; });
      const son = x.son * u.son / 31.1035, once = (x.son / (1 + x.deg24)) * (u.son / (1 + u.deg24)) / 31.1035;
      return { bar, son, deg24: son / once - 1 };
    }
    let bar = null, son = null, onceki = null;
    const k = SAAT?.kasa?.enstrumanlar?.[kod], e = EKR?.fiyatlar?.[kod];
    if (k?.bar?.length) { bar = k.bar.map((b) => (b[0] > 1e12 ? [b[0] / 1000, ...b.slice(1)] : b)); son = k.durum?.son ?? bar[bar.length - 1][4]; }
    else if (e?.bar?.length) { bar = e.bar; son = e.son ?? bar[bar.length - 1][4]; onceki = e.onceki_kapanis; }
    if (!bar) return null;
    const sonTs = bar[bar.length - 1][0]; let ref = null;
    for (let i = bar.length - 1; i >= 0; i--) if (bar[i][0] <= sonTs - 86400) { ref = bar[i][4]; break; }
    if (onceki && ['BIST', 'US10Y'].includes(kod)) ref = onceki; // seanslı piyasalarda önceki kapanış
    if (CNL[kod]) return { bar, son: CNL[kod].son, deg24: CNL[kod].deg, canli: true };
    return { bar, son, deg24: ref ? son / ref - 1 : null };
  }

  // ---------- Çizim ----------
  function spark(bar, w, h, yukari, alan) {
    const v = bar.map((b) => b[4]); const mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1;
    const pts = v.map((y, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - (y - mn) / r * h).toFixed(1)}`).join(' ');
    const renk = yukari ? 'var(--y-yesil)' : 'var(--y-kirmizi)';
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${alan ? `<polygon points="0,${h} ${pts} ${w},${h}" fill="${renk}" opacity=".14"/>` : ''}<polyline points="${pts}" fill="none" stroke="${renk}" stroke-width="${alan ? 2 : 1.5}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }
  function yuzde(d) { return d == null ? '' : `${d >= 0 ? '▲' : '▼'} %${Math.abs(d * 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
  function kutularCiz() {
    const k = $('#y-kutular'); k.replaceChildren();
    for (const [kod, ad, ond] of LISTE) {
      const s = seri(kod); if (!s) continue;
      const d = E('button', 'y-kutu ' + (s.deg24 == null ? '' : s.deg24 >= 0 ? 'artı' : 'eksi')); d.type = 'button'; d.onclick = () => { oneIdx = -1; grafikCiz(kod); };
      d.innerHTML = `<span class="y-ad">${ad}${s.canli ? ' <i class="y-canli" title="canlı"></i>' : ''}</span><span class="y-fiyat">${say(s.son, ond)}</span><span class="y-deg">${yuzde(s.deg24)}</span><span class="y-sp">${spark(s.bar.slice(-48), 100, 24, (s.deg24 ?? 0) >= 0)}</span>`;
      k.append(d);
    }
  }
  function grafikCiz(kod) {
    const g = $('#y-grafik'), satir = LISTE.find((x) => x[0] === kod), s = seri(kod); if (!s || !satir) return;
    const b = s.bar.slice(-120), v = b.map((x) => x[4]), mx = Math.max(...v), mn = Math.min(...v);
    const gun = Math.round((b[b.length - 1][0] - b[0][0]) / 86400);
    g.innerHTML = `<div class="y-g-bas"><span class="y-g-ad">${satir[1]}</span><span class="y-g-deg ${(s.deg24 ?? 0) >= 0 ? 'artı' : 'eksi'}">${yuzde(s.deg24)} <small>24 sa</small></span></div>
      <div class="y-g-fiyat">${say(s.son, satir[2])}</div>
      <div class="y-g-cizim">${spark(b, 300, 120, v[v.length - 1] >= v[0], true)}<span class="y-g-mx">${say(mx, satir[2])}</span><span class="y-g-mn">${say(mn, satir[2])}</span></div>
      <div class="y-g-alt">Son ${gun} gün · 1 saatlik</div>`;
    for (const x of $('#y-kutular').children) x.classList.toggle('secili', x.querySelector('.y-ad')?.textContent.trim() === satir[1]);
  }
  function akisCiz() {
    const a = $('#y-akis'); a.replaceChildren();
    const hs = (EKR?.haberler || []).slice(0, 30), parca = [];
    for (const h of hs) { const l = E('a', 'y-haber'); l.href = h.url; l.target = '_blank'; l.rel = 'noopener'; l.append(E('b', '', h.kaynak + (h.ts ? ' ' + saatK(h.ts) : '')), E('span', '', h.baslik)); parca.push(l); }
    if (!parca.length) for (const g of ANALIZ?.gelismeler || []) { const l = E('span', 'y-haber'); l.append(E('b', '', 'Gündem'), E('span', '', g.baslik)); parca.push(l); }
    if (!parca.length) { a.append(E('span', 'y-haber', 'Haber akışı yükleniyor…')); return; }
    const tur = E('div', 'y-tur'); parca.forEach((p) => tur.append(p)); a.append(tur, tur.cloneNode(true));
    const sure = Math.max(60, a.scrollWidth / 2 / 60); a.style.animationDuration = sure + 's'; // ~60 px/sn
  }
  function ajandaCiz() {
    const simdi = Date.now(), ol = (ANALIZ?.takvim || []).map((t) => ({ ...t, ms: Date.parse(`${t.tarih}T${t.saat || '00:00'}:00+03:00`) })).filter((t) => t.ms > simdi - 30 * 60000 && t.onem >= 2).sort((a, b) => a.ms - b.ms).slice(0, 2);
    const el = $('#y-ajanda'); el.replaceChildren();
    for (const t of ol) {
      const kalan = t.ms - simdi, sa = Math.floor(Math.abs(kalan) / 3600e3), dk = Math.floor(Math.abs(kalan) % 3600e3 / 60000);
      const ne = kalan < 0 ? 'şimdi' : sa >= 48 ? `${Math.round(sa / 24)} gün` : sa ? `${sa} sa ${dk} dk` : `${dk} dk`;
      const s = E('span', 'y-olay' + (kalan < 3 * 3600e3 ? ' yakin' : '')); s.append(E('b', '', '●'.repeat(t.onem)), ` ${t.ulke} · ${t.baslik} · `, E('em', '', ne)); el.append(s);
    }
  }
  function tazeCiz() {
    const g = SAAT?.guncelleme ? Date.parse(SAAT.guncelleme) : 0;
    $('#y-taze').textContent = g ? `Veri ${saatK(g)} · gecikmeli` : 'Veri bekleniyor';
  }
  function saatCiz() {
    const d = new Date();
    $('#y-saat').textContent = d.toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('#y-tarih').textContent = d.toLocaleDateString('tr-TR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  }
  function ciz() { if (kok.hidden) return; kutularCiz(); if (oneIdx >= 0) grafikCiz(ONE_CIKAN[oneIdx % ONE_CIKAN.length]); akisCiz(); ajandaCiz(); tazeCiz(); }

  // ---------- Açma / kapama ----------
  const yatayMQ = matchMedia('(orientation: landscape) and (pointer: coarse)');
  let kapatildi = false, kilit = null, zamanlar = [];
  const ayarAcik = () => { try { return localStorage.getItem('yatay_ekran') !== '0'; } catch (e) { return true; } };
  async function uyanik(ac) {
    try { if (ac && 'wakeLock' in navigator && !kilit) { kilit = await navigator.wakeLock.request('screen'); kilit.addEventListener('release', () => { kilit = null; }); } else if (!ac && kilit) { await kilit.release(); kilit = null; } } catch (e) { kilit = null; }
  }
  function durum() {
    const ac = (yatayMQ.matches || /[?&]yatay=1/.test(location.search)) && ayarAcik() && !kapatildi && !document.body.classList.contains('kilitli') && document.visibilityState === 'visible';
    if (ac === !kok.hidden) return;
    kok.hidden = !ac; kok.setAttribute('aria-hidden', String(!ac)); document.body.classList.toggle('yatay-acik', ac);
    zamanlar.forEach(clearInterval); zamanlar = [];
    if (ac) {
      saatCiz(); if (Date.now() - yuklendi > 5 * 60000) yukle(); else ciz(); canli();
      zamanlar.push(setInterval(saatCiz, 1000));
      zamanlar.push(setInterval(() => { if (oneIdx >= 0) { oneIdx++; grafikCiz(ONE_CIKAN[oneIdx % ONE_CIKAN.length]); } }, 12000));
      zamanlar.push(setInterval(() => { ajandaCiz(); tazeCiz(); }, 30000));
      zamanlar.push(setInterval(canli, 15000));
      zamanlar.push(setInterval(yukle, 5 * 60000));
      uyanik(true);
    } else uyanik(false);
  }
  $('#y-kapat').onclick = () => { kapatildi = true; durum(); };
  $('#y-grafik').onclick = () => { if (oneIdx < 0) oneIdx = 0; else oneIdx++; grafikCiz(ONE_CIKAN[oneIdx % ONE_CIKAN.length]); };
  yatayMQ.addEventListener('change', () => { if (!yatayMQ.matches) kapatildi = false; durum(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kilit = null; durum(); });
  new MutationObserver(durum).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.yatayAyar = (ac) => { try { localStorage.setItem('yatay_ekran', ac ? '1' : '0'); } catch (e) { /* yok */ } durum(); };
  window.yatayAcikMi = ayarAcik;
  durum();
})();
