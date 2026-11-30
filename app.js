'use strict';
// Demo Portföy — Portföy, Analiz ve Sohbet sekmeleri. Veriler data/ klasöründeki JSON dosyalarından okunur.

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fmt = {
  tl: (v) => Math.round(v).toLocaleString('tr-TR'),
  tlS: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('tr-TR') + ' TL',
  pct: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + '%' + Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  puan: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  num: (v, d = 2) => v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }),
  tarih: (s) => { const [y, m, d] = s.split('-'); return `${+d}.${m}.${y}`; },
  gunAy: (s) => { const d = new Date(s + 'T00:00:00Z'); return { gun: d.getUTCDate(), ay: d.toLocaleDateString('tr-TR', { month: 'short', timeZone: 'UTC' }), hafta: d.toLocaleDateString('tr-TR', { weekday: 'short', timeZone: 'UTC' }) }; },
};
const tone = (node, v) => { node.classList.toggle('good', v > 0); node.classList.toggle('bad', v < 0); };
const r1 = (v) => Math.round(v * 10) / 10;

// ---------- Hesaplar ----------
const fiyatTL = (v, r) => ({ gold: r.gold * r.usdtry, usd: r.usdtry, spy: r.spy * r.usdtry, qqq: r.qqq * r.usdtry, btc: r.btc * r.usdtry, eth: r.eth * r.usdtry, bist: r.bist }[v]);
const mevduatCarpan = (oran, gun) => Math.pow(1 + oran * 32 / 365, gun / 32);
// Mevduat: aylık tarihi net faizle (data/mevduat_faiz.json), seride olmayan aylar için parametredeki güncel oran.
// 32 günlük vadenin yenilendiği varsayımıyla günlük bileşik endeks.
let MEV_ORAN = new Map(), MEV_E = null, MEV_YEDEK = 0.29;
function mevKur(json, yedek) {
  MEV_YEDEK = yedek;
  MEV_ORAN = new Map((json?.aylar || []).map(([ay, brut]) => [ay, brut / 100 * (1 - (ay < '2025-07' ? 0.15 : 0.175))]));
  MEV_E = new Map(); let v = 1; const d = new Date('2024-01-01T00:00:00Z');
  while (d.getUTCFullYear() < 2029) { const s = d.toISOString().slice(0, 10); MEV_E.set(s, v); v *= Math.pow(1 + (MEV_ORAN.get(s.slice(0, 7)) ?? MEV_YEDEK) * 32 / 365, 1 / 32); d.setUTCDate(d.getUTCDate() + 1); }
}
const mevduatBuyume = (a, b) => (MEV_E && MEV_E.has(a) && MEV_E.has(b) ? MEV_E.get(b) / MEV_E.get(a) : mevduatCarpan(MEV_YEDEK, gunFarki(a, b)));
const gunFarki = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const KOVALAR = ['Düşük risk', 'Orta risk', 'Yüksek risk', 'Nakit rezerv'];

// Portföy işlem defteri (ana portföy alım/satımları): bu cihazda tutulur, girişliyse bulutla eşitlenir.
const PD_ANAHTAR = 'portfoy_defter_v1';
const pdOku = () => { try { return JSON.parse(localStorage.getItem(PD_ANAHTAR) || '[]').filter((e) => !e.silindi); } catch (e) { return []; } };
const pdYaz = (L) => { try { localStorage.setItem(PD_ANAHTAR, JSON.stringify(L)); } catch (e) { /* yok */ } };
if (typeof window !== 'undefined') { window.pdOku = pdOku; window.pdYaz = pdYaz; }
const VARLIK_MALIYET = { mevduat: 0, gold: 1, usd: 0.2, spy: 0.25, qqq: 0.25, btc: 0.5, eth: 0.5, bist: 0.2, nakit: 0 };
// Nakit rezerv para piyasası fonu gibi: net mevduat getirisinin NAKIT_CARPAN katı (parametreler.json).
let NAKIT_CARPAN = 0.9;
const nakitBuyume = (a, b) => Math.pow(mevduatBuyume(a, b), NAKIT_CARPAN);
const birimFiyat = (v, r, basTarih) => (v === 'nakit' ? nakitBuyume(basTarih, r.tarih) : v === 'mevduat' ? mevduatBuyume(basTarih, r.tarih) : fiyatTL(v, r));

function guncel(D, ayar = {}) {
  const p = D.param; const rows = D.fiyat;
  const bas = rows.find((r) => r.tarih >= p.baslangic) || rows[rows.length - 1];
  const son = rows[rows.length - 1];
  const gun = Math.max(0, gunFarki(bas.tarih, son.tarih));
  // Başlangıç birimleri (giriş maliyeti düşülmüş); mevduatın birimi başlangıçta 1 TL'dir.
  const poz = D.poz.map((x) => ({ ...x, adet: x.varlik === 'nakit' ? x.tutar_tl : !x.tutar_tl ? 0 : x.tutar_tl * (1 - x.giris_maliyeti_pct / 100) / birimFiyat(x.varlik, bas, bas.tarih), yatirilan: x.tutar_tl }));
  const satir = (v) => poz.find((x) => x.varlik === v && !x.kaldirac);
  const defter = ayar.defterYok || typeof localStorage === 'undefined' ? [] : pdOku().sort((x, y) => (x.tarih < y.tarih ? -1 : 1));
  for (const e of defter) {
    const r = satir(e.varlik), n = satir('nakit'); if (!r || !n) continue;
    const nb = nakitBuyume(bas.tarih, e.fiyat_tarihi || e.tarih); // nakit, işlem günündeki fon payı fiyatıyla
    if (e.tur === 'al') { n.adet -= e.tutar_tl / nb; n.yatirilan -= e.tutar_tl; r.adet += (e.tutar_tl - e.maliyet_tl) / e.birim; r.yatirilan += e.tutar_tl; }
    else { const once = r.adet; r.adet = Math.max(0, r.adet - e.tutar_tl / e.birim); r.yatirilan *= once > 0 ? r.adet / once : 0; n.adet += (e.tutar_tl - e.maliyet_tl) / nb; n.yatirilan += e.tutar_tl - e.maliyet_tl; }
  }
  const out = poz.map((x) => {
    let d = x.adet * (x.kaldirac ? 1 : birimFiyat(x.varlik, son, bas.tarih)); // kaldıraçlı kasa faiz almaz
    if (x.kaldirac && typeof window !== 'undefined' && window.kasaKZ) d += window.kasaKZ();
    d = Math.round(d); const y = Math.max(1, x.yatirilan);
    return { ...x, deger: d, kar: d - x.yatirilan, kar_pct: x.yatirilan > 0 ? r1((d / y - 1) * 100) : 0 };
  });
  const toplam = out.reduce((s, r) => s + r.deger, 0);
  const tutar = D.poz.reduce((s, r) => s + r.tutar_tl, 0);
  const kovalar = KOVALAR.map((k) => {
    const rs = out.filter((r) => r.kova === k);
    const t = rs.reduce((s, r) => s + r.yatirilan, 0), d = rs.reduce((s, r) => s + r.deger, 0), hedef = D.poz.filter((r) => r.kova === k).reduce((s, r) => s + r.tutar_tl, 0);
    return { kova: k, tutar: t, hedef_pay: hedef / tutar * 100, deger: d, pay: r1(d / toplam * 100), kar_pct: t > 0 ? r1((d / t - 1) * 100) : 0 };
  }).filter((r) => r.hedef_pay > 0);
  return { poz: out, kovalar, toplam, kar: toplam - tutar, kar_pct: r1((toplam / tutar - 1) * 100), bas: bas.tarih, son: son.tarih, gun, islemSayisi: defter.length };
}

function tufeEndeks(tufe) {
  const oran = new Map(tufe.map((t) => [t.ay, t.aylik_pct / 100]));
  const aylar = [...oran.keys()].sort();
  const sonOran = oran.get(aylar[aylar.length - 1]);
  return (ds) => {
    const y = +ds.slice(0, 4), m = +ds.slice(5, 7), d = +ds.slice(8, 10);
    let v = 1, tahmin = false, cy = 2024, cm = 12;
    while (cy < y || (cy === y && cm < m)) {
      let r = oran.get(`${cy}-${String(cm).padStart(2, '0')}`);
      if (r === undefined) { r = sonOran; tahmin = true; }
      v *= 1 + r; cm += 1; if (cm > 12) { cm = 1; cy += 1; }
    }
    let r = oran.get(`${y}-${String(m).padStart(2, '0')}`);
    if (r === undefined) { r = sonOran; tahmin = true; }
    v *= Math.pow(1 + r, d / new Date(Date.UTC(y, m, 0)).getUTCDate());
    return [v, tahmin];
  };
}

function backtest(D, ay) {
  const p = D.param; const rows = D.fiyat;
  const s = new Date(rows[rows.length - 1].tarih + 'T00:00:00Z'); s.setUTCMonth(s.getUTCMonth() - ay);
  const basIso = s.toISOString().slice(0, 10);
  const seri = rows.filter((r) => r.tarih >= basIso); const b = seri[0];
  const endeks = tufeEndeks(D.tufe); const [i0] = endeks(b.tarih);
  const anahtar = { 'Düşük risk': 'dusuk', 'Orta risk': 'orta', 'Yüksek risk': 'yuksek', 'Nakit rezerv': 'rezerv' };
  const birim = D.poz.map((x) => ({ k: anahtar[x.kova], v: x.varlik, kd: !!x.kaldirac, tutar: x.tutar_tl,
    adet: ['nakit', 'mevduat'].includes(x.varlik) ? null : x.tutar_tl * (1 - x.giris_maliyeti_pct / 100) / fiyatTL(x.varlik, b) }));
  const out = seri.map((r) => {
    const gun = gunFarki(b.tarih, r.tarih);
    const o = { tarih: r.tarih, dusuk: 0, orta: 0, yuksek: 0, rezerv: 0 };
    for (const x of birim) o[x.k] += x.v === 'nakit' ? x.tutar * (x.kd ? 1 : nakitBuyume(b.tarih, r.tarih)) : x.v === 'mevduat' ? x.tutar * mevduatBuyume(b.tarih, r.tarih) : x.adet * fiyatTL(x.v, r);
    o.portfoy = o.dusuk + o.orta + o.yuksek + o.rezerv;
    const [ii, tahmin] = endeks(r.tarih);
    o.tufe = 100000 * ii / i0; o.tahmin = tahmin;
    o.sp500 = 100000 * fiyatTL('spy', r) / fiyatTL('spy', b);
    o.mevduat = 100000 * mevduatBuyume(b.tarih, r.tarih);
    return o;
  });
  const a = out[0], z = out[out.length - 1];
  const tufeG = z.tufe / a.tufe - 1;
  const ozet = {};
  for (const k of ['portfoy', 'tufe', 'sp500', 'mevduat']) { const g = z[k] / 100000 - 1; ozet[k] = { g: r1(g * 100), reel: r1(((1 + g) / (1 + tufeG) - 1) * 100) }; }
  const tut = (kova) => D.poz.filter((x) => x.kova === kova).reduce((s2, x) => s2 + x.tutar_tl, 0);
  const olcut = [
    ['Düşük risk', 'dusuk', 'TL mevduat', z.mevduat / a.mevduat - 1],
    ['Orta risk', 'orta', 'S&P 500 (TL)', z.sp500 / a.sp500 - 1],
    ['Yüksek risk', 'yuksek', 'TL mevduat', z.mevduat / a.mevduat - 1],
    ['Nakit rezerv', 'rezerv', 'TÜFE', tufeG],
  ].map(([kova, k, ad, og]) => { const g = r1((z[k] / tut(kova) - 1) * 100), o = r1(og * 100); return { kova, g, ad, o, fark: r1(g - o) }; });
  return { seri: out, ozet, olcut, bas: b.tarih };
}

