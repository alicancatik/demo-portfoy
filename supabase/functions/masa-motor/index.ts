// Masa motoru (mikroyapı masası, kâğıt). pg_cron 5 dakikada bir çağırır; uygulama kapalı olsa da çalışır.
// Kurallar masa_cekirdek.js'tedir (uygulamayla aynı dosya). Veri: Kraken spot (mumlar, defter, işlemler) ve Kraken Futures (perp, fonlama), anahtarsız.
// Gerçek emir yoktur: her giriş, çıkış ve masraf kâğıt üzerinde modellenir.
import './masa_cekirdek.js';
// deno-lint-ignore no-explicit-any
const MS: any = (globalThis as any).MS;
const M = MS.MASA, K = MS.KOL;
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
async function rest(yol: string, ops: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${yol}`, { ...ops, headers: { ...H, ...(ops.headers || {}) } });
  if (!r.ok) throw new Error(`${yol.split('?')[0]}: ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const upsert = (tablo: string, satir: unknown, cakisma: string) => rest(`${tablo}?on_conflict=${cakisma}`, { method: 'POST', body: JSON.stringify(satir), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
const SPOT: Record<string, string> = { BTC: 'XBTUSD', ETH: 'ETHUSD' }, PERP: Record<string, string> = { BTC: 'PF_XBTUSD', ETH: 'PF_ETHUSD' };
async function kj(u: string) { const j = await (await fetch(u)).json(); if (j.error?.length || !j.result) throw new Error('Kraken: ' + (j.error?.join(', ') || 'veri gelmedi')); return j.result; }
// Kraken OHLC: [zaman_sn, açılış, yüksek, düşük, kapanış, vwap, hacim, adet] → [ms, o, h, l, c, vwap, hacim]; son (oluşan) mum atılır
async function mum(ens: string, dk: number) {
  const r = await kj(`https://api.kraken.com/0/public/OHLC?pair=${SPOT[ens]}&interval=${dk}`);
  const k = Object.entries(r).find(([a]) => a !== 'last')![1] as (string | number)[][];
  const B = k.map((b) => [+b[0] * 1000, +b[1], +b[2], +b[3], +b[4], +b[5], +b[6]]);
  return B.filter((b) => b[0] + dk * 60000 <= Date.now());
}
async function islemlerAl(ens: string, bas: number, bit: number) {
  let since = String(Math.floor(bas / 1000) * 1e9), T: unknown[][] = [];
  for (let s = 0; s < 4; s++) {
    const r = await kj(`https://api.kraken.com/0/public/Trades?pair=${SPOT[ens]}&since=${since}&count=1000`);
    const k = Object.entries(r).find(([a]) => a !== 'last')![1] as unknown[][]; T = T.concat(k);
    if (!k.length || +(k.at(-1)![2] as string) * 1000 >= bit) return T;
    since = r.last;
  }
  return null; // kapsama eksik
}

Deno.serve(async (req) => {
  const sir = req.headers.get('x-motor-sirri') || '';
  if (!sir || (await rest('rpc/motor_sirri_dogru', { method: 'POST', body: JSON.stringify({ s: sir }) }).catch(() => false)) !== true) return new Response('yetkisiz', { status: 401 });
  await new Promise((r) => setTimeout(r, 5000)); // kapanan mum veri sağlayıcıda kesinleşsin
  const simdi = Date.now();
  // deno-lint-ignore no-explicit-any
  let D: any = {}, uid = '';
  const hatalar: string[] = [];
  try {
    const ay = await rest('ayarlar?select=user_id,anahtar,deger');
    if (!ay?.length) throw new Error('kullanıcı ayarı yok'); uid = ay[0].user_id;
    // deno-lint-ignore no-explicit-any
    const ayar = (a: string) => ay.find((x: any) => x.anahtar === a)?.deger;
    const oto = (ayar('masa_otomatik') ?? '1') !== '0';
    D = (await rest(`masa_durum?select=veri&user_id=eq.${uid}`))?.[0]?.veri || {};
    D.kollar = D.kollar || {}; D.son = D.son || {}; D.rejim = D.rejim || {}; D.ens = D.ens || {};
    // deno-lint-ignore no-explicit-any
    const L: any[] = (await rest(`masa_islemler?select=veri&user_id=eq.${uid}&silindi=eq.false`)).map((x: { veri: unknown }) => x.veri);
    // deno-lint-ignore no-explicit-any
    const yaz: any[] = [];
    // deno-lint-ignore no-explicit-any
    const kaydet = (k: any) => { k.degisti = new Date().toISOString(); yaz.push(k); const j = L.findIndex((x) => x.id === k.id); if (j >= 0) L[j] = k; else L.push(k); };
    const var_ = (id: string) => L.some((x) => x.id === id);

    // Sahip onayları: durmuş kolu/masayı yeniden aç
    try { const o = JSON.parse(ayar('masa_onay') || '{}'); for (const [k, ts] of Object.entries(o) as [string, number][]) {
      if (k === 'masa' && D.masa_durdu && ts > (D.masa_durdu_ts || 0)) { D.masa_durdu = false; D.masa_devam_ts = ts; }
      else if (D.kollar[k]?.durdu && ts > (D.kollar[k].durdu_ts || 0)) Object.assign(D.kollar[k], { durdu: false, neden: null, devam_ts: ts });
    } } catch (_) { /* bozuk ayar */ }

    // ---------- Veri ----------
    // deno-lint-ignore no-explicit-any
    const V: any = {};
    let perp: Record<string, { bid: number; ask: number; mark: number; fonlama: number }> = {};
    try {
      const j = await (await fetch('https://futures.kraken.com/derivatives/api/v3/tickers')).json();
      // deno-lint-ignore no-explicit-any
      for (const e of MS.ENS) { const t = j.tickers?.find((x: any) => x.symbol === PERP[e]); if (t && !t.suspended) perp[e] = { bid: +t.bid, ask: +t.ask, mark: +t.markPrice, fonlama: +t.relativeFundingRate }; }
    } catch (e) { hatalar.push('Perp: ' + (e as Error).message); perp = {}; }
    let tick: Record<string, { bid: number; ask: number }> = {};
    try { const r = await kj(`https://api.kraken.com/0/public/Ticker?pair=${MS.ENS.map((e: string) => SPOT[e]).join(',')}`);
      for (const e of MS.ENS) { const v = Object.entries(r).find(([a]) => a.includes(e === 'BTC' ? 'XBT' : 'ETH'))?.[1] as { a: string[]; b: string[] }; if (v) tick[e] = { bid: +v.b[0], ask: +v.a[0] }; }
    } catch (e) { hatalar.push('Spot defter: ' + (e as Error).message); tick = {}; }
    for (const e of MS.ENS) {
      try {
        const [b5, b15, b60] = await Promise.all([mum(e, 5), mum(e, 15), mum(e, 60)]);
        const yas = (simdi - (b5.at(-1)![0] + 5 * 60000)) / 60000, t = tick[e], yay = t ? (t.ask - t.bid) / ((t.ask + t.bid) / 2) : null;
        V[e] = { b5, b15, b60, yas, yay };
        D.rejim[e] = { ...MS.rejim(b15, yay, t ? yas : null), ts: simdi };
        D.ens[e] = { fiyat: t ? (t.bid + t.ask) / 2 : b5.at(-1)![4], yayilma: yay, perp: perp[e] || null, b15: b15.slice(-96).map((b: number[]) => b.slice(0, 5)), vwap: +MS.oturumVwap(b5).at(-1).toFixed(2) };
      } catch (err) { hatalar.push(`${e}: ${(err as Error).message}`); D.rejim[e] = { durum: 'bayat', neden: 'veri alınamadı', ts: simdi }; }
    }
    const anahtar = (kol: string, e: string) => MS.ANAHTAR[D.rejim[e]?.durum || 'bayat'][kol];
    const ciftRejim = MS.kotu(D.rejim.BTC?.durum || 'bayat', D.rejim.ETH?.durum || 'bayat');

    // ---------- 1) Açık işlemleri yönet ----------
    for (const x of L.filter((x) => x.tur === 'islem' && x.durum === 'acik')) {
      try {
        if (x.kol === 'range' || x.kol === 'vwap') {
          const B = V[x.ens]?.[x.kol === 'range' ? 'b15' : 'b5']; if (!B) continue;
          if (B[0][0] > x.acilis_bar_ts) { const p = B.at(-1)[4]; kaydet({ ...x, ...MS.kapat(x, p, simdi, 'veri boşluğu'), durum: 'kapali' }); continue; }
          const Vw = x.kol === 'vwap' ? MS.oturumVwap(B) : null;
          const r = MS.yonSonuc(B, x, Vw ? (BB: number[][], k: number) => (BB[k][4] < Vw[k] ? 'VWAP altı kapanış' : null) : null);
          if (r) kaydet({ ...x, ...r, durum: 'kapali' });
        } else if (x.kol === 'basis') {
          const s = tick[x.ens], p = perp[x.ens]; if (!s || !p) continue;
          const saat = (simdi - (x.fonlama_ts || x.ts)) / 3600e3, fon = (x.fonlama_tl || 0) + x.nominal_tl * p.fonlama * saat;
          const baz = (p.ask - s.bid) / s.bid, brut = (x.giris_baz - baz) * x.nominal_tl, masraf = M.masraf_baz * x.nominal_tl, net = brut + fon - masraf;
          const sebep = baz <= K.basis.bant ? 'yakınsama' : baz >= x.giris_baz + K.basis.stop_genisleme || net <= -x.risk_tl * 1.5 ? 'stop' : p.fonlama < -0.00001 ? 'fonlama ters' : simdi - x.ts > K.basis.max_saat * 3600e3 ? 'süre' : null;
          const g = { ...x, fonlama_tl: +fon.toFixed(2), fonlama_ts: simdi, anlik_baz: baz, anlik_tl: +net.toFixed(2) };
          if (sebep) kaydet({ ...g, durum: 'kapali', cikis_baz: baz, cikis_ts: simdi, sebep, brut_tl: +brut.toFixed(2), masraf_tl: +masraf.toFixed(2), net_tl: +net.toFixed(2), r: +(net / x.risk_tl).toFixed(2) });
          else kaydet(g);
        } else if (x.kol === 'pair') {
          const Be = V.ETH?.b60, Bb = V.BTC?.b60, E = D.cift; if (!Be || !Bb || !E) continue;
          const eth = Be.at(-1)[4], btc = Bb.at(-1)[4], z = MS.ciftZ(x.egitim, eth, btc), n = Be.filter((b: number[]) => b[0] > x.acilis_bar_ts).length;
          const masraf = M.masraf_yon * (1 + Math.abs(x.beta)) * x.nominal_tl, brut = x.yon * x.nominal_tl * ((eth / x.eth0 - 1) - x.beta * (btc / x.btc0 - 1)), net = brut - masraf;
          const sebep = Math.abs(z) < K.pair.cikis_z ? 'yakınsama' : Math.abs(z) > K.pair.stop_z ? 'stop (z>3)' : net <= -x.risk_tl ? 'çift zarar sınırı' : n >= K.pair.sure_bar ? 'süre' : null;
          if (sebep) kaydet({ ...x, durum: 'kapali', cikis_ts: simdi, cikis_z: +z.toFixed(2), sebep, brut_tl: +brut.toFixed(2), masraf_tl: +masraf.toFixed(2), net_tl: +net.toFixed(2), r: +(net / x.risk_tl).toFixed(2) });
          else if (x.anlik_z !== +z.toFixed(2)) kaydet({ ...x, anlik_z: +z.toFixed(2), anlik_tl: +net.toFixed(2) });
        }
      } catch (err) { hatalar.push(`${K[x.kol]?.ad} yönetim: ${(err as Error).message}`); }
    }
    // gölge sonuçlar (alınmayan / engellenen sinyallerin "alınsaydı" sonucu)
    for (const x of L.filter((x) => x.tur === 'sinyal' && x.r == null && !x.belirsiz && (x.kol === 'range' || x.kol === 'vwap'))) {
      const B = V[x.ens]?.[x.kol === 'range' ? 'b15' : 'b5']; if (!B) continue;
      if (B[0][0] > x.acilis_bar_ts) { kaydet({ ...x, belirsiz: true }); continue; }
      const Vw = x.kol === 'vwap' ? MS.oturumVwap(B) : null;
      const r = MS.yonSonuc(B, x, Vw ? (BB: number[][], k: number) => (BB[k][4] < Vw[k] ? 'VWAP altı kapanış' : null) : null);
      if (r) kaydet({ ...x, sebep: r.sebep, r: r.r, cikis_ts: r.cikis_ts });
    }

    // ---------- 2) Duraklar ----------
    // deno-lint-ignore no-explicit-any
    const kapali = L.filter((x) => x.tur === 'islem' && x.durum === 'kapali').sort((a: any, b: any) => a.cikis_ts - b.cikis_ts);
    const kolBas = M.hesap_tl * M.kol_pay;
    for (const k of Object.keys(K)) {
      const S = D.kollar[k] = D.kollar[k] || {}; if (S.durdu) continue;
      let deger = kolBas, zirve = kolBas;
      for (const t of kapali.filter((t) => t.kol === k)) { deger += t.net_tl; if (t.cikis_ts >= (S.devam_ts || 0)) zirve = Math.max(zirve, deger); }
      if (S.devam_ts) zirve = Math.max(zirve, deger);
      if ((zirve - deger) / zirve >= M.kol_stop) Object.assign(S, { durdu: true, durdu_ts: simdi, neden: `kol zirvesinden %${(((zirve - deger) / zirve) * 100).toFixed(1)} düştü` });
    }
    { let deger = M.hesap_tl, zirve = M.hesap_tl; for (const t of kapali) { deger += t.net_tl; if (t.cikis_ts >= (D.masa_devam_ts || 0)) zirve = Math.max(zirve, deger); }
      if (!D.masa_durdu && (zirve - deger) / zirve >= M.masa_stop) Object.assign(D, { masa_durdu: true, masa_durdu_ts: simdi }); }

    // ---------- 3) Yeni sinyaller ----------
    // deno-lint-ignore no-explicit-any
    const ac = (kol: string, ens: string, s: any, ekstra: any) => {
      const Hs = MS.hesap(L, simdi), carpan = ekstra.carpan, riskTl = +(Hs.deger * K[kol].risk * carpan).toFixed(2);
      const buy = ekstra.buyukluk(riskTl), engel = [...(s.engel || [])];
      if (carpan === 0) engel.push(`rejim ${ekstra.rejim}: kol kapalı`);
      if (!oto) engel.push('otomatik işlem kapalı');
      const acikKol = Hs.acik.filter((t: { kol: string; ens: string }) => t.kol === kol && (K[kol].max_acik_ens ? t.ens === ens : true)).length;
      if (acikKol >= (K[kol].max_acik_ens || K[kol].max_acik)) engel.push('kolun açık işlem sınırı dolu');
      if (carpan > 0) engel.push(...MS.girisIzni(Hs, kol, riskTl, buy.nominal_tl, D));
      return { riskTl, nominal: buy.nominal_tl, engel };
    };
    for (const e of MS.ENS) {
      const v = V[e]; if (!v) continue;
      // Range Trap (15 dk)
      try {
        const B = v.b15, son = B.at(-1)[0];
        if (son > (D.son[`range-${e}`] || 0)) {
          D.son[`range-${e}`] = son;
          const s = MS.rangeSinyal(B, e), yay = v.yay;
          if (s) {
            const id = `range-${e}-${son}`;
            if (!var_(id)) {
              if (yay != null && yay > M.yayilma_max) s.engel = [`işlem yapılabilir fark yok (%${(yay * 100).toFixed(3)})`];
              const c = anahtar('range', e), o = ac('range', e, s, { carpan: c, rejim: D.rejim[e].durum, buyukluk: (r: number) => MS.yonBuyukluk(r, s.giris, s.stop) });
              const temel = { kol: 'range', ens: e, ts: son + 15 * 60000, acilis_bar_ts: son, bar_dk: 15, sure_bar: K.range.sure_bar, yon: s.yon, giris: s.giris, stop: s.stop, hedef: s.hedef, aralik: s.aralik, rejim: D.rejim[e].durum, risk_tl: o.riskTl || 20, nominal_tl: o.nominal || MS.yonBuyukluk(20, s.giris, s.stop).nominal_tl, neden: s.neden };
              const sin = { id, tur: 'sinyal', ...temel, engel: o.engel, gecerli: !o.engel.length };
              if (sin.gecerli) { const t = { ...temel, id: 'i-' + id, tur: 'islem', sinyal_id: id, durum: 'acik', otomatik: true }; kaydet(t); kaydet({ ...sin, alindi: t.id }); } else kaydet(sin);
            }
          }
        }
      } catch (err) { hatalar.push(`Range ${e}: ${(err as Error).message}`); }
      // VWAP Reclaim (5 dk)
      try {
        const B = v.b5, son = B.at(-1)[0];
        if (son > (D.son[`vwap-${e}`] || 0)) {
          D.son[`vwap-${e}`] = son;
          const Vw = MS.oturumVwap(B), i = B.length - 1;
          const aday = B[i - 2][4] < Vw[i - 2] && B[i - 1][4] < Vw[i - 1] && B[i][4] > Vw[i];
          let akis = null; if (aday) { const T = await islemlerAl(e, son, son + 5 * 60000).catch(() => null); akis = T ? MS.isaretliAkis(T, son, son + 5 * 60000) : null; }
          const s = aday ? MS.vwapSinyal(B, akis) : null;
          if (s) {
            const id = `vwap-${e}-${son}`;
            if (!var_(id)) {
              const c = anahtar('vwap', e), o = ac('vwap', e, s, { carpan: c, rejim: D.rejim[e].durum, buyukluk: (r: number) => MS.yonBuyukluk(r, s.giris, s.stop) });
              const temel = { kol: 'vwap', ens: e, ts: son + 5 * 60000, acilis_bar_ts: son, bar_dk: 5, sure_bar: K.vwap.sure_bar, yon: 1, giris: s.giris, stop: s.stop, hedef: s.hedef, vwap: s.vwap, akis: s.akis, rejim: D.rejim[e].durum, risk_tl: o.riskTl || 17.5, nominal_tl: o.nominal || MS.yonBuyukluk(17.5, s.giris, s.stop).nominal_tl, neden: s.neden };
              const sin = { id, tur: 'sinyal', ...temel, engel: o.engel, gecerli: !o.engel.length };
              if (sin.gecerli) { const t = { ...temel, id: 'i-' + id, tur: 'islem', sinyal_id: id, durum: 'acik', otomatik: true }; kaydet(t); kaydet({ ...sin, alindi: t.id }); } else kaydet(sin);
            }
          }
        }
      } catch (err) { hatalar.push(`VWAP ${e}: ${(err as Error).message}`); }
      // Basis Clip (saatte bir değerlendirme)
      try {
        const saat = Math.floor(simdi / 3600e3);
        const s = MS.basisSinyal(tick[e], perp[e]); D.ens[e].baz = s;
        if (s && s.giris && saat > (D.son[`basis-${e}`] || 0)) {
          D.son[`basis-${e}`] = saat;
          const id = `basis-${e}-${saat}`;
          const c = anahtar('basis', e), o = ac('basis', e, s, { carpan: c, rejim: D.rejim[e].durum, buyukluk: (r: number) => MS.bazBuyukluk(r) });
          const temel = { kol: 'basis', ens: e, ts: simdi, giris_baz: s.baz, spot_giris: tick[e].ask, perp_giris: perp[e].bid, fonlama_ts: simdi, fonlama_tl: 0, rejim: D.rejim[e].durum, risk_tl: o.riskTl, nominal_tl: o.nominal, neden: s.neden };
          const sin = { id, tur: 'sinyal', ...temel, engel: o.engel, gecerli: !o.engel.length };
          if (sin.gecerli) { const t = { ...temel, id: 'i-' + id, tur: 'islem', sinyal_id: id, durum: 'acik', otomatik: true }; kaydet(t); kaydet({ ...sin, alindi: t.id }); } else kaydet(sin);
        }
      } catch (err) { hatalar.push(`Basis ${e}: ${(err as Error).message}`); }
    }
    // Pair Spread (ETH/BTC, 1 sa)
    try {
      const Be = V.ETH?.b60, Bb = V.BTC?.b60;
      if (Be && Bb) {
        const hafta = Math.floor((simdi / 864e5 + 3) / 7); // pazartesi 00:00 UTC'de yenilenir
        if (!D.cift || D.cift.hafta !== hafta) { const E = MS.ciftEgit(Be, Bb); if (E) D.cift = { ...E, hafta, ts: simdi }; }
        const E = D.cift, son = Be.at(-1)[0];
        if (E && son > (D.son.pair || 0) && Bb.at(-1)[0] === son) {
          D.son.pair = son;
          const z = MS.ciftZ(E, Be.at(-1)[4], Bb.at(-1)[4]); D.cift.z = +z.toFixed(2); D.cift.z_ts = son;
          if (Math.abs(z) > K.pair.giris_z && Math.abs(z) < K.pair.stop_z) {
            const id = `pair-${son}`, yon = z > 0 ? -1 : 1, s: { engel: string[] } = { engel: [] };
            if (!E.stabil) s.engel.push(`hedge oranı kararsız (yarılar ${E.beta_yarilar.join(' / ')})`);
            const c = MS.ANAHTAR[ciftRejim].pair, o = ac('pair', 'ETH', s, { carpan: c, rejim: ciftRejim, buyukluk: (r: number) => MS.ciftBuyukluk(r, E) });
            const temel = { kol: 'pair', ens: 'ETH/BTC', ts: son + 3600e3, acilis_bar_ts: son, yon, giris_z: +z.toFixed(2), beta: E.beta, egitim: { a: E.a, beta: E.beta, mu: E.mu, sd: E.sd }, eth0: Be.at(-1)[4], btc0: Bb.at(-1)[4], rejim: ciftRejim, risk_tl: o.riskTl, nominal_tl: o.nominal,
              neden: `artık z = ${z.toFixed(2)}: ETH, BTC'ye göre ${z > 0 ? 'pahalı → ETH sat, BTC al' : 'ucuz → ETH al, BTC sat'} (β ${E.beta.toFixed(2)})` };
            const sin = { id, tur: 'sinyal', ...temel, engel: o.engel, gecerli: !o.engel.length };
            if (!var_(id)) { if (sin.gecerli) { const t = { ...temel, id: 'i-' + id, tur: 'islem', sinyal_id: id, durum: 'acik', otomatik: true }; kaydet(t); kaydet({ ...sin, alindi: t.id }); } else kaydet(sin); }
          }
        }
      }
    } catch (err) { hatalar.push(`Pair: ${(err as Error).message}`); }

    if (yaz.length) { const m = new Map(yaz.map((v) => [v.id, v])); await upsert('masa_islemler', [...m.values()].map((v) => ({ user_id: uid, id: v.id, veri: v, silindi: false, degisti: v.degisti })), 'user_id,id'); }
    Object.assign(D, { motor_ts: simdi, hata: hatalar.length ? hatalar.join(' · ') : null, otomatik: oto });
  } catch (e) { D.hata = String((e as Error).message || e); D.motor_ts = simdi; }
  if (uid) await upsert('masa_durum', { user_id: uid, veri: D, guncelleme: new Date().toISOString() }, 'user_id');
  return new Response(D.hata ? 'hata: ' + D.hata : 'tamam', { status: 200 });
});
