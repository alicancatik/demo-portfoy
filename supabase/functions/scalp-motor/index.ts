// Scalp motoru (EUR/USD 1 dk). pg_cron her dakika çağırır; uygulama açık olmasa da sinyal üretir, işlemi otomatik açar ve yönetir.
// Kurallar scalp_cekirdek.js'tedir (uygulamayla aynı dosya). Veri: Kraken (EUR/USD, GBP/USD, AUD/USD, USD/CAD, altın=PAXG) ve Coinbase (ETH, BTC), anahtarsız.
import './scalp_cekirdek.js';
// deno-lint-ignore no-explicit-any
const SC: any = (globalThis as any).SC;
const A0 = SC.AYAR;
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const RAW = 'https://raw.githubusercontent.com/alicancatik/demo-portfoy/main/data/';

async function rest(yol: string, ops: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${yol}`, { ...ops, headers: { ...H, ...(ops.headers || {}) } });
  if (!r.ok) throw new Error(`${yol.split('?')[0]}: ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const upsert = (tablo: string, satir: unknown, cakisma: string) => rest(`${tablo}?on_conflict=${cakisma}`, { method: 'POST', body: JSON.stringify(satir), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });

// Coinbase (BTC/USD): anahtarsız, ücretsiz; mumlar [zaman_sn, düşük, yüksek, açılış, kapanış, hacim], yeniden eskiye
async function cb(aralik: string, _adet: number, urun = 'BTC-USD') {
  const g = aralik === '1min' ? 60 : 900;
  const j = await (await fetch(`https://api.exchange.coinbase.com/products/${urun}/candles?granularity=${g}`, { headers: { 'User-Agent': 'demo-portfoy/1.0' } })).json();
  if (!Array.isArray(j)) throw new Error('Coinbase: ' + (j?.message || 'veri gelmedi'));
  return j.map((k: number[]) => [k[0] * 1000, k[3], k[2], k[1], k[4]]).sort((a: number[], b: number[]) => a[0] - b[0]);
}
// Kraken (EUR/USD, GBP/USD spot): anahtarsız, ücretsiz, gerçek zamanlı; [zaman_sn, açılış, yüksek, düşük, kapanış, vwap, hacim, adet]
async function kr(cift: string, aralik: string) {
  const j = await (await fetch(`https://api.kraken.com/0/public/OHLC?pair=${cift}&interval=${aralik === '1min' ? 1 : 15}`)).json();
  if (j.error?.length || !j.result) throw new Error('Kraken: ' + (j.error?.join(', ') || 'veri gelmedi'));
  const k = Object.entries(j.result).find(([a]) => a !== 'last')?.[1] as (string | number)[][];
  return k.map((b) => [+b[0] * 1000, +b[1], +b[2], +b[3], +b[4]]).slice(aralik === '1min' ? -300 : -300);
}
// deno-lint-ignore no-explicit-any
const birlestir = (eski: any[], yeni: any[], n: number) => { const m = new Map(eski.map((b) => [b[0], b])); for (const b of yeni) m.set(b[0], b); return [...m.values()].sort((a, b) => a[0] - b[0]).slice(-n); };

function aktifMi(ms: number) { // seanslar + işlemlerin kapanması için pay (altında işlem 60 dk sürebilir)
  const d = new Date(ms + 3 * 3600e3), g = d.getUTCDay(), s = d.toISOString().slice(11, 16);
  if (g === 0 || g === 6) return false;
  return (s >= '09:58' && s < '14:05') || (s >= '15:28' && s < '19:35');
}

Deno.serve(async (req) => {
  // Çağrıyı yalnız pg_cron yapabilir: başlıktaki sır veritabanı kasasındaki (vault) değerle karşılaştırılır.
  const sir = req.headers.get('x-motor-sirri') || '';
  if (!sir || (await rest('rpc/motor_sirri_dogru', { method: 'POST', body: JSON.stringify({ s: sir }) }).catch(() => false)) !== true) return new Response('yetkisiz', { status: 401 });
  await new Promise((r) => setTimeout(r, 6000)); // dakikanın kapanan mumu veri sağlayıcıda kesinleşsin
  const simdi = Date.now(), zorla = new URL(req.url).searchParams.get('zorla') === '1';
  if (!aktifMi(simdi) && !zorla) return new Response('seans dışı');
  // deno-lint-ignore no-explicit-any
  let D: any = {}, uid = '';
  try {
    const ay = await rest('ayarlar?select=user_id,anahtar,deger');
    if (!ay?.length) throw new Error('kullanıcı ayarı yok'); uid = ay[0].user_id;
    // deno-lint-ignore no-explicit-any
    const oto = (ay.find((x: any) => x.anahtar === 'scalp_otomatik')?.deger ?? '1') !== '0';
    D = (await rest(`scalp_durum?select=veri&user_id=eq.${uid}`))?.[0]?.veri || {};
    const gun = SC.trGun(simdi);
    // önbellek: takvim (saatlik), USD/TRY (günlük)
    if (!D.takvim || simdi - (D.takvim_ts || 0) > 3600e3) { try { const a = await (await fetch(RAW + 'analiz.json')).json(); D.takvim = a.takvim || []; D.takvim_ts = simdi; } catch (_) { /* eski kalır */ } }
    if (!D.usdtry || D.usdtry_gun !== gun) { try { const f = await (await fetch(RAW + 'fiyatlar.json')).json(); D.usdtry = f.sort((x: { tarih: string }, y: { tarih: string }) => (x.tarih < y.tarih ? -1 : 1)).at(-1).usdtry; D.usdtry_gun = gun; } catch (_) { D.usdtry = D.usdtry || 50; } }
    // defter: son 2 günün kayıtları
    const L: Record<string, unknown>[] = (await rest(`scalp_islemler?select=veri&user_id=eq.${uid}&silindi=eq.false&degisti=gte.${new Date(simdi - 2 * 864e5).toISOString()}`)).map((x: { veri: Record<string, unknown> }) => x.veri);
    const yaz: Record<string, unknown>[] = [];
    const kaydet = (k: Record<string, unknown>) => { k.degisti = new Date().toISOString(); yaz.push(k); const j = L.findIndex((x) => x.id === k.id); if (j >= 0) L[j] = k; else L.push(k); };
    // deno-lint-ignore no-explicit-any
    const ensOf = (x: any) => x.ens || 'EURUSD';
    // deno-lint-ignore no-explicit-any
    const isl = () => L.filter((x: any) => x.tur === 'islem');
    // günlük sınırlar tüm hesap için ortak
    // deno-lint-ignore no-explicit-any
    const gunDurum = () => { const bugun = isl().filter((t: any) => SC.trGun(t.ts) === gun), kap = bugun.filter((t: any) => t.durum === 'kapali').sort((a: any, b: any) => a.cikis_ts - b.cikis_ts);
      let seri = 0; for (let k = kap.length - 1; k >= 0 && (kap[k] as { net_tl: number }).net_tl < 0; k--) seri++;
      // deno-lint-ignore no-explicit-any
      const net = kap.reduce((t: number, x: any) => t + x.net_tl, 0); return bugun.length >= A0.gunluk_islem || seri >= A0.gunluk_kayip_seri || net <= -A0.gunluk_zarar_tl; };
    D.ens = D.ens || {};
    const hatalar: string[] = [];
    const KAYNAK: Record<string, (ar: string, n: number) => Promise<number[][]>> = { EURUSD: (ar) => kr('EURUSD', ar), GBPUSD: (ar) => kr('GBPUSD', ar), AUDUSD: (ar) => kr('AUDUSD', ar), USDCAD: (ar) => kr('USDCAD', ar), XAUUSD: (ar) => kr('PAXGUSD', ar), ETHUSD: (ar, n) => cb(ar, n, 'ETH-USD'), BTCUSD: (ar, n) => cb(ar, n) };
    for (const kod of Object.keys(KAYNAK)) {
      const A = SC.ayar(kod), E = D.ens[kod] = D.ens[kod] || {};
      try {
        // fiyat: 1 dk her çağrıda, 15 dk 15 dakikada bir (forex: Kraken, BTC: Coinbase; ikisi de anahtarsız ve kotasız)
        const B1 = await KAYNAK[kod]('1min', 300);
        if (!E.b15?.length || simdi - (E.b15_ts || 0) > 14 * 60000) { E.b15 = birlestir(E.b15 || [], await KAYNAK[kod]('15min', E.b15?.length ? 5 : 260), 300); E.b15_ts = simdi; }
        const B = B1.slice(0, -1), son = B1.at(-1)!, i = B.length - 1;
        const G = SC.gosterge(B), yon = SC.yon15(E.b15.filter((b: number[]) => b[0] + 900000 <= B[i][0] + 60000));
        // 1) açık işlemler ve sonucu belli olmayan sinyaller
        // deno-lint-ignore no-explicit-any
        for (const x of [...L].filter((x: any) => ensOf(x) === kod) as any[]) {
          if (x.tur === 'islem' && x.durum === 'acik') { const r = SC.sonuc(B.filter((b: number[]) => b[0] >= Math.ceil(x.ts / 60000) * 60000), x, A); if (r) kaydet({ ...x, ...r, durum: 'kapali', net_tl: +SC.tlKZ(r.net_pip, x.birim, x.usdtry, A, x.giris).toFixed(2) }); }
          else if (x.tur === 'sinyal' && x.r == null && !x.belirsiz) { const r = SC.sonuc(B.filter((b: number[]) => b[0] >= x.ts), x, A); if (r) kaydet({ ...x, ...r }); else if (B[0][0] > x.ts) kaydet({ ...x, belirsiz: true }); }
        }
        // 2) yeni sinyal
        const s = SC.degerlendir(B, i, G, yon, D.takvim || [], A);
        // deno-lint-ignore no-explicit-any
        const sonS = L.filter((x: any) => x.tur === 'sinyal' && ensOf(x) === kod).reduce((m: number, x: any) => Math.max(m, x.ts), 0);
        // deno-lint-ignore no-explicit-any
        let yeni: any = null;
        if (s && s.ts > sonS && s.ts - sonS >= A.bekleme_dk * 60000) { yeni = { id: (kod === 'EURUSD' ? 's' : 's' + kod + '-') + s.ts, tur: 'sinyal', ...s }; kaydet(yeni); }
        // 3) otomatik giriş: yalnız SC.OTO listesindeki enstrümanlar; bu enstrümanda açık işlem yok, günlük sınırlar dolmamış
        // deno-lint-ignore no-explicit-any
        const acik = isl().some((t: any) => t.durum === 'acik' && ensOf(t) === kod);
        if (oto && SC.OTO.includes(kod) && yeni?.gecerli && !acik && !gunDurum() && simdi - yeni.ts < 150000) {
          const mid = son[4], d = yeni.yon, b = SC.buyukluk(yeni.stop_pip, D.usdtry, A, mid);
          const t = { id: 'i' + simdi + (kod === 'EURUSD' ? '' : kod), tur: 'islem', ens: kod, sinyal_id: yeni.id, ts: simdi, yon: d, giris: mid, stop_pip: yeni.stop_pip, stop: mid - d * yeni.stop_pip * A.pip, hedef: mid + d * A.hedef_r * yeni.stop_pip * A.pip, birim: b.birim, lot: +b.lot.toFixed(6), usdtry: D.usdtry, durum: 'acik', seans: yeni.seans, yuvarlak: yeni.yuvarlak, yonetim: A.iz ? 'iz' : 'hedef', otomatik: true };
          kaydet(t); kaydet({ ...yeni, alindi: t.id });
        }
        // 4) tarama sayacı
        const T = E.tarama?.gun === gun ? E.tarama : { gun, dk: 0, seans: 0, trendYok: 0, kurulumYok: 0, atrDusuk: 0, son: 0 };
        if (B[i][0] > T.son) { T.son = B[i][0]; T.dk++; if (SC.seans(B[i][0] + 60000)) { T.seans++; if (!yon.yon) T.trendYok++; else if (!s) T.kurulumYok++; if (G.a[i] != null && G.a[i] / A.pip < A.atr_min_pip) T.atrDusuk++; } }
        Object.assign(E, { tarama: T, bars: B1.slice(-90), yon, atr_pip: G.a[i] != null ? +(G.a[i] / A.pip).toFixed(2) : null, fiyat: son[4], fiyat_ts: simdi, hata: null });
      } catch (e) { E.hata = String((e as Error).message || e); hatalar.push(`${A.ad}: ${E.hata}`); }
    }
    if (yaz.length) await upsert('scalp_islemler', yaz.map((v) => ({ user_id: uid, id: v.id, veri: v, silindi: false, degisti: v.degisti })), 'user_id,id');
    for (const k of ['bars', 'yon', 'atr_pip', 'fiyat', 'fiyat_ts', 'tarama', 'b15', 'b15_ts']) delete D[k]; // eski tek enstrüman alanları
    Object.assign(D, { motor_ts: simdi, hata: hatalar.length ? hatalar.join(' · ') : null, otomatik: oto });
  } catch (e) {
    D.hata = String((e as Error).message || e); D.motor_ts = simdi;
  }
  if (uid) await upsert('scalp_durum', { user_id: uid, veri: D, guncelleme: new Date().toISOString() }, 'user_id');
  return new Response(D.hata ? 'hata: ' + D.hata : 'tamam', { status: 200 });
});