// ---------- Portföy çizimi ----------
function gunlukDegisim(D, x) {
  // Son iki fiyat satırı arasındaki değişim (fiyat bazlı varlıklar için)
  const n = D.fiyat.length; if (n < 2) return null;
  const a = D.fiyat[n - 2], b = D.fiyat[n - 1];
  if (['nakit', 'mevduat'].includes(x.varlik)) return 0;
  return (fiyatTL(x.varlik, b) / fiyatTL(x.varlik, a) - 1) * 100;
}
const KOVA_RENK = { 'Düşük risk': 'var(--c3)', 'Orta risk': 'var(--c0)', 'Yüksek risk': 'var(--c1)', 'Nakit rezerv': 'var(--c2)' };
function cizDonut(kovalar) {
  const R = 34, C = 2 * Math.PI * R; let ofs = 0;
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 90 90'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', kovalar.map((k) => `${k.kova} %${fmt.num(k.pay, 0)}`).join(', '));
  for (const k of kovalar) {
    const c = document.createElementNS(ns, 'circle'); const uz = C * k.pay / 100;
    c.setAttribute('cx', 45); c.setAttribute('cy', 45); c.setAttribute('r', R); c.setAttribute('fill', 'none'); c.setAttribute('stroke-width', 12);
    c.setAttribute('stroke-dasharray', `${Math.max(0, uz - 1.5)} ${C}`); c.setAttribute('stroke-dashoffset', -ofs); c.setAttribute('transform', 'rotate(-90 45 45)');
    c.style.stroke = KOVA_RENK[k.kova] || 'var(--muted)'; svg.append(c); ofs += uz;
  }
  $('#donut').replaceChildren(svg);
  const ul = $('#donut-leg'); ul.replaceChildren();
  kovalar.forEach((k) => { const li = el('li'); const i = el('i'); i.style.background = KOVA_RENK[k.kova]; li.append(i, el('span', '', k.kova), el('b', '', '%' + fmt.num(k.pay, 0))); ul.append(li); });
}
function cizPortfoy(D) {
  const G = guncel(D);
  $('#k-deger').textContent = fmt.tl(G.toplam) + ' TL';
  const kz = $('#k-kar'); kz.textContent = fmt.tlS(G.kar); tone(kz, G.kar);
  $('#k-kar-pct').textContent = '(' + fmt.pct(G.kar_pct) + ')';
  // Bugünkü değişim: demo bugün açıldıysa anlamlı değil
  let gunluk = null;
  if (G.gun > 0) gunluk = G.poz.reduce((t, x) => { const p = gunlukDegisim(D, x); return t + (p ? x.deger * (1 - 1 / (1 + p / 100)) : 0); }, 0);
  const kg = $('#k-gunluk'); kg.textContent = gunluk === null ? '' : fmt.tlS(gunluk); tone(kg, gunluk || 0);
  kg.parentElement.querySelector('.bugun-et').hidden = gunluk === null; kg.hidden = gunluk === null;
  let katki = '';
  if (G.islemSayisi) { const H = guncel(D, { defterYok: true }); const f = G.toplam - H.toplam; katki = ` · ${G.islemSayisi} portföy işlemi; hiç dokunulmasaydı ${fmt.tl(H.toplam)} TL olurdu (işlemlerin katkısı ${fmt.tlS(f)})`; }
  $('#k-tarih').textContent = `Demo ${G.gun} gündür açık · ${fmt.tarih(G.bas)} kapanışıyla başladı · başlangıç 100.000 TL` + katki;
  if (!D.canli) $('#top-sub').textContent = `Kapanış ${fmt.tarih(G.son).split('.').slice(0, 2).join('.')}`;
  cizDonut(G.kovalar);

  const tk = $('#t-kova'); tk.replaceChildren();
  for (const r of G.kovalar) {
    const tr = el('tr'); const a = el('td'); const i = el('i', 'nokta'); i.style.background = KOVA_RENK[r.kova]; a.append(i, document.createTextNode(r.kova));
    tr.append(a, el('td', 'num', '%' + fmt.num(r.pay, 1)), el('td', 'num', fmt.tl(r.deger)));
    const c = el('td', 'num', fmt.pct(r.kar_pct)); tone(c, r.kar_pct); tr.append(c); tk.append(tr);
  }
  const tp = $('#t-poz'); tp.replaceChildren();
  for (const r of [...G.poz].sort((x, y) => y.deger - x.deger)) {
    const tr = el('tr'); const a = el('td'); a.append(el('span', '', r.ad), el('span', 'k', r.kova));
    const p = gunlukDegisim(D, r); const g = el('td', 'num', p === null || p === 0 ? '—' : fmt.pct(Math.round(p * 10) / 10)); if (p) tone(g, p);
    const c = el('td', 'num'); c.append(el('span', '', fmt.pct(r.kar_pct)), el('span', 'k', fmt.tlS(r.kar))); tone(c, r.kar);
    tr.append(a, el('td', 'num', fmt.tl(r.deger)), g, c); tp.append(tr);
  }
  return G;
}

let pencere = 12;
function cizTest(D, G) {
  const B = backtest(D, pencere);
  $('#test-bas').textContent = fmt.tarih(B.bas);
  const set = (id, v, t) => { const n = $(id); n.textContent = (t || '') + fmt.pct(v); if (t !== undefined || id !== '#b-tufe') tone(n, v); };
  set('#b-portfoy', B.ozet.portfoy.g); set('#b-portfoy-reel', B.ozet.portfoy.reel, 'reel ');
  $('#b-tufe').textContent = fmt.pct(B.ozet.tufe.g);
  set('#b-sp', B.ozet.sp500.g); set('#b-sp-reel', B.ozet.sp500.reel, 'reel ');
  set('#b-mev', B.ozet.mevduat.g); set('#b-mev-reel', B.ozet.mevduat.reel, 'reel ');
  const ad = { 6: 'son 6 ayda', 12: 'son 1 yılda', 24: 'son 2 yılda' }[pencere];
  const reel = B.ozet.portfoy.reel;
  $('#lead').textContent = `Bu dağılım ${ad} ${fmt.pct(B.ozet.portfoy.g)} getirirdi; enflasyondan arındırınca ${fmt.pct(reel)}. Aynı dönemde mevduat ${fmt.pct(B.ozet.mevduat.g)} ile ${B.ozet.mevduat.g > B.ozet.portfoy.g ? 'portföyü geçti' : 'geride kaldı'}.`;
  const to = $('#t-olcut'); to.replaceChildren();
  for (const r of B.olcut) {
    const tr = el('tr'); const g = el('td', 'num', fmt.pct(r.g)); tone(g, r.g); const f = el('td', 'num', fmt.puan(r.fark)); tone(f, r.fark);
    tr.append(el('td', '', r.kova), g, el('td', 'muted', r.ad), el('td', 'num', fmt.pct(r.o)), f); to.append(tr);
  }
  cizGrafik(B.seri);
}

function cizGrafik(rows, box = $('#chart'), keys = ['portfoy', 'tufe', 'sp500', 'mevduat'], ad = { portfoy: 'Portföy', tufe: 'TÜFE', sp500: 'S&P 500 (TL)', mevduat: 'Mevduat' }, renk = ['c0', 'c1', 'c2', 'c3']) {
  const W = box.clientWidth || 340, H = box.clientHeight || 280;
  const vals = rows.flatMap((r) => keys.map((k) => r[k]));
  let lo = Math.min(...vals), hi = Math.max(...vals); const step = niceStep((hi - lo) / 4); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const ml = 52, mr = 10, mt = 10, mb = 24;
  const t0 = Date.parse(rows[0].tarih), t1 = Date.parse(rows[rows.length - 1].tarih);
  const x = (s) => ml + (Date.parse(s) - t0) / Math.max(1, t1 - t0) * (W - ml - mr);
  const y = (v) => mt + (hi - v) / (hi - lo) * (H - mt - mb);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Portföy, TÜFE, S&P 500 (TL) ve mevduatın 100.000 TL başlangıçtan değeri');
  const add = (tag, attrs, text) => { const n = document.createElementNS(ns, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text) n.textContent = text; svg.append(n); return n; };
  for (let v = lo; v <= hi + 1; v += step) {
    add('line', { x1: ml, x2: W - mr, y1: y(v), y2: y(v), stroke: 'var(--line)' });
    add('text', { x: ml - 6, y: y(v) + 4, 'text-anchor': 'end' }, Math.round(v / 1000) + ' bin');
  }
  add('line', { x1: ml, x2: W - mr, y1: y(100000), y2: y(100000), stroke: 'var(--muted)', 'stroke-dasharray': '2 3' });
  const nT = Math.max(2, Math.floor((W - ml) / 90));
  for (let i = 0; i < nT; i++) { const r = rows[Math.round(i * (rows.length - 1) / (nT - 1))]; const d = new Date(r.tarih + 'T00:00:00Z');
    add('text', { x: x(r.tarih), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === nT - 1 ? 'end' : 'middle' }, d.toLocaleDateString('tr-TR', { month: 'short', year: '2-digit', timeZone: 'UTC' })); }
  const path = (rs, k) => rs.map((r, i) => (i ? 'L' : 'M') + x(r.tarih).toFixed(1) + ',' + y(r[k]).toFixed(1)).join('');
  keys.forEach((k, i) => {
    const col = `var(--${renk[i]})`;
    if (k === 'tufe') {
      const fe = rows.findIndex((r) => r.tahmin);
      const solid = fe === -1 ? rows : rows.slice(0, Math.max(1, fe));
      add('path', { d: path(solid, k), fill: 'none', stroke: col, 'stroke-width': 1.8 });
      if (fe > -1) add('path', { d: path(rows.slice(Math.max(0, fe - 1)), k), fill: 'none', stroke: col, 'stroke-width': 1.8, 'stroke-dasharray': '4 3' });
    } else add('path', { d: path(rows, k), fill: 'none', stroke: col, 'stroke-width': i === 0 ? 2.6 : 1.6 });
  });
  const cur = add('line', { y1: mt, y2: H - mb, stroke: 'var(--muted)', opacity: 0 });
  const dots = keys.map((k, i) => add('circle', { r: 3.5, fill: `var(--${renk[i]})`, opacity: 0 }));
  box.replaceChildren(svg);
  const tip = $('#tip');
  const show = (ev) => {
    const rect = svg.getBoundingClientRect(); const px = (ev.clientX - rect.left) * W / rect.width;
    let best = 0, bd = Infinity; rows.forEach((r, i) => { const d = Math.abs(x(r.tarih) - px); if (d < bd) { bd = d; best = i; } });
    const r = rows[best];
    cur.setAttribute('x1', x(r.tarih)); cur.setAttribute('x2', x(r.tarih)); cur.setAttribute('opacity', 1);
    dots.forEach((c, i) => { c.setAttribute('cx', x(r.tarih)); c.setAttribute('cy', y(r[keys[i]])); c.setAttribute('opacity', 1); });
    tip.replaceChildren(el('b', '', fmt.tarih(r.tarih)));
    keys.forEach((k, i) => { const line = el('div'); const s = el('span', '', '● '); s.style.color = `var(--${renk[i]})`; line.append(s, document.createTextNode(`${ad[k]}: ${fmt.tl(r[k])} TL${k === 'tufe' && r.tahmin ? ' (tahmini)' : ''}`)); tip.append(line); });
    tip.hidden = false;
    const tw = tip.offsetWidth; let left = ev.clientX + 14; if (left + tw > window.innerWidth - 8) left = ev.clientX - tw - 14;
    tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, rect.top + 8) + 'px';
  };
  const hide = () => { tip.hidden = true; cur.setAttribute('opacity', 0); dots.forEach((c) => c.setAttribute('opacity', 0)); };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', hide);
}
function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw))); const n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

