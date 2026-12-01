// Scalp motoru (EUR/USD 1 dk). pg_cron her dakika çağırır; uygulama açık olmasa da sinyal üretir, işlemi otomatik açar ve yönetir.
// Kurallar scalp_cekirdek.js'tedir (uygulamayla aynı dosya). Veri: Twelve Data (anahtar ayarlar tablosunda, kullanıcıya ait).
import './scalp_cekirdek.js';
// deno-lint-ignore no-explicit-any
const SC: any = (globalThis as any).SC;
const A = SC.AYAR, PIP = SC.PIP;
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const RAW = 'https://raw.githubusercontent.com/alicancatik/demo-portfoy/main/data/';

async function rest(yol: string, ops: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${yol}`, { ...ops, headers: { ...H, ...(ops.headers || {}) } });
  if (!r.ok) throw new Error(`${yol.split('?')[0]}: ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const upsert = (tablo: string, satir: unknown, cakisma: string) => rest(`${tablo}?on_conflict=${cakisma}`, { method: 'POST', body: JSON.stringify(satir), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });

async function td(anahtar: string, aralik: string, adet: number) {
  const j = await (await fetch(`https://api.twelvedata.com/time_series?symbol=EUR/USD&interval=${aralik}&outputsize=${adet}&timezone=UTC&apikey=${encodeURIComponent(anahtar)}`)).json();
  if (j.status === 'error' || !j.values) throw new Error(j.code === 429 ? 'Twelve Data dakikalık kota doldu' : (j.message || 'veri gelmedi'));
  // deno-lint-ignore no-explicit-any
  return j.values.map((v: any) => [Date.parse(v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close]).reverse();
}
// deno-lint-ignore no-explicit-any
const birlestir = (eski: any[], yeni: any[], n: number) => { const m = new Map(eski.map((b) => [b[0], b])); for (const b of yeni) m.set(b[0], b); return [...m.values()].sort((a, b) => a[0] - b[0]).slice(-n); };

function aktifMi(ms: number) { // seanslar + işlemlerin kapanması için 35 dk pay
  const d = new Date(ms + 3 * 3600e3), g = d.getUTCDay(), s = d.toISOString().slice(11, 16);
  if (g === 0 || g === 6) return false;
  return (s >= '09:58' && s < '13:35') || (s >= '15:28' && s < '19:05');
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
    const ay = await rest('ayarlar?select=user_id,anahtar,deger&anahtar=in.(td_key,scalp_otomatik)');
    // deno-lint-ignore no-explicit-any
    const key = ay.find((x: any) => x.anahtar === 'td_key'); if (!key) throw new Error('Twelve Data anahtarı yok');
    uid = key.user_id;
    // deno-lint-ignore no-explicit-any
    const oto = (ay.find((x: any) => x.anahtar === 'scalp_otomatik')?.deger ?? '1') !== '0';
    D = (await rest(`scalp_durum?select=veri&user_id=eq.${uid}`))?.[0]?.veri || {};
    const gun = SC.trGun(simdi);
    // önbellek: takvim (saatlik), USD/TRY (günlük)
    if (!D.takvim || simdi - (D.takvim_ts || 0) > 3600e3) { try { const a = await (await fetch(RAW + 'analiz.json')).json(); D.takvim = a.takvim || []; D.takvim_ts = simdi; } catch (_) { /* eski kalır */ } }
    if (!D.usdtry || D.usdtry_gun !== gun) { try { const f = await (await fetch(RAW + 'fiyatlar.json')).json(); D.usdtry = f.sort((x: { tarih: string }, y: { tarih: string }) => (x.tarih < y.tarih ? -1 : 1)).at(-1).usdtry; D.usdtry_gun = gun; } catch (_) { D.usdtry = D.usdtry || 50; } }
    // fiyat: 1 dk her çağrıda (1 kredi), 15 dk 15 dakikada bir
    const B1 = await td(key.deger, '1min', 300);
    if (!D.b15?.length || simdi - (D.b15_ts || 0) > 14 * 60000) { D.b15 = birlestir(D.b15 || [], await td(key.deger, '15min', D.b15?.length ? 5 : 260), 300); D.b15_ts = simdi; }
    const B = B1.slice(0, -1), son = B1.at(-1), i = B.length - 1;
    const G = SC.gosterge(B), yon = SC.yon15(D.b15.filter((b: number[]) => b[0] + 900000 <= B[i][0] + 60000));

    // defter: son 2 günün kayıtları
    const L: Record<string, unknown>[] = (await rest(`scalp_islemler?select=veri&user_id=eq.${uid}&silindi=eq.false&degisti=gte.${new Date(simdi - 2 * 864e5).toISOString()}`)).map((x: { veri: Record<string, unknown> }) => x.veri);
    const yaz: Record<string, unknown>[] = [];
    const kaydet = (k: Record<string, unknown>) => { k.degisti = new Date().toISOString(); yaz.push(k); const j = L.findIndex((x) => x.id === k.id); if (j >= 0) L[j] = k; else L.push(k); };
    // deno-lint-ignore no-explicit-any
    const isl = () => L.filter((x: any) => x.tur === 'islem');

    // 1) açık işlemler ve sonucu belli olmayan sinyaller
    // deno-lint-ignore no-explicit-any
    for (const x of [...L] as any[]) {
      if (x.tur === 'islem' && x.durum === 'acik') { const r = SC.sonuc(B.filter((b: number[]) => b[0] >= Math.ceil(x.ts / 60000) * 60000), x); if (r) kaydet({ ...x, ...r, durum: 'kapali', net_tl: +SC.tlKZ(r.net_pip, x.birim, x.usdtry).toFixed(2) }); }
      else if (x.tur === 'sinyal' && x.r == null && !x.belirsiz) { const r = SC.sonuc(B.filter((b: number[]) => b[0] >= x.ts), x); if (r) kaydet({ ...x, ...r }); else if (B[0][0] > x.ts) kaydet({ ...x, belirsiz: true }); }
    }
    // 2) yeni sinyal (son kapanmış mum)
    const s = SC.degerlendir(B, i, G, yon, D.takvim || []);
    // deno-lint-ignore no-explicit-any
    const sonS = L.filter((x: any) => x.tur === 'sinyal').reduce((m: number, x: any) => Math.max(m, x.ts), 0);
    // deno-lint-ignore no-explicit-any
    let yeniSinyal: any = null;
    if (s && s.ts > sonS && s.ts - sonS >= A.bekleme_dk * 60000) { yeniSinyal = { id: 's' + s.ts, tur: 'sinyal', ...s }; kaydet(yeniSinyal); }
    // 3) otomatik giriş: geçerli sinyal, açık işlem yok, günlük limitler dolmamış
    // deno-lint-ignore no-explicit-any
    const bugun = isl().filter((t: any) => SC.trGun(t.ts) === gun), kap = bugun.filter((t: any) => t.durum === 'kapali').sort((a: any, b: any) => a.cikis_ts - b.cikis_ts);
    let seri = 0; for (let k = kap.length - 1; k >= 0 && (kap[k] as { net_tl: number }).net_tl < 0; k--) seri++;
    // deno-lint-ignore no-explicit-any
    const net = kap.reduce((t: number, x: any) => t + x.net_tl, 0), bitti = bugun.length >= A.gunluk_islem || seri >= A.gunluk_kayip_seri || net <= -A.gunluk_zarar_tl;
    // deno-lint-ignore no-explicit-any
    const acik = isl().some((t: any) => t.durum === 'acik');
    if (oto && yeniSinyal?.gecerli && !acik && !bitti && simdi - yeniSinyal.ts < 90000) {
      const mid = son[4], d = yeniSinyal.yon, b = SC.buyukluk(yeniSinyal.stop_pip, D.usdtry);
      const t = { id: 'i' + simdi, tur: 'islem', sinyal_id: yeniSinyal.id, ts: simdi, yon: d, giris: mid, stop_pip: yeniSinyal.stop_pip, stop: mid - d * yeniSinyal.stop_pip * PIP, hedef: mid + d * A.hedef_r * yeniSinyal.stop_pip * PIP, birim: b.birim, lot: +b.lot.toFixed(4), usdtry: D.usdtry, durum: 'acik', seans: yeniSinyal.seans, otomatik: true };
      kaydet(t); kaydet({ ...yeniSinyal, alindi: t.id });
    }
    // 4) tarama sayacı
    const T = D.tarama?.gun === gun ? D.tarama : { gun, dk: 0, seans: 0, trendYok: 0, kurulumYok: 0, atrDusuk: 0, son: 0 };
    if (B[i][0] > T.son) { T.son = B[i][0]; T.dk++; if (SC.seans(B[i][0] + 60000)) { T.seans++; if (!yon.yon) T.trendYok++; else if (!s) T.kurulumYok++; if (G.a[i] != null && G.a[i] / PIP < A.atr_min_pip) T.atrDusuk++; } }
    D.tarama = T;

    if (yaz.length) await upsert('scalp_islemler', yaz.map((v) => ({ user_id: uid, id: v.id, veri: v, silindi: false, degisti: v.degisti })), 'user_id,id');
    Object.assign(D, { bars: B1.slice(-90), yon, atr_pip: G.a[i] != null ? +(G.a[i] / PIP).toFixed(2) : null, fiyat: son[4], fiyat_ts: simdi, motor_ts: simdi, hata: null, otomatik: oto });
  } catch (e) {
    D.hata = String((e as Error).message || e); D.motor_ts = simdi;
  }
  if (uid) await upsert('scalp_durum', { user_id: uid, veri: D, guncelleme: new Date().toISOString() }, 'user_id');
  return new Response(D.hata ? 'hata: ' + D.hata : 'tamam', { status: 200 });
});
