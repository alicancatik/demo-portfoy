// Kısa vade otomatik emir motoru. pg_cron 15 dakikada bir çağırır (saatlik GitHub işinden birkaç dakika sonra).
// Uygulamadaki "Tek tuşla emri ver" ile aynı kodu (islem.js KD, sinyal.js SN; depodan okunur) ve aynı kuralları uygular.
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const RAW = 'https://raw.githubusercontent.com/alicancatik/demo-portfoy/';
async function rest(yol: string, ops: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${yol}`, { ...ops, headers: { ...H, ...(ops.headers || {}) } });
  if (!r.ok) throw new Error(`${yol.split('?')[0]}: ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const metin = async (u: string) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.text(); };
// deno-lint-ignore no-explicit-any
async function canliFiyat(kod: string): Promise<number | null> {
  try {
    const kr: Record<string, string> = { EURUSD: 'EURUSD', GBPUSD: 'GBPUSD', AUDUSD: 'AUDUSD', USDCAD: 'USDCAD', EURGBP: 'EURGBP' };
    const cb: Record<string, string> = { BTC: 'BTC-USD', ETH: 'ETH-USD' };
    if (kr[kod]) { const j = await (await fetch(`https://api.kraken.com/0/public/Ticker?pair=${kr[kod]}`)).json(); const v = Object.values(j.result || {})[0] as { c: string[] }; return v ? +v.c[0] : null; }
    if (cb[kod]) { const j = await (await fetch(`https://api.exchange.coinbase.com/products/${cb[kod]}/ticker`, { headers: { 'User-Agent': 'demo-portfoy/1.0' } })).json(); return +j.price || null; }
  } catch (_) { /* yok */ }
  return null;
}

Deno.serve(async (req) => {
  const sir = req.headers.get('x-motor-sirri') || '';
  if (!sir || (await rest('rpc/motor_sirri_dogru', { method: 'POST', body: JSON.stringify({ s: sir }) }).catch(() => false)) !== true) return new Response('yetkisiz', { status: 401 });
  const rapor: string[] = [];
  try {
    const ay = await rest('ayarlar?select=user_id,anahtar,deger');
    if (!ay?.length) throw new Error('kullanıcı ayarı yok');
    const uid = ay[0].user_id;
    // deno-lint-ignore no-explicit-any
    if ((ay.find((x: any) => x.anahtar === 'kisa_otomatik')?.deger ?? '1') === '0') return new Response('otomatik kapalı');
    // Uygulamanın kendi kodu (aynı kurallar)
    const [kdKod, snKod, Kt, St] = await Promise.all([metin(RAW + 'main/islem.js'), metin(RAW + 'main/sinyal.js'), metin(RAW + 'main/data/kaldirac.json'), metin(RAW + 'veri/saatlik.json')]);
    // deno-lint-ignore no-explicit-any
    const KD: any = new Function('module', 'document', 'window', kdKod + '\n;return KD;')(undefined, undefined, undefined);
    // deno-lint-ignore no-explicit-any
    const SN: any = new Function('module', 'KD', 'require', snKod + '\n;return SN;')(undefined, KD, () => KD);
    const K = JSON.parse(Kt), S = JSON.parse(St), simdi = Date.now(), zaman = new Date(simdi).toISOString();
    const bugun = new Date(simdi + 3 * 3600e3).toISOString().slice(0, 10);
    // Defter ve dolum/kapanış işleme (uygulamayla aynı KD.isle)
    const L = ((await rest(`islemler?select=veri&user_id=eq.${uid}&silindi=eq.false`)) || []).map((x: { veri: unknown }) => x.veri);
    // deno-lint-ignore no-explicit-any
    const XS: Record<string, any> = {};
    for (const ins of K.enstrumanlar) { const v = S?.kasa?.enstrumanlar?.[ins.kod]; if (v?.bar?.length > 30) XS[ins.kod] = SN.gosterge(v.bar.map((b: number[]) => [b[0] * 1000, b[1], b[2], b[3], b[4]])); }
    const yaz = new Map<string, unknown>();
    for (const t of KD.isle(L, XS, K, zaman)) yaz.set(t.id, t);
    // Yeni emirler: uygulamadaki tek tuşla aynı koşullar
    const FR = KD.frenler(L, bugun, K, [], null);
    // deno-lint-ignore no-explicit-any
    const aktif = L.filter((t: any) => !t.kapanis && t.durum !== 'iptal'), alinan = new Set(L.map((t: any) => t.sinyal_id).filter(Boolean));
    const gecerlilik = K.kurallar.emir_gecerlilik_saat * SN.SAAT;
    // deno-lint-ignore no-explicit-any
    const sinyaller = (S?.kasa?.sinyaller || []).filter((s: any) => simdi < s.ts + gecerlilik && K.stratejiler[s.strateji]?.aktif !== false).sort((a: any, b: any) => a.ts - b.ts);
    for (const s of sinyaller) {
      const ins = K.enstrumanlar.find((x: { kod: string }) => x.kod === s.kod);
      // deno-lint-ignore no-explicit-any
      if (!ins || alinan.has(s.id) || s.bastirildi || !FR.yeniIslem || aktif.some((t: any) => t.kod === s.kod)) continue;
      const liste = K.kurallar.oto_enstruman; if (Array.isArray(liste) && !liste.includes(s.kod)) { rapor.push(`${s.kod}: otomatik listede değil`); continue; }
      // tetik geçti mi? önce saatlik mumlar, sonra varsa canlı fiyat
      const Xi = XS[s.kod]; let gecti = false;
      if (Xi) for (let i = 0; i < Xi.L; i++) if (Xi.t[i] > s.ts && (s.yon === 1 ? Xi.h[i] >= s.tetik : Xi.l[i] <= s.tetik)) gecti = true;
      const p = gecti ? null : await canliFiyat(s.kod);
      if (p != null && (s.yon === 1 ? p >= s.tetik : p <= s.tetik)) gecti = true;
      if (gecti) { rapor.push(`${s.kod}: tetik geçmiş, emir yok`); continue; }
      const t = SN.emir(s, ins, K, simdi);
      if (!t || Date.parse(t.gecerli_mum) > Date.parse(t.gecerli_son)) continue;
      Object.assign(t, { id: simdi.toString(36) + s.kod, emir_tarih: bugun, canli_kontrol: p != null ? 'ok' : 'yok', canli_not: p != null ? `Otomatik: canlı fiyat ${p}; tetik henüz görülmedi.` : 'Otomatik: son saatlik mumlara göre tetik henüz görülmedi.', otomatik: true, degisti: zaman });
      L.push(t); aktif.push(t); alinan.add(s.id); yaz.set(t.id, t); rapor.push(`${s.kod}: emir verildi`);
    }
    if (yaz.size) await rest('islemler?on_conflict=user_id,id', { method: 'POST', body: JSON.stringify([...yaz.values()].map((v) => ({ user_id: uid, id: (v as { id: string }).id, veri: v, silindi: false, degisti: zaman }))), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    return new Response(`tamam · ${yaz.size} kayıt · ${rapor.join(' · ') || 'yeni emir yok'}`);
  } catch (e) { return new Response('hata: ' + String((e as Error).message || e), { status: 200 }); }
});