// ---------- Analiz ----------
let ulke = '';
function cizAnaliz(A, D) {
  $('#a-ozet').textContent = A.ozet;
  $('#a-tarih').textContent = fmt.tarih(A.guncelleme);
  $('#okuma-notu').textContent = A.okuma_notu;
  cizTakvim(A); cizYaklasan(A);
  $('#onemli-filtre').onchange = (ev) => { sadeceOnemli = ev.target.checked; cizTakvim(A); };
  const g = $('#gelismeler'); g.replaceChildren();
  for (const x of A.gelismeler) {
    const b = el('div', 'box'); b.append(el('h3', '', x.baslik), el('p', '', x.durum));
    for (const s of x.senaryolar) { const d = el('div', 'scn'); d.append(el('b', '', s.ad), document.createTextNode(s.etki)); b.append(d); }
    const ch = el('div', 'chips'); x.varliklar.forEach((v) => ch.append(el('span', 'chip', v))); b.append(ch); g.append(b);
  }
  const v = $('#vadeler'); v.replaceChildren();
  for (const x of A.vadeler) {
    const b = el('div', 'box vade'); b.append(el('h3', '', x.vade)); const dl = el('dl');
    for (const [k, t] of [['temel', 'Temel'], ['teknik', 'Teknik'], ['politik', 'Politik']]) dl.append(el('dt', '', t), el('dd', '', x[k]));
    b.append(dl); v.append(b);
  }
  const k = $('#kaynaklar'); k.replaceChildren();
  for (const s of A.kaynaklar) { const li = el('li'); const a = el('a', '', s.ad); if (/^https?:\/\//.test(s.url)) { a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; } li.append(a); k.append(li); }
  cizTeknik(D);
}

let sadeceOnemli = false;
function goreceGun(tarih) {
  const bugun = new Date(); bugun.setHours(0, 0, 0, 0);
  const g = Math.round((new Date(tarih + 'T00:00:00') - bugun) / 864e5);
  return g === 0 ? 'bugün' : g === 1 ? 'yarın' : g < 0 ? `${-g} gün önce` : `${g} gün sonra`;
}
function cizYaklasan(A) {
  const bugun = new Date().toISOString().slice(0, 10);
  const L = A.takvim.filter((e) => e.tarih >= bugun && e.onem === 3).slice(0, 4);
  const box = $('#yaklasan-liste'); box.replaceChildren();
  for (const e of L) {
    const d = el('button', 'yak'); d.type = 'button';
    d.append(el('span', 'yak-ne', e.baslik), el('span', 'yak-ne-zaman', `${goreceGun(e.tarih)} · ${fmt.gunAy(e.tarih).gun} ${fmt.gunAy(e.tarih).ay} ${e.saat}`));
    d.onclick = () => { ulke = ''; sadeceOnemli = false; $('#onemli-filtre').checked = false; cizTakvim(A); const hedef = [...document.querySelectorAll('#takvim details')].find((x) => x.dataset.k === e.tarih + e.baslik); if (hedef) { hedef.open = true; hedef.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
    box.append(d);
  }
  if (!L.length) box.append(el('p', 'small muted', 'Yakında önemli bir olay yok.'));
}
function cizTakvim(A) {
  const t = $('#takvim'); t.replaceChildren();
  const bugun = new Date().toISOString().slice(0, 10);
  for (const e of A.takvim.filter((x) => (!ulke || x.ulke === ulke) && (!sadeceOnemli || x.onem === 3))) {
    const d = el('details', 'ev' + (e.tarih < bugun ? ' past' : '')); d.dataset.k = e.tarih + e.baslik;
    const s = el('summary'); const g = fmt.gunAy(e.tarih);
    const dd = el('div', 'd'); dd.append(el('b', '', g.gun + ' ' + g.ay), document.createTextNode(g.hafta + ' ' + e.saat));
    const tt = el('div'); tt.append(el('div', 't', e.baslik), el('div', 'u', e.ulke + ' · ' + goreceGun(e.tarih)));
    s.append(dd, tt, el('span', 'dots', '●'.repeat(e.onem) + '○'.repeat(3 - e.onem)));
    const body = el('div', 'body');
    if (e.onceki) body.append(el('p', 'small muted', 'Önceki: ' + e.onceki));
    if (e.beklenti) { const p = el('p'); p.append(el('b', '', 'Beklenti: '), document.createTextNode(e.beklenti)); body.append(p); }
    if (e.yuksek) { const p = el('p', 'up'); p.append(el('b', '', 'Beklentiden yüksek / şahin: '), document.createTextNode(e.yuksek)); body.append(p); }
    if (e.dusuk) { const p = el('p', 'down'); p.append(el('b', '', 'Beklentiden düşük / güvercin: '), document.createTextNode(e.dusuk)); body.append(p); }
    const ch = el('div', 'chips'); (e.varliklar || []).forEach((v) => ch.append(el('span', 'chip', v))); body.append(ch);
    d.append(s, body); t.append(d);
  }
}

function cizTeknik(D) {
  const rows = D.fiyat; const tb = $('#t-teknik'); tb.replaceChildren();
  const varlik = [['usdtry', 'USD/TRY', 4], ['spy', 'S&P 500 (SPY)', 2], ['qqq', 'Nasdaq 100 (QQQ)', 2], ['gold', 'Altın ($/ons)', 0], ['btc', 'Bitcoin ($)', 0], ['eth', 'Ethereum ($)', 0]];
  // Haftalık kapanışlar: son satır Cuma değilse en güncel değer olarak eklenir.
  for (const [k, ad, dec] of varlik) {
    const c = rows.map((r) => r[k]); const n = c.length; const son = c[n - 1];
    const sma = (w) => c.slice(-w).reduce((s, v) => s + v, 0) / Math.min(w, n);
    const s10 = sma(10), s40 = sma(40);
    const zirve = Math.max(...c.slice(-52)); const zd = (son / zirve - 1) * 100;
    const d4 = (son / c[Math.max(0, n - 5)] - 1) * 100;
    const rsi = (() => { let g = 0, l = 0; const P = 14; for (let i = n - P; i < n; i++) { const ch = c[i] - c[i - 1]; if (ch > 0) g += ch; else l -= ch; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); })();
    const trend = son > s40 && s10 > s40 ? 'Yükseliş' : son < s40 && s10 < s40 ? 'Düşüş' : 'Kararsız';
    const tr = el('tr');
    const t4 = el('td', 'num', fmt.pct(r1(d4))); if (k !== 'usdtry') tone(t4, d4);
    const tt = el('td', '', trend); if (k !== 'usdtry') tone(tt, trend === 'Yükseliş' ? 1 : trend === 'Düşüş' ? -1 : 0);
    tr.append(el('td', '', ad), el('td', 'num', fmt.num(son, dec)), t4, el('td', 'num', fmt.pct(r1(zd))), el('td', 'num', fmt.num(rsi, 0)), tt);
    tb.append(tr);
  }
}

// ---------- Sohbet: yaz ya da dikte et, kopyala, Claude'u aç ----------
function cizSohbet(S) {
  const soru = $('#soru'), durum = $('#mik-durum'), mik = $('#mik');
  const kopyala = async () => { const t = soru.value.trim(); if (!t) return false; try { await navigator.clipboard.writeText(t); $('#kopya-durum').hidden = false; return true; } catch (e) { return false; } };
  $('#gonder').addEventListener('click', () => { kopyala(); window.open(S.link, '_blank', 'noopener'); });
  $('#yeni-sohbet').addEventListener('click', () => { const t = soru.value.trim(); kopyala(); window.open('https://claude.ai/new' + (t ? '?q=' + encodeURIComponent(t) : ''), '_blank', 'noopener'); });
  // Dikte (Web Speech API, Türkçe). Desteklenmeyen cihazda klavyedeki mikrofon önerilir.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { mik.addEventListener('click', () => { durum.hidden = false; durum.textContent = 'Bu tarayıcı dikteyi desteklemiyor. Kutuya dokunup klavyedeki mikrofon tuşuyla konuşabilirsin.'; soru.focus(); }); return; }
  let r = null, acik = false, temel = '';
  const bitir = () => { acik = false; mik.setAttribute('aria-pressed', 'false'); mik.classList.remove('dinliyor'); };
  mik.addEventListener('click', async () => {
    if (acik) { r && r.stop(); bitir(); if (await kopyala()) { durum.hidden = false; durum.textContent = 'Durdu; metin kopyalandı. Düzeltip gönderebilirsin.'; } return; }
    r = new SR(); r.lang = 'tr-TR'; r.continuous = true; r.interimResults = true;
    temel = soru.value ? soru.value.replace(/\s*$/, ' ') : '';
    r.onresult = (e) => { let kesin = '', ara = ''; for (let i = 0; i < e.results.length; i++) { const x = e.results[i][0].transcript; if (e.results[i].isFinal) kesin += x; else ara += x; } soru.value = temel + kesin + ara; };
    r.onerror = (e) => { bitir(); durum.hidden = false; durum.textContent = e.error === 'not-allowed' ? 'Mikrofon izni verilmedi. Ayarlardan bu siteye mikrofon izni ver ya da klavyedeki mikrofonu kullan.' : 'Dikte durdu (' + e.error + '). Tekrar bas.'; };
    r.onend = () => { if (acik) bitir(); };
    try { r.start(); acik = true; mik.setAttribute('aria-pressed', 'true'); mik.classList.add('dinliyor'); durum.hidden = false; durum.textContent = 'Dinliyorum… Bitirince mikrofona tekrar bas.'; } catch (e) { bitir(); }
  });
}

// ---------- Canlı fiyat (Twelve Data, anahtar yalnızca cihazda) ----------
const CANLI_SEMBOL = { spy: 'SPY', qqq: 'QQQ', usdtry: 'USD/TRY', gold: 'XAU/USD', btc: 'BTC/USD', eth: 'ETH/USD' };
const depo = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* depolama yok */ } } };
let canliZamanlayici = null, gorunurDinleyici = false;

function canliUygula(D, canli) {
  const son = D.base[D.base.length - 1];
  const satir = { ...son, tarih: canli.tarih };
  for (const k of Object.keys(CANLI_SEMBOL)) satir[k] = canli.fiyat[k] ?? son[k];
  D.fiyat = satir.tarih > son.tarih ? [...D.base, satir] : [...D.base.slice(0, -1), satir];
  const G = cizPortfoy(D); cizTest(D, G); cizTeknik(D);
  const saat = new Date(canli.zaman).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const eksik = Object.keys(CANLI_SEMBOL).filter((k) => canli.fiyat[k] === undefined).map((k) => CANLI_SEMBOL[k]);
  D.canli = true; $('#top-sub').textContent = `Canlı ${saat}`;
  $('#canli-durum').textContent = `Canlı fiyatlar · ${saat}` + (eksik.length ? ` (${eksik.join(', ')} günlük kapanıştan)` : '');
  $('#canli-nokta').className = 'live-dot on';
}

async function canliCek(D, zorla) {
  const key = depo.get('td_key'); if (!key) return;
  const onceki = JSON.parse(depo.get('td_son') || 'null');
  if (!zorla && onceki && Date.now() - onceki.zaman < 60000) { canliUygula(D, onceki); return; }
  $('#canli-durum').textContent = 'Canlı fiyatlar alınıyor…';
  try {
    const url = 'https://api.twelvedata.com/price?symbol=' + encodeURIComponent(Object.values(CANLI_SEMBOL).join(',')) + '&apikey=' + encodeURIComponent(key);
    const j = await (await fetch(url, { cache: 'no-store' })).json();
    if (j.status === 'error') throw new Error(j.message || 'API hatası');
    const fiyat = {};
    for (const [k, sym] of Object.entries(CANLI_SEMBOL)) { const p = parseFloat(j[sym] && j[sym].price); if (Number.isFinite(p) && p > 0) fiyat[k] = p; }
    if (!Object.keys(fiyat).length) throw new Error('Fiyat gelmedi');
    const now = new Date(); const tarih = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const canli = { zaman: Date.now(), tarih, fiyat };
    depo.set('td_son', JSON.stringify(canli)); canliUygula(D, canli);
  } catch (e) {
    $('#canli-nokta').className = 'live-dot err';
    $('#canli-durum').textContent = 'Canlı fiyat alınamadı: ' + e.message + '. Günlük kapanış gösteriliyor.';
    if (onceki) canliUygula(D, onceki);
  }
}

// Anahtar hesaba bağlı: Supabase 'ayarlar' tablosunda (RLS: yalnızca sen, onaylı oturumla). Repoda yok.
async function anahtarBulut(islem, deger) {
  try {
    if (!window.OTURUM) await new Promise((ok) => window.addEventListener('oturum-hazir', () => ok(), { once: true }));
    const sb = await window.SBhazir; const uid = window.OTURUM.user.id;
    if (islem === 'oku') { const { data } = await sb.from('ayarlar').select('deger').eq('anahtar', 'td_key').maybeSingle(); return data ? data.deger : null; }
    if (islem === 'yaz') await sb.from('ayarlar').upsert({ user_id: uid, anahtar: 'td_key', deger, guncelleme: new Date().toISOString() });
    if (islem === 'sil') await sb.from('ayarlar').delete().eq('anahtar', 'td_key');
  } catch (e) { return null; }
  return null;
}
let anahtarDenendi = false;

function canliBaslat(D) {
  const var_ = !!depo.get('td_key');
  if (!var_ && !anahtarDenendi) { anahtarDenendi = true; anahtarBulut('oku').then((k) => { if (k) { depo.set('td_key', k); canliBaslat(D); } }); }
  else if (var_ && !anahtarDenendi) { anahtarDenendi = true; anahtarBulut('oku').then((k) => { if (!k) anahtarBulut('yaz', depo.get('td_key')); }); }
  $('#canli-yenile').hidden = !var_;
  if (!var_) { $('#canli-durum').textContent = 'Günlük kapanış fiyatları · canlı fiyat için aşağıdan anahtar ekle'; $('#canli-nokta').className = 'live-dot'; }
  $('#canli-kaydet').onclick = () => { const v = $('#canli-anahtar').value.trim(); if (!v) return; depo.set('td_key', v); anahtarBulut('yaz', v); $('#canli-anahtar').value = ''; $('#canli-ayar').open = false; canliBaslat(D); canliCek(D, true); };
  $('#canli-sil').onclick = () => { depo.set('td_key', null); anahtarBulut('sil'); depo.set('td_son', null); D.fiyat = D.base; D.canli = false; const G = cizPortfoy(D); cizTest(D, G); cizTeknik(D); canliBaslat(D); };
  $('#canli-yenile').onclick = () => canliCek(D, true);
  clearInterval(canliZamanlayici);
  if (var_) {
    canliCek(D, false);
    canliZamanlayici = setInterval(() => { if (document.visibilityState === 'visible') canliCek(D, true); }, 5 * 60000);
    if (!gorunurDinleyici) { gorunurDinleyici = true; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && depo.get('td_key')) canliCek(D, false); }); }
  }
}

