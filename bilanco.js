'use strict';
// Bilanço: gerçek varlıklar (ev, araç) ve borçlar. Demo portföyden ayrıdır; veriler yalnızca Supabase'de (RLS, iki adımlı oturum).
(() => {
  if (typeof document === 'undefined') return;
  const tab = document.querySelector('#tab-portfoy'); if (!tab) return;
  const E = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const tl = (v) => Math.round(v).toLocaleString('tr-TR') + ' TL';
  const tlK = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' milyon TL' : tl(v));
  const pct = (v, d = 1) => '%' + (v * 100).toLocaleString('tr-TR', { maximumFractionDigits: d });
  const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const tarihK = (s) => new Date(s + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });

  // ---------- Görünüm anahtarı: Demo portföy | Bilanço ----------
  const seg = E('div', 'seg pf-gorunum'); seg.setAttribute('role', 'group');
  const bDemo = E('button', '', 'Demo portföy'), bBil = E('button', '', 'Bilanço'); bDemo.type = bBil.type = 'button';
  seg.append(bDemo, bBil);
  const kutu = E('div', 'bilanco'); kutu.id = 'bilanco'; kutu.hidden = true;
  tab.prepend(seg); seg.after(kutu);
  let gorunum = 'demo';
  function gec(g) {
    gorunum = g; try { localStorage.setItem('pf_gorunum', g); } catch (e) { /* yok */ }
    bDemo.setAttribute('aria-pressed', String(g === 'demo')); bBil.setAttribute('aria-pressed', String(g === 'bilanco'));
    for (const c of tab.children) if (c !== seg && c !== kutu) c.classList.toggle('bil-gizli', g === 'bilanco');
    kutu.hidden = g !== 'bilanco'; if (g === 'bilanco') yukle();
  }
  bDemo.onclick = () => gec('demo'); bBil.onclick = () => gec('bilanco');

  // ---------- Veri ----------
  let L = [], hata = '';
  async function sb() { if (!window.OTURUM) await new Promise((ok) => window.addEventListener('oturum-hazir', () => ok(), { once: true })); return window.SBhazir; }
  async function yukle() {
    kutu.replaceChildren(E('p', 'muted small', 'Yükleniyor…'));
    try { const c = await sb(); const { data, error } = await c.from('bilanco').select('id, tur, veri, degisti').eq('silindi', false); if (error) throw error; L = data || []; hata = ''; }
    catch (e) { hata = e.message || String(e); }
    ciz();
  }
  async function kaydet(kayit) {
    const c = await sb(); const { error } = await c.from('bilanco').upsert({ id: kayit.id, tur: kayit.tur, veri: kayit.veri, degisti: new Date().toISOString(), silindi: false }, { onConflict: 'user_id,id' });
    if (error) throw error; const i = L.findIndex((x) => x.id === kayit.id); if (i >= 0) L[i] = kayit; else L.push(kayit);
  }
  async function sil(id) { const c = await sb(); const { error } = await c.from('bilanco').update({ silindi: true, degisti: new Date().toISOString() }).eq('id', id); if (error) throw error; L = L.filter((x) => x.id !== id); }

  // ---------- Hesaplar ----------
  const sonDeger = (v) => (v.degerler && v.degerler.length ? v.degerler[v.degerler.length - 1] : null);
  const varlikDeger = (v) => { const d = sonDeger(v); return d ? d.orta * (v.pay_pct ?? 100) / 100 : 0; };
  const VERGI = { 'ihtiyaç': 1.3, 'taşıt': 1.3, 'konut': 1, kart: 1.3, kmh: 1.3, diger: 1 }; // KKDF %15 + BSMV %15 faize eklenir (konut kredisi muaf)
  function borcHesap(b) {
    const r = (b.aylik_faiz || 0) / 100 * (b.tur_alt === 'kredi' ? VERGI[b.kredi_turu] ?? 1.3 : VERGI[b.tur_alt] ?? 1);
    let kalan = 0, aylik = 0;
    if (b.tur_alt === 'kredi') { const n = +b.kalan_taksit || 0, t = +b.taksit || 0; kalan = r > 0 ? t * (1 - Math.pow(1 + r, -n)) / r : t * n; aylik = n > 0 ? t : 0; }
    else if (b.tur_alt === 'kart') { kalan = (+b.donem_borcu || 0) + (+b.guncel_harcama || 0); aylik = +b.donem_borcu || 0; }
    else if (b.tur_alt === 'kmh') { kalan = +b.kullanilan || 0; aylik = kalan * r; }
    else { kalan = +b.tutar || 0; aylik = +b.aylik_odeme || 0; }
    return { kalan, aylik, rAylik: r, yillik: Math.pow(1 + r, 12) - 1 };
  }
  const mevduatYillik = () => { const p = window._D?.param?.mevduat_net_yillik ?? 0.29; return Math.pow(1 + p * 32 / 365, 365 / 32) - 1; };
  function sonrakiGun(gun) { // ayın 'gun'ünden sonraki ilk tarih (bugün dahil)
    const b = new Date(bugun() + 'T12:00:00Z'); const g = Math.min(+gun || 1, 28);
    const d = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), g, 12)); if (d < b) d.setUTCMonth(d.getUTCMonth() + 1);
    return d.toISOString().slice(0, 10);
  }

  // ---------- Çizim ----------
  function ciz() {
    kutu.replaceChildren();
    if (hata) { kutu.append(E('p', 'bad small', 'Bilanço yüklenemedi: ' + hata)); return; }
    const V = L.filter((x) => x.tur === 'varlik'), B = L.filter((x) => x.tur === 'borc');
    const topV = V.reduce((s, x) => s + varlikDeger(x.veri), 0), hs = B.map((x) => ({ x, h: borcHesap(x.veri) }));
    const topB = hs.reduce((s, y) => s + y.h.kalan, 0), aylik = hs.reduce((s, y) => s + y.h.aylik, 0);
    // özet
    const hero = E('div', 'box hero'); hero.append(E('span', 'lbl', 'Net değer'), E('div', 'buyuk', tlK(topV - topB)));
    const alt = E('p', 'small muted', `Varlıklar ${tlK(topV)} · Borçlar ${tlK(topB)}${aylik ? ` · aylık ödeme ${tl(aylik)}` : ''}`); hero.append(alt);
    const onceki = V.reduce((s, x) => { const d = x.veri.degerler || []; return s + (d.length > 1 ? d[d.length - 2].orta * (x.veri.pay_pct ?? 100) / 100 : varlikDeger(x.veri)); }, 0);
    if (onceki !== topV) { const f = topV - onceki, p = E('p', 'small ' + (f >= 0 ? 'good' : 'bad'), `Varlıklar önceki değerlemeye göre ${f >= 0 ? '+' : '−'}${tlK(Math.abs(f))}`); hero.append(p); }
    hero.append(E('p', 'small muted', 'Gerçek varlık ve borçlar. Demo portföyden ayrıdır; toplama girmez.'));
    kutu.append(hero);
    // ay sonu güncelleme hatırlatması
    const g = +bugun().slice(8, 10), eski = V.filter((x) => ['otomobil', 'motosiklet'].includes(x.veri.tur_alt) && (!x.veri.km_tarih || (Date.now() - Date.parse(x.veri.km_tarih)) / 864e5 > 20));
    if (g >= 25 && eski.length) { const k = E('div', 'box uyari'); k.append(E('b', '', 'Ay sonu güncellemesi'), E('p', 'small', `Ayın 1'indeki değerlemeden önce ${eski.map((x) => x.veri.ad).join(' ve ')} için güncel km ve durumu gir.`)); kutu.append(k); }

    // varlıklar
    kutu.append(E('h2', '', 'Varlıklar'));
    for (const x of V) kutu.append(varlikKart(x));
    const ekleV = E('button', 'btn', '+ Varlık ekle'); ekleV.type = 'button'; ekleV.onclick = () => varlikForm(null); kutu.append(ekleV);

    // borçlar
    kutu.append(E('h2', '', 'Borçlar'));
    if (!B.length) kutu.append(E('p', 'muted small', 'Henüz borç girilmedi. Kredi, kredi kartı, ek hesap ve diğer borçları ekleyebilirsin.'));
    for (const { x, h } of hs) kutu.append(borcKart(x, h));
    const ekleB = E('button', 'btn', '+ Borç ekle'); ekleB.type = 'button'; ekleB.onclick = () => borcForm(null); kutu.append(ekleB);

    if (hs.length) {
      // ödeme takvimi
      const od = [];
      for (const { x, h } of hs) {
        const b = x.veri;
        if (b.tur_alt === 'kredi' && b.odeme_gunu && h.aylik) od.push({ t: sonrakiGun(b.odeme_gunu), ad: b.ad, tutar: h.aylik, not: `taksit · ${b.kalan_taksit} kaldı` });
        if (b.tur_alt === 'kart' && b.son_odeme_gunu && b.donem_borcu) od.push({ t: sonrakiGun(b.son_odeme_gunu), ad: b.ad, tutar: +b.donem_borcu, not: b.asgari ? `asgari ${tl(+b.asgari)}` : 'dönem borcu' });
        if (b.tur_alt === 'diger' && b.odeme_gunu && b.aylik_odeme) od.push({ t: sonrakiGun(b.odeme_gunu), ad: b.ad, tutar: +b.aylik_odeme, not: '' });
      }
      od.sort((a, b) => a.t.localeCompare(b.t));
      if (od.length) {
        kutu.append(E('h2', '', 'Yaklaşan ödemeler'));
        const ul = E('ul', 'r-takvim');
        for (const o of od) { const li = E('li'); li.append(E('b', '', tarihK(o.t)), E('span', '', `${o.ad} · ${tl(o.tutar)}${o.not ? ' · ' + o.not : ''}`)); ul.append(li); }
        kutu.append(ul);
      }
      // maliyet sıralaması
      const mev = mevduatYillik(), sir = hs.filter((y) => y.h.kalan > 0).sort((a, b) => b.h.yillik - a.h.yillik);
      kutu.append(E('h2', '', 'Hangi borç önce kapanmalı?'));
      const tw = E('div', 'tablewrap'), tb = E('table'), th = E('tr'); ['Borç', 'Kalan', 'Yıllık maliyet', ''].forEach((t, i) => th.append(E('th', i ? 'num' : '', t)));
      const thead = E('thead'); thead.append(th); tb.append(thead); const body = E('tbody');
      for (const { x, h } of sir) {
        const tr = E('tr'), pahali = h.yillik > mev;
        const n = E('td', 'num', pahali ? 'mevduattan pahalı' : 'ucuz'); n.classList.add(pahali ? 'bad' : 'good');
        tr.append(E('td', '', x.veri.ad), E('td', 'num', tl(h.kalan)), E('td', 'num', h.rAylik ? pct(h.yillik, 0) : '—'), n); body.append(tr);
      }
      tb.append(body); tw.append(tb); kutu.append(tw);
      const pahalilar = sir.filter((y) => y.h.yillik > mev);
      kutu.append(E('p', 'small', pahalilar.length
        ? `Net mevduat yıllık ~${pct(mev, 0)} getiriyor. ${pahalilar.map((y) => y.x.veri.ad).join(', ')} bundan pahalı: bu borca yapılan her ek ödeme, aynı parayı mevduatta tutmaktan daha kârlı. Önce en üsttekini kapat (çığ yöntemi).`
        : `Borçların yıllık maliyeti net mevduat getirisinin (~${pct(mev, 0)}) altında; erken kapatmak yerine taksitle devam etmek daha avantajlı olabilir.`));
      kutu.append(E('p', 'small muted', 'Yıllık maliyet, aylık faize KKDF ve BSMV (%15 + %15) eklenerek bileşik hesaplanır; konut kredisi bu vergilerden muaftır. Kalan kredi borcu, kalan taksitlerin bugünkü değeridir (yaklaşık erken kapama tutarı).'));
    }
  }

  function varlikKart(x) {
    const v = x.veri, d = sonDeger(v), k = E('div', 'box islem');
    const b = E('div', 'sinyal-bas'); b.append(E('b', '', v.ad), E('span', 'chip', { otomobil: 'Otomobil', motosiklet: 'Motosiklet', konut: 'Konut', diger: 'Diğer' }[v.tur_alt] || v.tur_alt)); k.append(b);
    if (d) {
      k.append(E('p', 'seviye', `${tlK(d.orta)}${(v.pay_pct ?? 100) !== 100 ? ` · payın %${v.pay_pct}: ${tlK(varlikDeger(v))}` : ''}`));
      k.append(E('p', 'small muted', `Aralık ${tlK(d.dusuk)} – ${tlK(d.yuksek)} · ${tarihK(d.tarih)} değerlemesi`));
      if (d.yontem) k.append(E('p', 'small', d.yontem));
      const ds = v.degerler || []; if (ds.length > 1) { const o = ds[ds.length - 2], f = d.orta - o.orta; k.append(E('p', 'small ' + (f >= 0 ? 'good' : 'bad'), `Önceki değerlemeye göre ${f >= 0 ? '+' : '−'}${tlK(Math.abs(f))} (%${((d.orta / o.orta - 1) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })})`)); }
      if (d.kaynaklar?.length) { const det = E('details'); det.append(E('summary', 'small', `Karşılaştırılan ilanlar (${d.kaynaklar.length})`)); const ul = E('ul', 'small'); for (const s of d.kaynaklar) { const li = E('li'); const a = E('a', '', s.ad); if (/^https?:/.test(s.url)) { a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; } li.append(a); ul.append(li); } det.append(ul); k.append(det); }
    } else k.append(E('p', 'small muted', 'Henüz değerleme yok; ayın 1\'indeki güncellemede değerlenir.'));
    const oz = v.ozellik || {}, bilgi = [];
    if (v.km != null) bilgi.push(`${(+v.km).toLocaleString('tr-TR')} km (${v.km_tarih ? tarihK(v.km_tarih) : '—'})`);
    if (oz.m2) bilgi.push(`${oz.m2} m²${oz.m2_not ? ' (' + oz.m2_not + ')' : ''}`);
    if (v.kira_aylik) bilgi.push(`kira ${tl(v.kira_aylik)}/ay · brüt kira getirisi ${pct(v.kira_aylik * 12 / (d?.orta || 1))}`);
    if (v.durum) bilgi.push(v.durum);
    if (bilgi.length) k.append(E('p', 'small muted', bilgi.join(' · ')));
    const row = E('div', 'row'); const duz = E('button', 'btn', ['otomobil', 'motosiklet'].includes(v.tur_alt) ? 'Km / durum güncelle' : 'Bilgileri düzenle'); duz.type = 'button'; duz.onclick = () => varlikForm(x, k); row.append(duz); k.append(row);
    return k;
  }

  function borcKart(x, h) {
    const b = x.veri, k = E('div', 'box islem');
    const bas = E('div', 'sinyal-bas'); bas.append(E('b', '', b.ad), E('span', 'chip', { kredi: `Kredi · ${b.kredi_turu || ''}`, kart: 'Kredi kartı', kmh: 'Ek hesap', diger: 'Diğer' }[b.tur_alt])); k.append(bas);
    k.append(E('p', 'seviye', `Kalan ${tl(h.kalan)}${h.aylik ? ` · aylık ${tl(h.aylik)}` : ''}`));
    const s = [];
    if (b.tur_alt === 'kredi') s.push(`${b.kalan_taksit} taksit kaldı`, `ayın ${b.odeme_gunu}'i`);
    if (b.tur_alt === 'kart') { if (b.limit) s.push(`limit ${tl(+b.limit)} · kullanım %${Math.round(h.kalan / b.limit * 100)}`); if (b.son_odeme_gunu) s.push(`son ödeme ayın ${b.son_odeme_gunu}'i`); if (b.asgari) s.push(`asgari ${tl(+b.asgari)}`); }
    if (b.tur_alt === 'kmh' && b.limit) s.push(`limit ${tl(+b.limit)}`, `aylık faiz maliyeti ~${tl(h.aylik)}`);
    if (h.rAylik) s.push(`aylık faiz %${(+b.aylik_faiz).toLocaleString('tr-TR')} (vergiyle %${(h.rAylik * 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })})`);
    if (b.not) s.push(b.not);
    if (s.length) k.append(E('p', 'small muted', s.join(' · ')));
    const row = E('div', 'row'); const duz = E('button', 'btn', 'Düzenle'); duz.type = 'button'; duz.onclick = () => borcForm(x, k); row.append(duz); k.append(row);
    return k;
  }

  // ---------- Formlar ----------
  function alan(f, ad, etiket, deger, tip = 'text', ops) {
    const l = E('label', 'alan'); l.append(E('span', 'lbl', etiket));
    let i;
    if (ops) { i = E('select'); for (const [v, t] of ops) { const o = E('option', '', t); o.value = v; i.append(o); } i.value = deger ?? ops[0][0]; }
    else { i = E('input'); i.type = tip; if (tip === 'number') { i.inputMode = 'decimal'; i.step = 'any'; } i.value = deger ?? ''; }
    i.name = ad; l.append(i); f.append(l); return i;
  }
  const deger = (f, ad) => { const i = f.querySelector(`[name="${ad}"]`); if (!i) return undefined; return i.type === 'number' ? (i.value === '' ? null : +i.value) : i.value.trim(); };
  function formKutu(yer, baslik) {
    const f = E('div', 'box is-form'); f.append(E('h3', '', baslik));
    if (yer) yer.after(f); else kutu.append(f); f.scrollIntoView({ behavior: 'smooth', block: 'center' }); return f;
  }
  function formSon(f, kaydetFn, silFn) {
    const msg = E('p', 'small'); const row = E('div', 'row');
    const k = E('button', 'primary', 'Kaydet'); k.type = 'button';
    k.onclick = async () => { k.disabled = true; try { await kaydetFn(); ciz(); } catch (e) { msg.className = 'small bad'; msg.textContent = 'Kaydedilemedi: ' + (e.message || e); k.disabled = false; } };
    const v = E('button', 'btn', 'Vazgeç'); v.type = 'button'; v.onclick = () => f.remove();
    row.append(k, v);
    if (silFn) { const s = E('button', 'btn', 'Sil'); s.type = 'button'; s.onclick = async () => { if (!s.dataset.emin) { s.dataset.emin = '1'; s.textContent = 'Silmek için tekrar bas'; return; } try { await silFn(); ciz(); } catch (e) { msg.className = 'small bad'; msg.textContent = 'Silinemedi: ' + (e.message || e); } }; row.append(s); }
    f.append(row, msg);
  }
  function varlikForm(x, yer) {
    const v = x ? structuredClone(x.veri) : { tur_alt: 'otomobil', pay_pct: 100, degerler: [], ozellik: {} };
    const f = formKutu(yer, x ? v.ad : 'Yeni varlık');
    if (!x) { alan(f, 'ad', 'Ad', ''); alan(f, 'tur_alt', 'Tür', 'otomobil', 'text', [['otomobil', 'Otomobil'], ['motosiklet', 'Motosiklet'], ['konut', 'Konut'], ['diger', 'Diğer']]); alan(f, 'ozellik', 'Özellikler (marka, model, yıl / il, ilçe, mahalle, m², oda…)', ''); alan(f, 'deger', 'Tahmini değer (TL, boş bırakılabilir)', '', 'number'); }
    if (['otomobil', 'motosiklet'].includes(v.tur_alt) || !x) alan(f, 'km', 'Güncel km', v.km, 'number');
    if (v.tur_alt === 'konut') { alan(f, 'm2', 'Brüt m²', v.ozellik?.m2, 'number'); alan(f, 'kira_aylik', 'Aylık kira geliri (varsa, TL)', v.kira_aylik, 'number'); }
    alan(f, 'durum', 'Durum / not (hasar, bakım, kiracı vb.)', v.durum);
    alan(f, 'pay_pct', 'Sahiplik payın (%)', v.pay_pct ?? 100, 'number');
    formSon(f, async () => {
      if (!x) { v.ad = deger(f, 'ad') || 'Varlık'; v.tur_alt = deger(f, 'tur_alt'); v.ozellik = { aciklama: deger(f, 'ozellik') }; const d = deger(f, 'deger'); if (d) v.degerler = [{ tarih: bugun(), dusuk: d * 0.95, orta: d, yuksek: d * 1.05, yontem: 'Elle girilen tahmini değer; ilk aylık güncellemede ilanlarla karşılaştırılacak.', kaynaklar: [] }]; }
      const km = deger(f, 'km'); if (km != null && km !== v.km) { v.km = km; v.km_tarih = bugun(); }
      if (v.tur_alt === 'konut') { const m = deger(f, 'm2'); if (m) { v.ozellik = { ...v.ozellik, m2: m }; delete v.ozellik.m2_not; } v.kira_aylik = deger(f, 'kira_aylik') || undefined; }
      v.durum = deger(f, 'durum'); v.pay_pct = deger(f, 'pay_pct') ?? 100;
      await kaydet({ id: x?.id || 'v' + Date.now().toString(36), tur: 'varlik', veri: v });
    }, x ? () => sil(x.id) : null);
  }
  function borcForm(x, yer) {
    const b = x ? structuredClone(x.veri) : { tur_alt: 'kredi', kredi_turu: 'ihtiyaç' };
    const f = formKutu(yer, x ? b.ad : 'Yeni borç');
    const tur = alan(f, 'tur_alt', 'Tür', b.tur_alt, 'text', [['kredi', 'Kredi'], ['kart', 'Kredi kartı'], ['kmh', 'Ek hesap (KMH)'], ['diger', 'Diğer']]);
    const ic = E('div'); f.append(ic);
    const kur = () => {
      ic.replaceChildren(); const t = tur.value;
      alan(ic, 'ad', 'Ad (örn. "Ziraat ihtiyaç kredisi", "World kart")', b.ad);
      if (t === 'kredi') { alan(ic, 'kredi_turu', 'Kredi türü', b.kredi_turu, 'text', [['ihtiyaç', 'İhtiyaç'], ['taşıt', 'Taşıt'], ['konut', 'Konut']]); alan(ic, 'taksit', 'Aylık taksit (TL)', b.taksit, 'number'); alan(ic, 'kalan_taksit', 'Kalan taksit sayısı', b.kalan_taksit, 'number'); alan(ic, 'aylik_faiz', 'Aylık faiz oranı (%, sözleşmedeki)', b.aylik_faiz, 'number'); alan(ic, 'odeme_gunu', 'Ödeme günü (ayın kaçı)', b.odeme_gunu, 'number'); }
      if (t === 'kart') { alan(ic, 'limit', 'Limit (TL)', b.limit, 'number'); alan(ic, 'donem_borcu', 'Dönem borcu (TL)', b.donem_borcu, 'number'); alan(ic, 'guncel_harcama', 'Dönem sonrası harcama (TL)', b.guncel_harcama, 'number'); alan(ic, 'asgari', 'Asgari ödeme (TL)', b.asgari, 'number'); alan(ic, 'kesim_gunu', 'Hesap kesim günü', b.kesim_gunu, 'number'); alan(ic, 'son_odeme_gunu', 'Son ödeme günü', b.son_odeme_gunu, 'number'); alan(ic, 'aylik_faiz', 'Aylık akdi faiz (%)', b.aylik_faiz, 'number'); }
      if (t === 'kmh') { alan(ic, 'limit', 'Limit (TL)', b.limit, 'number'); alan(ic, 'kullanilan', 'Kullanılan (TL)', b.kullanilan, 'number'); alan(ic, 'aylik_faiz', 'Aylık faiz (%)', b.aylik_faiz, 'number'); }
      if (t === 'diger') { alan(ic, 'tutar', 'Kalan borç (TL)', b.tutar, 'number'); alan(ic, 'aylik_odeme', 'Aylık ödeme (TL, varsa)', b.aylik_odeme, 'number'); alan(ic, 'odeme_gunu', 'Ödeme günü (varsa)', b.odeme_gunu, 'number'); alan(ic, 'aylik_faiz', 'Aylık faiz (%, yoksa boş)', b.aylik_faiz, 'number'); }
      alan(ic, 'not', 'Not', b.not);
    };
    tur.onchange = kur; kur();
    f.append(E('p', 'small muted', 'Kart numarası, IBAN veya hesap numarası girme; gerek yok.'));
    formSon(f, async () => {
      const yeni = { tur_alt: tur.value };
      for (const i of ic.querySelectorAll('[name]')) { const d = deger(ic, i.name); if (d !== null && d !== '' && d !== undefined) yeni[i.name] = d; }
      yeni.ad = yeni.ad || { kredi: 'Kredi', kart: 'Kredi kartı', kmh: 'Ek hesap', diger: 'Borç' }[yeni.tur_alt];
      yeni.guncelleme = bugun();
      await kaydet({ id: x?.id || 'b' + Date.now().toString(36), tur: 'borc', veri: yeni });
    }, x ? () => sil(x.id) : null);
  }

  // Açılışta son görünüm
  window.addEventListener('oturum-hazir', () => { let g = 'demo'; try { g = localStorage.getItem('pf_gorunum') || 'demo'; } catch (e) { /* yok */ } gec(g); }, { once: true });
  if (window.OTURUM) gec((() => { try { return localStorage.getItem('pf_gorunum') || 'demo'; } catch (e) { return 'demo'; } })()); else gec('demo');
})();