// ---------- Piyasa (TradingView widget'ları) ----------
let IZ = null, aktifListe = 0, piyasaHazir = false, aktifSembol = null;
const uygulamaUrl = () => location.origin + location.pathname;
function tvWidget(hedef, dosya, ayar) {
  hedef.replaceChildren();
  const kap = el('div', 'tradingview-widget-container'); const ic = el('div', 'tradingview-widget-container__widget'); kap.append(ic);
  const sc = document.createElement('script'); sc.type = 'text/javascript'; sc.async = true;
  sc.src = 'https://s3.tradingview.com/external-embedding/' + dosya; sc.text = JSON.stringify(ayar);
  kap.append(sc); hedef.append(kap);
}
const formulMu = (s) => /[\/\-*+]/.test(s.split(':').slice(1).join(':'));
const disarida = (s) => (IZ.tv_uygulama || []).includes(s);
const tvLink = (s) => 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(s);
// BIST: TradingView gömülü araçları göstermediği için kendi tablomuz (data/bist.json, günlük kapanış).
let BIST = null, bistGrup = 'Endeks';
function izgi(seri) {
  const ns = 'http://www.w3.org/2000/svg', w = 64, h = 18, mn = Math.min(...seri), mx = Math.max(...seri), r = mx - mn || 1;
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('class', 'izgi');
  const pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('points', seri.map((v, i) => `${(i / (seri.length - 1) * w).toFixed(1)},${(h - 1 - (v - mn) / r * (h - 2)).toFixed(1)}`).join(' '));
  pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', seri[seri.length - 1] >= seri[0] ? 'var(--good, #3fb950)' : 'var(--bad, #f85149)'); pl.setAttribute('stroke-width', '1.5');
  svg.append(pl); return svg;
}
async function bistCiz() {
  const k = $('#bist-kutu'); k.hidden = false;
  if (!BIST) BIST = await fetch('data/bist.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  k.replaceChildren();
  if (!BIST || !BIST.semboller.length) { k.append(el('p', 'small muted', 'BIST verisi henüz gelmedi; ilk güncellemeden sonra burada görünecek.')); return; }
  const seg = el('div', 'seg'); seg.setAttribute('role', 'group');
  for (const g of ['Endeks', 'Sektör', 'Hisse']) { const b = el('button', '', g === 'Sektör' ? 'Sektörler' : g === 'Hisse' ? 'Hisseler' : 'Endeksler'); b.type = 'button'; b.setAttribute('aria-pressed', String(g === bistGrup)); b.onclick = () => { bistGrup = g; bistCiz(); }; seg.append(b); }
  const yuzde = (v) => { const t = el('td', 'num', v === null || v === undefined ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + '%' + fmt.num(Math.abs(v), 1)); if (v > 0) t.classList.add('good'); else if (v < 0) t.classList.add('bad'); return t; };
  const tb = el('table', 'tablo bist'); const th = el('tr'); ['', 'Son', 'Gün', 'Hafta', 'Ay', 'Yıl'].forEach((x) => th.append(el('th', x ? 'num' : '', x))); const thead = el('thead'); thead.append(th); tb.append(thead);
  const body = el('tbody');
  for (const x of BIST.semboller.filter((s) => s.grup === bistGrup)) {
    const tr = el('tr'); const a = el('td'); const l = el('a', 'lnk', x.ad); l.href = tvLink(x.kod === 'XU100USD' ? 'BIST:XU100/FX_IDC:USDTRY' : 'BIST:' + x.kod); l.target = '_blank'; l.rel = 'noopener';
    a.append(l, el('span', 'k', x.kod === 'XU100USD' ? 'XU100 ÷ USDTRY' : x.kod)); if (x.iz && x.iz.length > 2) a.append(izgi(x.iz));
    tr.append(a, el('td', 'num', fmt.num(x.son, x.son < 100 ? 2 : 0)), yuzde(x.gun), yuzde(x.hafta), yuzde(x.ay), yuzde(x.yil)); body.append(tr);
  }
  tb.append(body);
  const tarih = BIST.semboller.map((s) => s.tarih).sort().pop();
  const sar = el('div', 'tablewrap'); sar.append(tb);
  k.append(seg, sar, el('p', 'small muted', `Son kapanış ${fmt.tarih(tarih)} · Hafta = 5, ay = 21 işlem günü · Yıl = yılbaşından beri · Kaynak: ${BIST.kaynak}. TL bazlı getiriler enflasyonla birlikte okunmalı; dolar satırı kur etkisini ayırır.`));
}
function piyasaListe(i) {
  aktifListe = i; depo.set('piyasa_liste', String(i)); const L = IZ.listeler[i];
  document.querySelectorAll('#liste-sec button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  const not = $('#liste-not'); not.hidden = !L.not; not.textContent = L.not || '';
  const bistMi = L.kaynak === 'bist';
  ['#grafik-baslik', '#grafik-ipucu', '#sembol-sec'].forEach((q) => { $(q).hidden = bistMi; });
  if (bistMi) { $('#tv-fiyat').hidden = true; $('#tv-grafik').hidden = true; $('#sembol-neden').hidden = true; bistCiz(); return; }
  $('#bist-kutu').hidden = true;
  const fiyatli = L.semboller.filter(([s]) => !formulMu(s) && !disarida(s));
  $('#tv-fiyat').hidden = !fiyatli.length;
  $('#tv-fiyat').style.height = (64 + fiyatli.length * 47) + 'px';
  if (fiyatli.length) tvWidget($('#tv-fiyat'), 'embed-widget-market-quotes.js', {
    width: '100%', height: '100%', isTransparent: false, colorTheme: 'dark', locale: 'tr', showSymbolLogo: true, largeChartUrl: uygulamaUrl(),
    symbolsGroups: [{ name: L.ad, symbols: fiyatli.map(([s, ad]) => ({ name: s, displayName: ad })) }],
  });
  const ch = $('#sembol-sec'); ch.replaceChildren();
  L.semboller.forEach(([s, ad, neden]) => {
    if (disarida(s)) { const a = el('a', 'dis', ad + ' ↗'); a.href = tvLink(s); a.target = '_blank'; a.rel = 'noopener'; ch.append(a); return; }
    const b = el('button', '', ad); b.type = 'button'; b.dataset.s = s; b.onclick = () => piyasaGrafik(s, ad, neden); ch.append(b);
  });
  const ilk = L.semboller.find(([s]) => !disarida(s));
  $('#tv-grafik').hidden = !ilk; $('#grafik-baslik').textContent = ilk ? 'Grafik' : 'Grafik (TradingView\'de açılır)';
  if (ilk) piyasaGrafik(ilk[0], ilk[1], ilk[2]); else $('#sembol-neden').hidden = true;
}
function piyasaGrafik(s, ad, neden) {
  aktifSembol = s;
  document.querySelectorAll('#sembol-sec button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === s)));
  $('#tv-grafik').hidden = false; $('#grafik-baslik').textContent = 'Grafik: ' + (ad || s);
  const n = $('#sembol-neden'); n.hidden = !neden; n.textContent = neden || '';
  tvWidget($('#tv-grafik'), 'embed-widget-advanced-chart.js', {
    autosize: true, symbol: s, interval: 'D', timezone: 'Europe/Istanbul', theme: 'dark', style: '1', locale: 'tr',
    allow_symbol_change: true, hide_side_toolbar: true, withdateranges: true, backgroundColor: 'rgba(23,33,44,1)', gridColor: 'rgba(38,50,62,0.6)',
    studies: ['STD;RSI'], support_host: 'https://www.tradingview.com',
  });
}
async function piyasaBaslat(acilacak) {
  if (!IZ) IZ = await fetch('data/izleme.json', { cache: 'no-cache' }).then((r) => r.json());
  if (!piyasaHazir) {
    piyasaHazir = true;
    tvWidget($('#tv-bant'), 'embed-widget-ticker-tape.js', { symbols: IZ.bant.map((s) => ({ proName: s })), showSymbolLogo: true, isTransparent: false, displayMode: 'compact', colorTheme: 'dark', locale: 'tr', largeChartUrl: uygulamaUrl() });
    const sec = $('#liste-sec');
    IZ.listeler.forEach((L, i) => { const b = el('button', '', L.ad); b.type = 'button'; b.onclick = () => piyasaListe(i); sec.append(b); });
    const kayitli = +(depo.get('piyasa_liste') || 0); piyasaListe(kayitli < IZ.listeler.length ? kayitli : 0);
    if (depo.get('piyasa_mod') === 'yatirimci') document.querySelector('#piyasa-mod button[data-m=yatirimci]').click();
  }
  if (acilacak) { piyasaGrafik(acilacak, acilacak); $('#grafik-baslik').scrollIntoView({ behavior: 'smooth' }); }
}

// ---------- Yatırımcılar (13F) ----------
let YT = null, aktifYat = 0;
const usd = (v) => v >= 1e9 ? '$' + fmt.num(v / 1e9, 1) + ' mlr' : '$' + fmt.num(v / 1e6, 0) + ' mn';
const ayAd = (s) => { const d = new Date(s + 'T00:00:00Z'); return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
function hisseDugme(r) {
  const b = el('button', 'lnk'); b.type = 'button'; b.append(document.createTextNode(r.ad)); if (r.ticker) b.append(el('span', 'tk', r.ticker));
  if (r.ticker) b.onclick = () => yatGrafik(r.ticker, r.ad); else { b.disabled = true; b.title = 'Borsa sembolü bulunamadı'; }
  return b;
}
function yatGrafik(t, ad) {
  $('#y-grafik-baslik').textContent = 'Grafik: ' + ad + ' (' + t + ')';
  tvWidget($('#tv-grafik2'), 'embed-widget-advanced-chart.js', { autosize: true, symbol: t, interval: 'W', timezone: 'Europe/Istanbul', theme: 'dark', style: '1', locale: 'tr',
    allow_symbol_change: true, hide_side_toolbar: true, withdateranges: true, backgroundColor: 'rgba(23,33,44,1)', gridColor: 'rgba(38,50,62,0.6)', support_host: 'https://www.tradingview.com' });
}
function yatCiz(i) {
  aktifYat = i; depo.set('yat_secim', String(i)); const Y = YT.yatirimcilar[i];
  document.querySelectorAll('#yat-sec button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  $('#y-ad').textContent = Y.ad; $('#y-yon').textContent = Y.yonetici; $('#y-tarz').textContent = Y.tarz;
  $('#y-toplam').textContent = usd(Y.toplam_usd); $('#y-poz').textContent = Y.pozisyon; $('#y-donem').textContent = ayAd(Y.donem);
  $('#y-dos').textContent = 'Bildirim: ' + ayAd(Y.dosyalama); $('#y-edgar').href = Y.edgar;
  const u = $('#y-uyari'); u.hidden = Y.guncel_mi; u.textContent = Y.guncel_mi ? '' : 'Bu yatırımcı artık 13F vermiyor; gösterilen veri eski.'; u.className = 'small bad';
  const max = Math.max(...Y.ilk10.map((r) => r.agirlik));
  const tb = $('#y-ilk10'); tb.replaceChildren();
  for (const r of Y.ilk10) {
    const tr = el('tr'); const a = el('td'); a.append(hisseDugme(r));
    const w = el('td', 'num'); const bar = el('span', 'bar'); bar.style.width = Math.max(2, r.agirlik / max * 60) + 'px'; w.append(bar, document.createTextNode('%' + fmt.num(r.agirlik, 1)));
    tr.append(a, w, el('td', 'num', usd(r.deger_usd))); tb.append(tr);
  }
  const dg = $('#y-degisim'); dg.replaceChildren();
  const grup = [['yeni', 'Yeni alınanlar', (r) => '%' + fmt.num(r.agirlik, 1) + ' ağırlık', 'good'], ['artan', 'Artırılanlar', (r) => fmt.pct(r.oran) + ' hisse', 'good'],
    ['azalan', 'Azaltılanlar', (r) => fmt.pct(r.oran) + ' hisse', 'bad'], ['cikan', 'Tamamen satılanlar', () => 'çıktı', 'bad']];
  for (const [k, baslik, yaz, cls] of grup) {
    if (!Y[k] || !Y[k].length) continue;
    const kutu = el('div', 'chg'); kutu.append(el('h3', '', baslik)); const ul = el('ul');
    Y[k].forEach((r) => { const li = el('li'); li.append(hisseDugme(r), el('span', cls, yaz(r))); ul.append(li); });
    kutu.append(ul); dg.append(kutu);
  }
  if (!dg.children.length) dg.append(el('p', 'small muted', 'Bu çeyrekte kayda değer değişiklik yok.'));
  $('#y-opsiyon-kutu').hidden = !Y.opsiyon.length;
  const to = $('#y-opsiyon'); to.replaceChildren();
  Y.opsiyon.forEach((r) => { const tr = el('tr'); const a = el('td'); a.append(hisseDugme(r)); tr.append(a, el('td', r.tur === 'PUT' ? 'bad' : 'good', r.tur), el('td', 'num', r.deger_usd ? usd(r.deger_usd) : '—')); to.append(tr); });
  const ilk = Y.ilk10.find((r) => r.ticker); if (ilk) yatGrafik(ilk.ticker, ilk.ad);
}
function ortakSinyal() {
  const m = new Map();
  for (const Y of YT.yatirimcilar.filter((y) => y.guncel_mi)) {
    for (const [k, yon] of [['yeni', 1], ['artan', 1], ['azalan', -1], ['cikan', -1]]) for (const r of Y[k]) {
      if (!r.ticker) continue; const o = m.get(r.ticker) || { ad: r.ad, ticker: r.ticker, al: [], sat: [] };
      (yon > 0 ? o.al : o.sat).push(Y.ad.split(' ')[0]); m.set(r.ticker, o);
    }
  }
  const L = [...m.values()].filter((o) => o.al.length + o.sat.length >= 2).sort((a, b) => (b.al.length + b.sat.length) - (a.al.length + a.sat.length)).slice(0, 10);
  const box = $('#ortak-liste'); box.replaceChildren();
  for (const o of L) {
    const d = el('div', 'ortak-satir'); const sol = el('div'); sol.append(hisseDugme(o));
    const sag = el('div', 'kim'); if (o.al.length) sag.append(el('div', 'good', '▲ ' + o.al.join(', '))); if (o.sat.length) sag.append(el('div', 'bad', '▼ ' + o.sat.join(', ')));
    d.append(sol, sag); box.append(d);
  }
  if (!L.length) box.append(el('p', 'small muted', 'Bu çeyrekte ortak hamle yok.'));
}
async function yatBaslat() {
  if (YT) return;
  YT = await fetch('data/yatirimcilar.json', { cache: 'no-cache' }).then((r) => r.json());
  const sec = $('#yat-sec'); YT.yatirimcilar.forEach((Y, i) => { const b = el('button', '', Y.yonetici.split(' (')[0].replace("Ray Dalio'nun kurduğu fon", 'Bridgewater')); b.type = 'button'; b.onclick = () => yatCiz(i); sec.append(b); });
  const ys = +(depo.get('yat_secim') || 0); ortakSinyal(); yatCiz(ys < YT.yatirimcilar.length ? ys : 0); yeniBildirimKontrol();
}
// SEC'te daha yeni 13F var mı? (data.sec.gov tarayıcıdan okunabiliyor; bildirimin içeriği okunamadığı için güncellemeyi Claude yapar)
async function yeniBildirimKontrol() {
  const yeni = [];
  await Promise.all(YT.yatirimcilar.filter((y) => y.guncel_mi).map(async (Y) => {
    try {
      const j = await (await fetch(`https://data.sec.gov/submissions/CIK${String(Y.cik).padStart(10, '0')}.json`)).json();
      const f = j.filings.recent;
      for (let i = 0; i < f.form.length; i++) if (f.form[i] === '13F-HR') { if (f.reportDate[i] > Y.donem) yeni.push(`${Y.ad} (${ayAd(f.reportDate[i])} dönemi, ${ayAd(f.filingDate[i])} bildirildi)`); break; }
    } catch (e) { /* SEC'e ulaşılamazsa sessiz geç */ }
  }));
  const n = $('#yeni-13f'); n.hidden = !yeni.length; if (!yeni.length) return;
  n.replaceChildren(el('b', '', 'Yeni 13F bildirimi var: '), document.createTextNode(yeni.join('; ') + '. '));
  const a = el('a', '', "Claude'a güncellet"); a.href = 'https://claude.ai/code/session_018FsVE3GeNDBYioS1xvuHjN'; a.target = '_blank'; a.rel = 'noopener';
  a.onclick = () => { try { navigator.clipboard.writeText('Yatırımcıları güncelle: yeni 13F bildirimleri geldi.'); } catch (e) { /* kopyalama yoksa geç */ } };
  n.append(a, el('span', 'small muted', ' (mesaj kopyalanır, sohbete yapıştır)'));
}
document.querySelectorAll('#piyasa-mod button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#piyasa-mod button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  const y = b.dataset.m === 'yatirimci'; $('#panel-izleme').hidden = y; $('#panel-yatirimci').hidden = !y; depo.set('piyasa_mod', b.dataset.m);
  if (y) yatBaslat().catch((e) => { $('#ortak-liste').textContent = 'Veri yüklenemedi: ' + e.message; });
}));


// ---------- Dağılım simülatörü ----------
const SIM_VARLIK = [
  { k: 'mevduat', ad: 'TL mevduat', maliyet: 0 }, { k: 'gold', ad: 'Altın', maliyet: 1 }, { k: 'usd', ad: 'Dolar', maliyet: 0.2 },
  { k: 'spy', ad: 'S&P 500 (SPY)', maliyet: 0.25 }, { k: 'qqq', ad: 'Nasdaq 100 (QQQ)', maliyet: 0.25 },
  { k: 'btc', ad: 'Bitcoin', maliyet: 0.5 }, { k: 'eth', ad: 'Ethereum', maliyet: 0.5 }, { k: 'nakit', ad: 'Nakit (para piyasası fonu)', maliyet: 0 },
];
const SIM_SABLON = {
  'Mevcut': { mevduat: 20, gold: 15, usd: 10, spy: 25, qqq: 10, btc: 6, eth: 4, nakit: 10 },
  'Temkinli': { mevduat: 50, gold: 20, usd: 15, spy: 10, qqq: 0, btc: 0, eth: 0, nakit: 5 },
  'Dengeli': { mevduat: 30, gold: 15, usd: 10, spy: 25, qqq: 10, btc: 5, eth: 0, nakit: 5 },
  'Agresif': { mevduat: 10, gold: 10, usd: 0, spy: 35, qqq: 25, btc: 12, eth: 5, nakit: 3 },
  'Tamamı mevduat': { mevduat: 100, gold: 0, usd: 0, spy: 0, qqq: 0, btc: 0, eth: 0, nakit: 0 },
};
const simFiyat = (k, r, b) => (k === 'nakit' ? nakitBuyume(b.tarih, r.tarih) : k === 'mevduat' ? mevduatBuyume(b.tarih, r.tarih) : fiyatTL(k, r));
function simule(D, w, ay, denge) {
  const rows = D.fiyat; const s0 = new Date(rows[rows.length - 1].tarih + 'T00:00:00Z'); s0.setUTCMonth(s0.getUTCMonth() - ay);
  const seri = rows.filter((r) => r.tarih >= s0.toISOString().slice(0, 10)); const b = seri[0];
  const V0 = 100000; let u = {}, maliyet = 0;
  for (const a of SIM_VARLIK) { const t = V0 * (w[a.k] || 0) / 100; const c = t * a.maliyet / 100; maliyet += c; u[a.k] = (t - c) / simFiyat(a.k, b, b); }
  let sonDenge = b.tarih.slice(0, 7), dengeSay = 0;
  const out = seri.map((r, i) => {
    let V = SIM_VARLIK.reduce((t, a) => t + u[a.k] * simFiyat(a.k, r, b), 0);
    const ayS = r.tarih.slice(0, 7);
    const zaman = denge === 'aylik' ? ayS !== sonDenge : denge === 'ceyrek' ? (ayS !== sonDenge && gunFarki(sonDenge + '-01', ayS + '-01') >= 89) : false;
    if (i > 0 && zaman && i < seri.length - 1) {
      let c = 0; for (const a of SIM_VARLIK) c += Math.abs(V * (w[a.k] || 0) / 100 - u[a.k] * simFiyat(a.k, r, b)) * a.maliyet / 100;
      maliyet += c; V -= c; for (const a of SIM_VARLIK) u[a.k] = V * (w[a.k] || 0) / 100 / simFiyat(a.k, r, b);
      sonDenge = ayS; dengeSay++;
    }
    return { tarih: r.tarih, v: V };
  });
  let tepe = 0, dd = 0, enKotu = 0; const getiriler = [];
  out.forEach((o, i) => { tepe = Math.max(tepe, o.v); dd = Math.min(dd, o.v / tepe - 1); if (i) { const g = o.v / out[i - 1].v - 1; getiriler.push(g); enKotu = Math.min(enKotu, g); } });
  const ort = getiriler.reduce((t, x) => t + x, 0) / Math.max(1, getiriler.length);
  const sd = Math.sqrt(getiriler.reduce((t, x) => t + (x - ort) ** 2, 0) / Math.max(1, getiriler.length - 1));
  return { seri: out, son: out[out.length - 1].v, dd: dd * 100, oynak: sd * Math.sqrt(52) * 100, enKotu: enKotu * 100, maliyet, dengeSay, bas: b.tarih };
}
let simW = null, simAy = 24, simDenge = 'yok';
function simCiz(D) {
  const w = simW, m = SIM_SABLON['Mevcut'];
  const S = simule(D, w, simAy, simDenge), M = simule(D, m, simAy, simDenge), B = backtest(D, simAy);
  const tufe = B.seri.map((r) => r.tufe), tufeG = tufe[tufe.length - 1] / tufe[0] - 1;
  const satir = (ad, son, dd, oy, alt) => {
    const g = son / 100000 - 1, reel = ((1 + g) / (1 + tufeG) - 1) * 100; const tr = el('tr'); const a = el('td'); a.append(el('span', '', ad)); if (alt) a.append(el('span', 'k', alt));
    const gc = el('td', 'num'); gc.append(el('span', '', fmt.pct(g * 100)), el('span', 'k', fmt.tl(son) + ' TL')); tone(gc, g);
    const rc = el('td', 'num', fmt.pct(reel)); tone(rc, reel);
    tr.append(a, gc, rc, el('td', 'num', dd === null ? '—' : fmt.pct(dd)), el('td', 'num', oy === null ? '—' : '%' + fmt.num(oy, 0))); return tr;
  };
  const mevSon = B.seri[B.seri.length - 1].mevduat * 100000 / B.seri[0].mevduat;
  $('#sim-tablo').replaceChildren(
    satir('Senin', S.son, S.dd, S.oynak),
    satir('Mevcut', M.son, M.dd, M.oynak),
    satir('Mevduat', mevSon, 0, 0), satir('TÜFE', 100000 * (1 + tufeG), null, null));
  $('#sim-not').textContent = `${fmt.tarih(S.bas)} kapanışından bugüne, haftalık kapanışlarla. En kötü hafta: seninki ${fmt.pct(S.enKotu)}, mevcut ${fmt.pct(M.enKotu)}. İşlem maliyeti: ${fmt.tl(S.maliyet)} TL. ` + (simDenge === 'yok' ? 'Yeniden dengeleme yok.' : `${S.dengeSay} kez yeniden dengelendi; her seferinde alınıp satılan tutara giriş maliyeti uygulandı.`);
  const rows = S.seri.map((r, i) => ({ tarih: r.tarih, sen: r.v, mevcut: M.seri[i].v, tufe: B.seri[i]?.tufe ?? null, mevduat: B.seri[i]?.mevduat ?? null, tahmin: B.seri[i]?.tahmin }));
  cizGrafik(rows.filter((r) => r.tufe !== null), $('#sim-chart'), ['sen', 'tufe', 'mevcut', 'mevduat'], { sen: 'Senin dağılımın', tufe: 'TÜFE', mevcut: 'Mevcut dağılım', mevduat: 'Mevduat' }, ['c0', 'c1', 'c2', 'c3']);
}
function simBaslat(D) {
  try { simW = JSON.parse(depo.get('sim_w') || 'null'); } catch (e) { simW = null; }
  if (!simW || SIM_VARLIK.some((a) => typeof simW[a.k] !== 'number')) simW = { ...SIM_SABLON['Mevcut'] };
  const kap = $('#sim-kaydirici'); kap.replaceChildren(); const deger = {};
  for (const a of SIM_VARLIK) {
    const r = el('div', 'sim-satir'); const l = el('label', '', a.ad); l.htmlFor = 'sim-' + a.k;
    const i = el('input'); i.type = 'range'; i.min = 0; i.max = 100; i.step = 1; i.id = 'sim-' + a.k; i.value = simW[a.k];
    if (a.k === 'nakit') { i.disabled = true; i.title = 'Kalan pay otomatik nakde gider'; }
    const v = el('span', 'sim-deger', '%' + simW[a.k]); deger[a.k] = { i, v };
    i.oninput = () => {
      const digerleri = SIM_VARLIK.filter((x) => x.k !== a.k && x.k !== 'nakit').reduce((t, x) => t + simW[x.k], 0);
      let n = Math.min(+i.value, 100 - digerleri); i.value = n; simW[a.k] = n; simW.nakit = 100 - digerleri - n;
      v.textContent = '%' + n; deger.nakit.i.value = simW.nakit; deger.nakit.v.textContent = '%' + simW.nakit;
      document.querySelectorAll('#sim-sablon button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      depo.set('sim_w', JSON.stringify(simW)); clearTimeout(simBaslat.t); simBaslat.t = setTimeout(() => simCiz(D), 60);
    };
    r.append(l, i, v); kap.append(r);
  }
  const sab = $('#sim-sablon'); sab.replaceChildren();
  for (const ad of Object.keys(SIM_SABLON)) {
    const b = el('button', '', ad); b.type = 'button'; b.setAttribute('aria-pressed', String(SIM_VARLIK.every((a) => SIM_SABLON[ad][a.k] === simW[a.k])));
    b.onclick = () => { simW = { ...SIM_SABLON[ad] }; for (const a of SIM_VARLIK) { deger[a.k].i.value = simW[a.k]; deger[a.k].v.textContent = '%' + simW[a.k]; } sab.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); depo.set('sim_w', JSON.stringify(simW)); simCiz(D); };
    sab.append(b);
  }
  const seg = (sel, attr, setter) => document.querySelectorAll(sel + ' button').forEach((b) => b.addEventListener('click', () => { setter(b.dataset[attr]); document.querySelectorAll(sel + ' button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); simCiz(D); }));
  seg('#sim-sure', 'p', (v) => { simAy = +v; }); seg('#sim-denge', 'd', (v) => { simDenge = v; });
  simCiz(D);
}


// ---------- Veri arşivi ----------
const SURPRIZ = { sahin: 'Beklentiden sıkı / güçlü', guvercin: 'Beklentiden gevşek / zayıf', beklentide: 'Beklentide' };
const TEPKI = [['EURUSD', 'EUR/USD'], ['USDJPY', 'USD/JPY'], ['GLD', 'Altın'], ['SPY', 'S&P 500'], ['BTC', 'Bitcoin']];
let ARSIV = null, OHLC = null, arsivFiltre = '';
function tepki(kod, tarih) {
  const b = OHLC?.enstrumanlar?.[kod]?.bar; if (!b) return null;
  const i = b.findIndex((x) => x[0] === tarih); if (i < 1) return null;
  return (b[i][4] / b[i - 1][4] - 1) * 100;
}
function arsivCiz() {
  const L = ARSIV.filter((n) => !arsivFiltre || n.surpriz === arsivFiltre).sort((a, b) => (a.tarih < b.tarih ? 1 : -1));
  const kutu = $('#arsiv'); kutu.replaceChildren();
  if (!L.length) kutu.append(el('p', 'muted small', 'Bu filtrede kayıt yok.'));
  for (const n of L) {
    const d = el('details', 'ev arsiv-not'); const s = el('summary'); const g = fmt.gunAy(n.tarih);
    const dd = el('div', 'd'); dd.append(el('b', '', String(g.gun)), document.createTextNode(g.ay));
    const tt = el('div', 't'); tt.append(el('span', '', n.olay), el('span', 'u', n.ulke));
    s.append(dd, tt, el('span', 'chip sp-' + (n.surpriz || 'yok'), n.surpriz ? SURPRIZ[n.surpriz].split(' / ')[0].replace('Beklentiden ', '') : '—'));
    const body = el('div', 'body');
    const sat = (a, v) => { const p = el('p'); p.append(el('b', '', a + ': '), document.createTextNode(v)); body.append(p); };
    sat('Beklenti', n.beklenti || '—'); sat('Gerçekleşen', n.gerceklesen || '—');
    if (n.yorum) body.append(el('p', '', n.yorum));
    const ch = el('div', 'chips'); let var_ = false;
    for (const [k, ad] of TEPKI) { const v = tepki(k, n.tarih); if (v === null) continue; var_ = true; const c = el('span', 'chip', `${ad} ${fmt.pct(Math.round(v * 10) / 10)}`); tone(c, v); ch.append(c); }
    if (var_) { body.append(el('p', 'small muted', 'O günkü kapanış değişimi (o günün bütün haberlerini içerir, yalnızca bu verinin etkisi değildir):')); body.append(ch); }
    if (n.kaynak?.url) { const a = el('a', 'small', n.kaynak.ad); a.href = n.kaynak.url; a.target = '_blank'; a.rel = 'noopener'; const p = el('p'); p.append(a); body.append(p); }
    d.append(s, body); kutu.append(d);
  }
  // Sürpriz türüne göre ortalama tepki (en az 3 kayıt varsa)
  const oz = []; for (const k of ['sahin', 'guvercin']) {
    const N = ARSIV.filter((n) => n.surpriz === k); if (N.length < 3) continue;
    const ort = (kod) => { const v = N.map((n) => tepki(kod, n.tarih)).filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const parca = TEPKI.map(([kod, ad]) => { const v = ort(kod); return v === null ? null : `${ad} ${fmt.pct(Math.round(v * 10) / 10)}`; }).filter(Boolean);
    oz.push(`${SURPRIZ[k]} (${N.length} kayıt) ortalama gün tepkisi: ${parca.join(', ')}.`);
  }
  $('#arsiv-ozet').textContent = oz.length ? oz.join(' ') : `${ARSIV.length} kayıt. Sürpriz türüne göre ortalama tepki en az 3 kayıt birikince burada görünecek.`;
}
async function arsivBaslat() {
  const get = (f) => fetch('data/' + f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  [ARSIV, OHLC] = await Promise.all([get('notlar.json'), get('ohlc.json')]);
  if (!Array.isArray(ARSIV)) { $('#arsiv').textContent = 'Arşiv henüz boş.'; return; }
  document.querySelectorAll('#arsiv-filtre button').forEach((b) => b.addEventListener('click', () => {
    arsivFiltre = b.dataset.s; document.querySelectorAll('#arsiv-filtre button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); arsivCiz();
  }));
  arsivCiz();
}

// ---------- Haftalık rapor ----------
// Raporlar kişisel rakam içerdiği için veritabanında; yalnızca giriş yapılmış (iki adımlı) oturum okuyabilir.
const oturumBekle = () => new Promise((ok) => (window.OTURUM ? ok() : window.addEventListener('oturum-hazir', () => ok(), { once: true })));
// ---------- Raporlar: günlük (otomatik), haftalık ve aylık (Claude yazar) + sesli okuma ----------
let RAPOR_TUR = depo.get('rapor_tur') || 'gunluk', SES_METIN = '';
async function raporBaslat() {
  document.querySelectorAll('#r-tur button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.t === RAPOR_TUR));
    b.onclick = () => { RAPOR_TUR = b.dataset.t; depo.set('rapor_tur', RAPOR_TUR); sesDurdur(); raporBaslat(); };
  });
  sesKur();
  if (RAPOR_TUR === 'gunluk') { $('#r-sec').hidden = true; return gunlukCiz(); }
  const ad = RAPOR_TUR === 'aylik' ? 'Aylık' : 'Haftalık';
  bosRapor(`${ad} rapor yükleniyor…`);
  await oturumBekle(); const sb = await window.SBhazir;
  const { data: L, error } = await sb.from('raporlar').select('tarih, baslik').eq('tur', RAPOR_TUR).order('tarih', { ascending: false });
  if (error || !L || !L.length) { bosRapor(RAPOR_TUR === 'aylik' ? 'İlk aylık rapor ayın 1\'inde gelecek.' : 'İlk haftalık rapor pazar akşamı gelecek.'); return; }
  const sec = $('#r-sec'); sec.replaceChildren();
  L.forEach((r) => { const o = el('option', '', fmt.tarih(r.tarih)); o.value = r.tarih; sec.append(o); });
  sec.hidden = L.length < 2; sec.onchange = () => { sesDurdur(); raporCiz(sec.value); };
  raporCiz(L[0].tarih);
}
function bosRapor(metin) {
  $('#r-baslik').textContent = RAPOR_TUR === 'aylik' ? 'Aylık rapor' : RAPOR_TUR === 'haftalik' ? 'Haftalık rapor' : 'Günlük özet';
  $('#r-hafta').textContent = metin; $('#r-sec').hidden = true;
  ['#r-sayi', '#r-mesaj', '#r-govde'].forEach((q) => $(q).replaceChildren()); $('#r-ozet').textContent = ''; $('#r-mesaj').hidden = true; $('#r-defter').hidden = true;
  SES_METIN = ''; $('#r-dinle').hidden = true;
}

// Günlük özet: uygulamadaki veriden otomatik (Claude yazmaz; her açılışta günceldir).
async function gunlukCiz() {
  bosRapor('Hazırlanıyor…');
  const D = window._D; if (!D) return;
  const G = guncel(D), simdi = Date.now(), gun = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'long' });
  const al = async (u) => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? r.json() : null; } catch (e) { return null; } };
  const [S, K, A, B] = await Promise.all([window._SAAT || al('https://raw.githubusercontent.com/alicancatik/demo-portfoy/veri/saatlik.json?t=' + Math.floor(simdi / 300000)), al('data/kaldirac.json'), al('data/analiz.json'), al('data/bist.json')]);
  const ses = [], ozet = [], mesaj = [];
  $('#r-baslik').textContent = 'Günlük özet'; $('#r-hafta').textContent = `${gun} · uygulamadaki veriden otomatik hazırlanır`;
  ses.push(`${gun}, günlük özet.`);
  // Portföy
  const gunluk = G.gun > 0 ? G.poz.reduce((t, x) => { const p = gunlukDegisim(D, x); return t + (p ? x.deger * (1 - 1 / (1 + p / 100)) : 0); }, 0) : 0;
  const Sx = $('#r-sayi'); const kutu = (a, v, ton, alt) => { const d = el('div', 'kpi'); const b = el('b', '', v); if (ton !== undefined) tone(b, ton); d.append(el('span', 'lbl', a), b); if (alt) d.append(el('span', 'sub muted', alt)); Sx.append(d); };
  kutu('Portföy', fmt.tl(G.toplam) + ' TL'); kutu('Son kapanışa göre', fmt.tlS(gunluk), gunluk); kutu('Başlangıçtan', fmt.pct(G.kar_pct), G.kar_pct, fmt.tlS(G.kar));
  const yon = (v) => (v > 0 ? 'arttı' : v < 0 ? 'azaldı' : 'değişmedi');
  ozet.push(`Portföy ${fmt.tl(G.toplam)} TL; son kapanışa göre ${fmt.tlS(gunluk)}, başlangıçtan beri ${fmt.pct(G.kar_pct)}.`);
  ses.push(`Portföyün değeri ${fmt.tl(G.toplam)} lira. ${Math.round(gunluk) ? `Son kapanışa göre ${fmt.tl(Math.abs(Math.round(gunluk)))} lira ${yon(gunluk)}.` : 'Son kapanıştan beri değişiklik yok.'} Başlangıçtan beri yüzde ${fmt.num(Math.abs(G.kar_pct), 1)} ${G.kar_pct >= 0 ? 'artıda' : 'ekside'}.`);
  // Kaldıraçlı kasa: son 24 saat
  let L = []; try { L = JSON.parse(localStorage.getItem('kaldirac_defter_v1') || '[]'); } catch (e) { /* yok */ }
  const s24 = (S?.kasa?.sinyaller || []).filter((x) => x.ts > simdi - 24 * 3600e3 && !x.bastirildi);
  const insAd = (k) => K?.enstrumanlar?.find((x) => x.kod === k)?.ad || k;
  const son24 = (t) => t && Date.parse(t.length > 10 ? t : t + 'T12:00:00Z') > simdi - 24 * 3600e3;
  const verilen = L.filter((t) => t.sinyal_id && s24.some((x) => x.id === t.sinyal_id)), dolan = L.filter((t) => son24(t.dolum?.tarih)), kapanan = L.filter((t) => son24(t.kapanis?.tarih));
  const acik = L.filter((t) => t.durum === 'acik' && !t.kapanis), kasa = (K?.kasa_tl || 5000) + (typeof window.kasaKZ === 'function' ? window.kasaKZ() : 0);
  const net = kapanan.reduce((a, t) => a + (t.net || 0), 0);
  kutu('Kaldıraçlı kasa', fmt.tl(kasa) + ' TL', kasa - (K?.kasa_tl || 5000), `${acik.length} açık işlem`);
  const sList = s24.map((x) => insAd(x.kod) + ' ' + (x.yon === 1 ? 'al' : 'sat')).join(', ');
  const kTxt = s24.length ? `Son 24 saatte ${s24.length} sinyal geldi: ${sList}. ${verilen.length ? `${verilen.length} tanesine emir verdin.` : s24.length === 1 ? 'Bu sinyale emir vermedin.' : 'Hiçbirine emir vermedin.'}` : 'Son 24 saatte yeni sinyal gelmedi.';
  mesaj.push(kTxt);
  ses.push(kTxt);
  if (dolan.length || kapanan.length) { const t = `${dolan.length} emir doldu, ${kapanan.length} işlem kapandı${kapanan.length ? ` (net ${fmt.tlS(net)})` : ''}.`; mesaj.push(t); ses.push(t.replace(/\(net ([^)]*)\)/, ', net sonuç $1')); }
  else if (acik.length) { const t = `${acik.length} açık işlem taşınıyor; kapanışlar kurala göre otomatik işlenir.`; mesaj.push(t); ses.push(t); }
  // Ana portföy sistemi
  const V = S?.portfoy?.varliklar || {}, al_ = [], sat_ = [];
  for (const [v, d] of Object.entries(V)) for (const u of ['orta', 'uzun']) { if (d[u]?.al) al_.push(`${d.ad} (${u === 'orta' ? 'orta' : 'uzun'} vade)`); }
  for (const [v, d] of Object.entries(V)) if (d.firsat?.al) al_.push(`${d.ad} (fırsat alımı, nakit rezerv)`);
  const pTxt = al_.length ? `Ana portföyde alım koşulu oluşan varlık: ${al_.join(', ')}. Öneriyi İşlemler → Portföy'den tek tuşla uygulayabilirsin.` : 'Ana portföyde yeni sistem önerisi yok; mevduat şu an trendleri geride bırakıyor.';
  mesaj.push(pTxt); ses.push(pTxt.replace('İşlemler → Portföy\'den', 'İşlemler sekmesinden'));
  // Piyasa: son 24 saatte en çok hareket edenler
  const hareket = [];
  for (const [kod, v] of Object.entries(S?.kasa?.enstrumanlar || {})) { const b = v.bar || []; if (b.length < 25) continue; const son = b[b.length - 1], once = b.find((x) => x[0] * 1000 >= son[0] * 1000 - 24 * 3600e3) || b[b.length - 25]; hareket.push({ ad: insAd(kod), p: (son[4] / once[4] - 1) * 100 }); }
  const bist = B?.semboller?.find((x) => x.kod === 'XU100'); if (bist?.gun != null) hareket.push({ ad: 'BIST 100 (son seans)', p: bist.gun });
  hareket.sort((a, b) => Math.abs(b.p) - Math.abs(a.p));
  const Gv = $('#r-govde'); const bolum = (b, ...ic) => { const d = el('section', 'r-bolum'); d.append(el('h4', '', b), ...ic); Gv.append(d); };
  if (hareket.length) {
    const m = Math.max(1, ...hareket.map((x) => Math.abs(x.p))); const kap = el('div', 'cb-grup'); hareket.slice(0, 8).forEach((x) => kap.append(cubuk(x.ad, x.p, m, undefined, true)));
    bolum('Piyasa: son 24 saat', kap);
    const ilk = hareket.slice(0, 3).map((x) => `${x.ad.replace(' (son seans)', ' son seansta')} yüzde ${fmt.num(Math.abs(x.p), 1)} ${x.p >= 0 ? 'yükseldi' : 'düştü'}`).join(', ');
    ses.push(`Piyasada en büyük hareketler: ${ilk}.`);
  }
  // Takvim: bugün ve yarın
  const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }), yarin = new Date(simdi + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const olay = (A?.takvim || []).filter((e) => e.tarih === bugun || e.tarih === yarin).sort((a, b) => (a.tarih + (a.saat || '')).localeCompare(b.tarih + (b.saat || '')));
  if (olay.length) {
    const ul = el('ul', 'r-takvim'); for (const e of olay) { const li = el('li'); li.append(el('b', '', `${e.tarih === bugun ? 'Bugün' : 'Yarın'} ${e.saat || ''}`), el('span', '', `${e.baslik} ${'●'.repeat(e.onem || 1)}`)); ul.append(li); }
    bolum('Bugün ve yarın', ul);
    ses.push('Takvimde: ' + olay.map((e) => `${e.tarih === bugun ? 'bugün' : 'yarın'} ${e.saat ? 'saat ' + e.saat : ''} ${e.baslik}${e.onem === 3 ? ', önemli veri; ilgili enstrümanlarda haber filtresi devrede' : ''}`).join('; ') + '.');
  } else ses.push('Bugün ve yarın takvimde önemli bir veri yok.');
  // Frenler
  try { const FR = KD.frenler(L, bugun, K, [], 99999); if (!FR.yeniIslem) { const t = 'Fren devrede: ' + FR.liste.map((x) => x.metin).join(' '); mesaj.push(t); ses.push(t); } } catch (e) { /* yok */ }
  $('#r-ozet').textContent = ozet.join(' ');
  const M = $('#r-mesaj'); M.replaceChildren(); mesaj.forEach((m) => M.append(el('li', '', m))); M.hidden = !mesaj.length;
  $('#r-hafta').textContent = `${gun} · uygulamadaki veriden otomatik hazırlanır${S?.guncelleme ? ' · piyasa verisi ' + new Date(S.guncelleme).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : ''}`;
  ses.push('Yatırım tavsiyesi değildir; tüm işlemler sanaldır.');
  SES_METIN = ses.join(' '); $('#r-dinle').hidden = !window.speechSynthesis;
}

// Sesli okuma (cihazın Türkçe sesiyle; internet gerekmez).
// iPhone uyumu: parçalar sırayla (biri bitince öbürü) okunur, ilk parça doğrudan dokunuşta başlatılır,
// konuşma nesneleri bellekte tutulur (Safari aksi hâlde yarıda bırakabiliyor).
let sesKuyruk = [], sesSira = 0, sesCalisiyor = false, sesTut = [], sesSes = null;
// iPhone sessiz modda sayfa seslendirmesini susturur; arkada sessiz bir ses dosyası çalmak ses oturumunu
// "medya" moduna alır ve okuma sessiz modda da duyulur (müzik çalar gibi).
let sesKalkan = null;
function kalkanBaslat() { try { if (!sesKalkan) { sesKalkan = new Audio('data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA'); sesKalkan.loop = true; sesKalkan.setAttribute('playsinline', ''); } sesKalkan.currentTime = 0; const p = sesKalkan.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* yok */ } }
function kalkanDurdur() { try { sesKalkan && sesKalkan.pause(); } catch (e) { /* yok */ } }
function sesSecVoice() {
  const v = window.speechSynthesis.getVoices();
  return v.find((x) => /^tr/i.test(x.lang) && /(Yelda|Cem|Enhanced|Premium|Google|Siri)/i.test(x.name)) || v.find((x) => /^tr/i.test(x.lang)) || null;
}
function sesParca(i) {
  const sy = window.speechSynthesis; if (!sesCalisiyor || i >= sesKuyruk.length) { sesDurdur(); return; }
  sesSira = i;
  const u = new SpeechSynthesisUtterance(sesKuyruk[i]); u.lang = 'tr-TR'; if (sesSes) u.voice = sesSes; u.rate = parseFloat($('#r-hiz').value) || 1; u.volume = 1;
  u.onend = () => { if (sesCalisiyor) sesParca(i + 1); };
  u.onerror = (e) => { if (e.error === 'interrupted' || e.error === 'canceled') return; $('#r-ses-durum').textContent = 'Seslendirme hatası: ' + (e.error || 'bilinmiyor'); sesDurdur(true); };
  sesTut.push(u); if (sesTut.length > 4) sesTut.shift();
  sy.speak(u);
  $('#r-ses-durum').textContent = `Okunuyor… (${i + 1}/${sesKuyruk.length})`;
}
function sesKur() {
  if (!window.speechSynthesis || sesKur.tamam) return; sesKur.tamam = true;
  const sy = window.speechSynthesis; sy.getVoices(); sy.onvoiceschanged = () => { sesSes = sesSecVoice(); };
  $('#r-oynat').onclick = () => {
    if (sesCalisiyor && !sy.paused) { sy.pause(); $('#r-oynat').textContent = '▶ Devam'; $('#r-ses-durum').textContent = 'Duraklatıldı'; return; }
    if (sesCalisiyor && sy.paused) { sy.resume(); $('#r-oynat').textContent = '❚❚ Duraklat'; $('#r-ses-durum').textContent = 'Okunuyor…'; return; }
    if (!SES_METIN) return;
    if (sy.speaking || sy.pending) sy.cancel();
    const cumle = SES_METIN.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]*/g) || [SES_METIN]; sesKuyruk = []; let p = '';
    for (const c of cumle) { if ((p + c).length > 180 && p) { sesKuyruk.push(p.trim()); p = ''; } p += c; } if (p.trim()) sesKuyruk.push(p.trim());
    kalkanBaslat(); sesSes = sesSecVoice(); sesCalisiyor = true;
    $('#r-oynat').textContent = '❚❚ Duraklat'; $('#r-durdur').hidden = false;
    sesParca(0); // dokunuşun içinde, gecikmesiz başlat
    sy.resume();
    setTimeout(() => { if (sesCalisiyor && !sy.speaking && !sy.paused) $('#r-ses-durum').textContent = 'Ses gelmiyorsa: sesi aç; olmazsa yan tuştaki sessiz modu kapatıp tekrar bas.'; }, 2500);
  };
  $('#r-durdur').onclick = () => sesDurdur();
}
function sesDurdur(hataKalsin) {
  sesCalisiyor = false; kalkanDurdur(); if (window.speechSynthesis) window.speechSynthesis.cancel();
  const b = $('#r-oynat'); if (b) b.textContent = '▶ Dinle'; const d = $('#r-durdur'); if (d) d.hidden = true; const s = $('#r-ses-durum'); if (s && !hataKalsin) s.textContent = '';
}
// Haftalık/aylık raporun sesli metni: rapor "sesli" alanı varsa o, yoksa özet + ana mesajlar + bölüm metinleri.
function raporSesMetni(R) {
  if (R.sesli) return R.sesli;
  const p = [R.baslik + '.', R.ozet || '', ...(R.ana_mesajlar || []).map((m) => m.replace(/[.]?$/, '.'))];
  for (const b of R.bolumler || []) p.push(b.baslik + '.', String(b.metin).replace(/\n+/g, ' '));
  p.push('Yatırım tavsiyesi değildir; tüm işlemler sanaldır.');
  return p.join(' ');
}
// Rapor görselleri: yatay çubuklar (HTML/CSS), göz yormayan sade tablolar
function cubuk(etiket, deger, olcek, alt, isaretli) {
  const r = el('div', 'cb-satir'); r.append(el('span', 'cb-et', etiket));
  const iz = el('div', 'cb-iz' + (isaretli ? ' cift' : '')); const c = el('i', 'cb'); 
  const w = Math.min(100, Math.abs(deger) / olcek * 100);
  if (isaretli) { c.style.width = (w / 2) + '%'; c.style[deger >= 0 ? 'left' : 'right'] = '50%'; c.classList.add(deger >= 0 ? 'pos' : 'neg'); }
  else c.style.width = w + '%';
  iz.append(c); if (alt !== undefined && !isaretli) { const h = el('b', 'cb-hedef'); h.style.left = Math.min(100, alt / olcek * 100) + '%'; iz.append(h); }
  r.append(iz, el('span', 'cb-deg', isaretli ? fmt.pct(Math.round(deger * 10) / 10) : '%' + fmt.num(deger, 0)));
  if (isaretli) tone(r.lastChild, deger);
  return r;
}
function tablo(basliklar, satirlar) {
  const w = el('div', 'tablewrap'); const t = el('table'); const th = el('thead'); const tr = el('tr');
  basliklar.forEach((h, i) => tr.append(el('th', i ? 'num' : '', h))); th.append(tr); const tb = el('tbody');
  for (const s of satirlar) { const r = el('tr'); s.forEach((h, i) => { const c = el('td', i ? 'num' : ''); if (h instanceof Node) c.append(h); else c.textContent = h ?? '—'; r.append(c); }); tb.append(r); }
  t.append(th, tb); w.append(t); return w;
}
async function raporCiz(tarih) {
  const sb = await window.SBhazir; const { data: satir, error } = await sb.from('raporlar').select('veri').eq('tur', RAPOR_TUR).eq('tarih', tarih).single(); if (error) return; const R = satir.veri;
  const aylik = RAPOR_TUR === 'aylik', DON = aylik ? 'Bu ay' : 'Bu hafta';
  ['#r-sayi', '#r-mesaj', '#r-govde'].forEach((q) => $(q).replaceChildren());
  SES_METIN = raporSesMetni(R); $('#r-dinle').hidden = !window.speechSynthesis;
  const Z = R.rakamlar || {}, p = Z.portfoy, k = Z.kiyas_baslangictan;
  $('#r-baslik').textContent = R.baslik || (aylik ? 'Aylık rapor' : 'Haftalık rapor');
  $('#r-hafta').textContent = `${R.hafta} · ${fmt.tarih(R.tarih)} raporu`;
  $('#r-ozet').textContent = R.ozet || '';
  // KPI kutucukları
  const S = $('#r-sayi'); S.replaceChildren();
  const kutu = (a, v, ton, alt) => { const d = el('div', 'kpi'); const b = el('b', '', v); if (ton !== undefined) tone(b, ton); d.append(el('span', 'lbl', a), b); if (alt) d.append(el('span', 'sub muted', alt)); S.append(d); };
  if (p) { kutu('Portföy', fmt.tl(p.deger) + ' TL'); kutu(DON, fmt.tlS(p.haftalik_tl), p.haftalik_tl, fmt.pct(p.haftalik_pct)); kutu('Başlangıçtan', fmt.pct(p.baslangic_pct), p.baslangic_pct, fmt.tlS(p.baslangic_tl)); }
  if (k) kutu('Mevduatta olsaydı', fmt.pct(k.mevduat_pct), undefined, 'TÜFE ' + fmt.pct(k.tufe_tahmini_pct));
  // Ana mesajlar
  const M = $('#r-mesaj'); M.replaceChildren(); M.hidden = !(R.ana_mesajlar || []).length;
  for (const m of R.ana_mesajlar || []) M.append(el('li', '', m));
  // Defter (bu cihaz) özeti
  try {
    const D = JSON.parse(localStorage.getItem('kaldirac_defter_v1') || '[]');
    const bit = R.tarih, bas = new Date(Date.parse(bit) - ((Z.donem_gun || 7) - 1) * 864e5).toISOString().slice(0, 10);
    const kap = D.filter((t) => t.kapanis && t.kapanis.tarih >= bas && t.kapanis.tarih <= bit);
    const n = $('#r-defter'); n.hidden = !kap.length || !!Z.kaldirac;
    const net = kap.reduce((s2, t) => s2 + t.net, 0); n.textContent = `Defterinde ${DON.toLowerCase()} ${kap.length} kaldıraçlı işlem kapandı (net ${fmt.tlS(net)}).`;
  } catch (e) { /* yok */ }
  const G = $('#r-govde'); G.replaceChildren();
  const bolum = (baslik, ...ic) => { const d = el('section', 'r-bolum'); d.append(el('h4', '', baslik), ...ic); G.append(d); };
  const kullanilan = new Set();
  const metinAl = (on) => { const b = (R.bolumler || []).find((x) => x.baslik.toLowerCase().startsWith(on)); if (b) kullanilan.add(b.baslik); return b ? String(b.metin).split(/\n\n+/).map((t) => el('p', '', t)) : []; };
  // 1) Kovalar: güncel pay ve hedef çizgisi
  if (Z.kovalar?.length && Z.kovalar[0].pay_pct !== undefined) {
    const kap = el('div', 'cb-grup'); Z.kovalar.forEach((x) => kap.append(cubuk(x.kova, x.pay_pct, 60, x.hedef_pct)));
    bolum('Portföy ve kovalar', el('p', 'small muted', 'Çubuk güncel payı, ince çizgi hedefi gösterir.'), kap,
      tablo(['Kova', 'Değer', 'Hafta', 'Başlangıçtan'], Z.kovalar.map((x) => [x.kova, fmt.tl(x.deger), x.haftalik_pct == null ? '—' : fmt.pct(x.haftalik_pct), x.baslangic_pct == null ? '—' : fmt.pct(x.baslangic_pct)])), ...metinAl('portföy ve'));
  } else bolum('Portföy ve kovalar', ...metinAl('portföy ve'));
  // 2) Piyasa haftalık
  if (Z.piyasa_haftalik?.length) {
    const L = [...Z.piyasa_haftalik].sort((a, b) => b.haftalik_pct - a.haftalik_pct); const m = Math.max(2, ...L.map((x) => Math.abs(x.haftalik_pct)));
    const kap = el('div', 'cb-grup'); L.forEach((x) => kap.append(cubuk(x.ad, x.haftalik_pct, m, undefined, true)));
    bolum(aylik ? 'Piyasalar bu ay' : 'Piyasalar bu hafta', kap, ...metinAl('haftada'), ...metinAl('ayda'));
  } else bolum('Haftada ne oldu', ...metinAl('haftada'));
  // 3) Portföy işlemleri
  if (Z.dokunulmasaydi || Z.portfoy_islemleri) {
    const ic = [];
    if (Z.dokunulmasaydi) ic.push(el('p', 'small', `Hiç dokunulmasaydı: ${fmt.tl(Z.dokunulmasaydi.deger)} TL · işlemlerin katkısı ${fmt.tlS(Z.dokunulmasaydi.islem_katkisi_tl)}`));
    if (Z.portfoy_islemleri?.length) ic.push(tablo(['İşlem', 'Tutar', 'Vade'], Z.portfoy_islemleri.map((e) => [`${fmt.tarih(e.tarih)} · ${e.tur === 'al' ? 'Alış' : 'Satış'} ${e.ad}`, fmt.tl(e.tutar_tl), { kisa: 'Kısa', orta: 'Orta', uzun: 'Uzun' }[e.vade] || '—'])));
    bolum('Portföy işlemleri', ...ic, ...metinAl('portföy işlem'));
  }
  // 4) Kaldıraçlı işlemler
  if (Z.kaldirac) {
    const q = Z.kaldirac, ic = [];
    const kk = el('div', 'kpi-sira'); const mk = (a, v, ton) => { const d = el('div', 'kpi'); const b = el('b', '', v); if (ton !== undefined) tone(b, ton); d.append(el('span', 'lbl', a), b); kk.append(d); };
    mk('Kasa', fmt.tl(q.kasa_tl) + ' TL', q.kasa_tl - 5000); mk('Açık / emir', `${q.acik.length} / ${q.bekleyen_emir.length}`); mk(q.toplam.islem ? `Toplam (${q.toplam.islem} işlem)` : 'Toplam', q.toplam.islem ? fmt.tlS(q.toplam.net_tl) : '—', q.toplam.net_tl);
    ic.push(kk);
    if (q.bu_hafta_kapanan.length) ic.push(tablo(['Kapanan', 'R', 'Net'], q.bu_hafta_kapanan.map((t) => { const r = el('span', '', (t.R >= 0 ? '+' : '−') + fmt.num(Math.abs(t.R), 2)); tone(r, t.R); const n = el('span', '', fmt.tlS(t.net)); tone(n, t.net); return [`${t.ad} · ${t.strateji} · ${t.sebep}`, r, n]; })));
    bolum('Kaldıraçlı işlemler', ...ic, ...metinAl('kaldıraç'));
  } else bolum('Kaldıraçlı işlemler', ...metinAl('kaldıraç'));
  // 5) Açıklanan veriler (arşivden, raporun haftası)
  try {
    const A = await fetch('data/notlar.json', { cache: 'no-cache' }).then((r) => r.json());
    const bas = new Date(Date.parse(R.tarih) - 7 * 864e5).toISOString().slice(0, 10), H = A.filter((n) => n.tarih > bas && n.tarih <= R.tarih);
    if (H.length) bolum('Açıklanan veriler', tablo(['Olay', 'Sonuç'], H.map((n) => { const c = el('span', 'chip sp-' + (n.surpriz || 'yok'), { sahin: 'sıkı', guvercin: 'gevşek', beklentide: 'beklentide' }[n.surpriz] || '—'); const d = el('div'); d.append(el('span', '', n.olay), el('span', 'k', `Beklenti: ${n.beklenti} · Gerçekleşen: ${n.gerceklesen}`)); return [d, c]; })));
  } catch (e) { /* yok */ }
  // 6) Önümüzdeki hafta
  const tk = [];
  if (R.gelecek_hafta?.length) { const ul = el('ul', 'r-takvim'); for (const e of R.gelecek_hafta) { const li = el('li'); li.append(el('b', '', fmt.gunAy(e.tarih).gun + ' ' + fmt.gunAy(e.tarih).ay), el('span', '', e.baslik), el('span', 'dots', '●'.repeat(e.onem || 1) + '○'.repeat(3 - (e.onem || 1)))); ul.append(li); } tk.push(ul); }
  bolum('Önümüzdeki hafta', ...tk, ...metinAl('önümüzdeki'));
  // Kalan bölümler (Dikkat edilecekler vb.)
  for (const b of R.bolumler || []) if (!kullanilan.has(b.baslik) && !/^haftada|^portföy ve|^portföy işlem|^kaldıraç|^önümüzdeki/i.test(b.baslik)) bolum(b.baslik, ...String(b.metin).split(/\n\n+/).map((t) => el('p', '', t)));
  if (R.kaynaklar?.length) {
    const d = el('details', 'r-kaynak'); d.append(el('summary', '', `Kaynaklar (${R.kaynaklar.length})`)); const ul = el('ul', 'small');
    for (const s2 of R.kaynaklar) { const li = el('li'); const a = el('a', '', s2.ad); if (/^https?:\/\//.test(s2.url)) { a.href = s2.url; a.target = '_blank'; a.rel = 'noopener'; } li.append(a); ul.append(li); }
    d.append(ul); G.append(d);
  }
}

// ---------- Sekmeler ----------
function git(ad) {
  document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.dataset.tab !== ad; });
  document.querySelectorAll('.tabbar button').forEach((b) => { if (b.dataset.go === ad) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (location.hash.slice(1) !== ad) history.replaceState(null, '', '#' + ad);
  window.scrollTo(0, 0);
  if (ad === 'portfoy' && window._D) { cizGrafik(backtest(window._D, pencere).seri); if (simW) simCiz(window._D); }
  if (ad === 'piyasa') piyasaBaslat().catch(() => {});
  if (ad === 'islem' && window.islemBaslat) islemBaslat().catch((e) => { $('#i-veri').textContent = 'Yüklenemedi: ' + e.message; });
}

async function yukle() {
  const get = (f) => fetch('data/' + f, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  const [fiyat, tufe, poz, par, analiz, sohbet, mevf] = await Promise.all(['fiyatlar.json', 'tufe.json', 'pozisyonlar.json', 'parametreler.json', 'analiz.json', 'sohbet.json', 'mevduat_faiz.json'].map((f) => (f === 'mevduat_faiz.json' ? get(f).catch(() => null) : get(f))));
  const param = Object.fromEntries(par.map((r) => [r.ad, r.deger])); if (param.nakit_getiri_carpani) NAKIT_CARPAN = +param.nakit_getiri_carpani;
  mevKur(mevf, param.mevduat_net_yillik);
  const base = fiyat.sort((a, b) => (a.tarih < b.tarih ? -1 : 1));
  // BIST 100 sonradan eklendi: eksik günleri bir önceki (yoksa ilk bilinen) değerle doldur
  { const ilk = base.find((r) => r.bist)?.bist; let onc = ilk; for (const r of base) { if (r.bist) onc = r.bist; else r.bist = onc ?? null; } }
  const D = { base, fiyat: base, tufe, poz, param };
  window._D = D;
  const G = cizPortfoy(D); cizTest(D, G); cizAnaliz(analiz, D); cizSohbet(sohbet); raporBaslat(); simBaslat(D); arsivBaslat();
  document.querySelectorAll('.seg [data-p]').forEach((b) => b.addEventListener('click', () => {
    pencere = +b.dataset.p; document.querySelectorAll('.seg [data-p]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); cizTest(D, guncel(D));
  }));
  canliBaslat(D);
  document.querySelectorAll('#ulke-filtre button').forEach((b) => b.addEventListener('click', () => {
    ulke = b.dataset.u; document.querySelectorAll('#ulke-filtre button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); cizTakvim(analiz);
  }));
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { cizGrafik(backtest(D, pencere).seri); simCiz(D); }, 150); });
}

document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => git(b.dataset.go)));

// ---------- Başlık: ayarlar, yenile, ana ekran ipucu ----------
const SURUM = 'v39';
window.ayarAc = ayarAc;
function ayarAc(ac) { $('#ayarlar').hidden = !ac; document.body.style.overflow = ac ? 'hidden' : ''; if (ac && window.cihazlariCiz) window.cihazlariCiz(); if (ac && window.faceAyar) window.faceAyar(); }
$('#ayar-btn').onclick = () => ayarAc(true);
$('#durum-pil').onclick = () => ayarAc(true);
$('#ayar-kapat').onclick = () => ayarAc(false);
$('#ayarlar').addEventListener('click', (e) => { if (e.target.id === 'ayarlar') ayarAc(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ayarAc(false); });
$('#yenile-btn').onclick = async () => {
  $('#yenile-btn').classList.add('donuyor');
  try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch (e) { /* yok */ }
  location.reload();
};
$('#surum').textContent = `Sürüm ${SURUM} · Yatırım tavsiyesi değildir; tüm işlemler sanaldır.`;
(() => {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const kurulu = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !kurulu && !depo.get('ipucu_kapali')) $('#kur-ipucu').hidden = false;
  $('#ipucu-kapat').onclick = () => { $('#kur-ipucu').hidden = true; depo.set('ipucu_kapali', '1'); };
})();
const tvSembol = new URLSearchParams(location.search).get('tvwidgetsymbol');
if (tvSembol) { history.replaceState(null, '', location.pathname + '#piyasa'); setTimeout(() => piyasaBaslat(tvSembol).catch(() => {}), 0); }
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['portfoy', 'analiz', 'piyasa', 'islem', 'sohbet'].includes(h)) git(h); });
git(['portfoy', 'analiz', 'piyasa', 'islem', 'sohbet'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'portfoy');
yukle().catch((e) => { $('#top-sub').textContent = 'Veri yüklenemedi: ' + e.message; });
if ('serviceWorker' in navigator) {
  // Yeni sürüm devreye girince sayfayı bir kez yenile, böylece güncelleme hemen görünür.
  let yenilendi = false;
  const ilkKontrol = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (ilkKontrol && !yenilendi) { yenilendi = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {}));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r && r.update()); });
}
