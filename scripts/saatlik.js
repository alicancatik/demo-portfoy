// Saatlik iş (GitHub Actions): Yahoo Finance'ten 1 saatlik mumları çeker, kısa vade sinyallerini tarar,
// her sinyalin "alınsaydı" sonucunu izler (çetele), ana portföy için orta/uzun vade durumunu hesaplar.
// Çıktılar: veri/saatlik.json (uygulama okur), veri/gecmis.json (çetele geçmişi), /tmp/eposta.txt (yeni sinyal varsa).
// Kullanım: node scripts/saatlik.js <veri_klasoru>
const fs = require('fs');
const path = require('path');
const KOK = path.join(__dirname, '..');
global.KD = require(path.join(KOK, 'islem.js'));
const SN = require(path.join(KOK, 'sinyal.js'));

const VERI = process.argv[2] || path.join(KOK, 'veri');
const oku = (f, yedek) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return yedek; } };
const K = oku(path.join(KOK, 'data/kaldirac.json'));
const P = oku(path.join(KOK, 'data/sistem_portfoy.json'));
const VS = oku(path.join(KOK, 'data/vade_sinyal.json'), {});
const A = oku(path.join(KOK, 'data/analiz.json'), {});
const MF = oku(path.join(KOK, 'data/mevduat_faiz.json'), {});
const ONCEKI = oku(path.join(VERI, 'saatlik.json'), null);
const GECMIS = oku(path.join(VERI, 'gecmis.json'), { sinyaller: [], portfoy_pozisyon: {}, portfoy_islemler: [], eposta: [] });
const SIMDI = Date.now();
const UA = 'demo-portfoy/1.0 (+https://github.com/alicancatik/demo-portfoy)';

async function yahoo(sym) {
  for (const host of ['query1', 'query2']) {
    try {
      const r = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=2y&interval=60m`, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), res = j.chart.result[0], q = res.indicators.quote[0];
      const B = [];
      res.timestamp.forEach((t, i) => {
        const ms = t * 1000; if (q.close[i] == null || q.open[i] == null || ms + SN.SAAT > SIMDI) return;
        const b = [Math.floor(ms / SN.SAAT) * SN.SAAT, q.open[i], q.high[i], q.low[i], q.close[i]];
        if (B.length && B[B.length - 1][0] === b[0]) { const p = B[B.length - 1]; p[2] = Math.max(p[2], b[2]); p[3] = Math.min(p[3], b[3]); p[4] = b[4]; } else B.push(b);
      });
      if (B.length > 50) return B;
      throw new Error('az veri');
    } catch (e) { console.log('Uyarı:', sym, host, String(e.message).slice(0, 100)); }
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  return null;
}
const yuvarla = (v) => +Number(v).toPrecision(7);

(async () => {
  const kasa = { enstrumanlar: {}, sinyaller: [] };
  const onceSinyal = new Map(GECMIS.sinyaller.map((s) => [s.id, s]));
  const testVar = GECMIS.sinyaller.some((s) => s.kaynak === 'test');
  const temelEnst = (ins) => (ins.temel ? SN.temelSkor(VS, ins.temel, 'orta') : null);
  const yeniCanli = [];

  for (const ins of K.enstrumanlar) {
    const B = await yahoo(ins.yahoo);
    await new Promise((ok) => setTimeout(ok, 800));
    if (!B) { if (ONCEKI?.kasa?.enstrumanlar?.[ins.kod]) kasa.enstrumanlar[ins.kod] = { ...ONCEKI.kasa.enstrumanlar[ins.kod], eski: true }; continue; }
    const X1 = SN.gosterge(B), B4 = SN.topla(B, SN.DORT, SIMDI), Bd = SN.topla(B, SN.GUN, SIMDI);
    const C = { X1, X4: SN.gosterge(B4), Xd: SN.gosterge(Bd) };
    C.i4 = SN.asof(X1.t, C.X4.t, SN.DORT); C.id = SN.asof(X1.t, C.Xd.t, SN.GUN);
    const sonI = X1.L - 1;
    // İlk çalıştırmada geçmiş test: son 1 yılın bütün sinyalleri (sistemin taban çizgisi; canlı sonuçlardan ayrı tutulur)
    const bas = testVar ? sonI : Math.max(220, X1.L - 24 * 365);
    // Aynı enstrümanda 6 saat içinde ikinci sinyal yok (aynı hareketin tekrarı sayılır)
    let sonSinyal = Math.max(0, ...GECMIS.sinyaller.filter((s) => s.kod === ins.kod).map((s) => s.ts));
    for (let i = bas; i <= sonI; i++) {
      if (X1.t[i] - sonSinyal < K.kurallar.sinyal_arasi_saat * SN.SAAT) continue;
      const sig = SN.tara1s(C, i, ins, K, i === sonI ? temelEnst(ins) : null);
      if (!sig || onceSinyal.has(sig.id)) continue;
      sonSinyal = sig.ts;
      if (sig.kaynak !== 'canli' && i !== sonI) delete sig.gerekce;
      sig.kaynak = i === sonI && testVar ? 'canli' : 'test';
      const h = SN.haberVar(sig, ins, A.takvim, K); if (h) sig.bastirildi = 'haber: ' + h;
      onceSinyal.set(sig.id, sig); GECMIS.sinyaller.push(sig);
      if (sig.kaynak === 'canli') yeniCanli.push(sig);
    }
    // Açık kalan sinyallerin sonucunu güncelle
    for (const s of GECMIS.sinyaller) if (s.kod === ins.kod && (!s.sonuc || s.sonuc.durum === 'bekliyor' || s.sonuc.durum === 'acik')) s.sonuc = SN.sonucBul(s, X1, ins, K);
    // Uygulama için: son 400 mum (emir dolumu ve kapanış işlemek için) ve durum
    kasa.enstrumanlar[ins.kod] = {
      bar: B.slice(-400).map((b) => [b[0] / 1000, yuvarla(b[1]), yuvarla(b[2]), yuvarla(b[3]), yuvarla(b[4])]),
      durum: { son: X1.c[sonI], zaman: SN.iso(X1.t[sonI]), trend4s: SN.trend(C.X4, C.i4[sonI]), gunluk: SN.trend(C.Xd, C.id[sonI], true), adx: X1.adx[sonI], rsi: X1.r[sonI], atr: X1.atr[sonI] },
    };
  }
  // Yeni etiketleri (yuvarlak sayı, carry) eski sinyallere de işle. Not: carry bugünkü faizle hesaplanır, eski sinyallerde yaklaşık.
  const ENS = Object.fromEntries(K.enstrumanlar.map((x) => [x.kod, x]));
  for (const s of GECMIS.sinyaller) {
    const ins = ENS[s.kod]; if (!ins || !s.etiketler) continue;
    if (!s.etiketler.yuvarlak) s.etiketler.yuvarlak = SN.yuvarlakEngel(s.tetik, s.hedef, ins);
    if (!s.etiketler.carry) s.etiketler.carry = SN.carryEtiket(ins, s.yon, K);
  }
  // Geçmişi sınırla: son 400 günlük sinyaller
  GECMIS.sinyaller = GECMIS.sinyaller.filter((s) => s.ts > SIMDI - 400 * SN.GUN);
  // Uygulamaya: son 14 günün canlı sinyalleri
  kasa.sinyaller = GECMIS.sinyaller.filter((s) => s.kaynak === 'canli' && s.ts > SIMDI - 14 * SN.GUN);
  kasa.cetele = { canli: SN.cetele(GECMIS.sinyaller.filter((s) => s.kaynak === 'canli'), K), test: SN.cetele(GECMIS.sinyaller.filter((s) => s.kaynak === 'test'), K) };
  kasa.test_donemi = (() => { const t = GECMIS.sinyaller.filter((s) => s.kaynak === 'test').map((s) => s.ts); return t.length ? [SN.iso(Math.min(...t)), SN.iso(Math.max(...t))] : null; })();

  // ---------- Ana portföy (orta/uzun vade) ----------
  const portfoy = { varliklar: {}, olaylar: [] };
  const mev = SN.mevduatEndeksi(MF, 0.3);
  const kur = await yahoo(P.kur);
  const onceP = ONCEKI?.portfoy?.varliklar || {};
  for (const [v, cfg] of Object.entries(P.varliklar)) {
    const B = v === 'usd' ? kur : await yahoo(cfg.yahoo);
    await new Promise((ok) => setTimeout(ok, 800));
    if (!B || (cfg.usd && !kur)) { if (onceP[v]) portfoy.varliklar[v] = { ...onceP[v], eski: true }; continue; }
    const rel = SN.goreli(B, kur || [], cfg.usd, mev);
    const d = SN.portfoyDurum(v, rel, SIMDI, VS, P);
    portfoy.varliklar[v] = { ad: cfg.ad, ...d };
    // Fırsat alımı (nakit rezerv): koşul değişimleri ve "alınsaydı" pozisyonları
    if (P.firsat && P.firsat.varliklar.includes(v)) {
      const f = SN.firsatDurum(v, B, SIMDI, VS, P.firsat, v === 'btc' || v === 'eth');
      portfoy.varliklar[v].firsat = f;
      GECMIS.firsat_pozisyon = GECMIS.firsat_pozisyon || {}; GECMIS.firsat_islemler = GECMIS.firsat_islemler || [];
      const fp = GECMIS.firsat_pozisyon[v], of = onceP[v]?.firsat;
      if (f && !fp && f.al) {
        GECMIS.firsat_pozisyon[v] = { varlik: v, acilis: SN.iso(SIMDI), giris: f.son, giris_rel: d.uzun.goreli, neden: f.neden };
        if (of && !of.al) portfoy.olaylar.push({ varlik: v, ufuk: 'firsat', tur: 'al', neden: f.neden });
      } else if (f && fp) {
        const c = SN.firsatCikis(fp.giris, f, d.orta.al || d.uzun.al, P.firsat);
        if (c) {
          GECMIS.firsat_islemler.push({ ...fp, kapanis: SN.iso(SIMDI), cikis: f.son, getiri_pct: +((f.son / fp.giris - 1) * 100).toFixed(2), mevduata_gore_pct: +((d.uzun.goreli / fp.giris_rel - 1) * 100).toFixed(2), sebep: c.sebep, tur: c.tur });
          delete GECMIS.firsat_pozisyon[v];
          portfoy.olaylar.push({ varlik: v, ufuk: 'firsat', tur: c.tur === 'devir' ? 'devir' : 'sat', neden: c.sebep });
        }
      }
    }
    // Koşul değişimleri: e-posta ve "alınsaydı" pozisyonları (çetele)
    for (const u of ['orta', 'uzun']) {
      const k = v + ':' + u, poz = GECMIS.portfoy_pozisyon[k], o = onceP[v]?.[u];
      if (!poz && d[u].al) {
        GECMIS.portfoy_pozisyon[k] = { varlik: v, ufuk: u, acilis: SN.iso(SIMDI), giris: d[u].goreli, neden: d[u].neden };
        if (o && !o.al) portfoy.olaylar.push({ varlik: v, ufuk: u, tur: 'al', neden: d[u].neden });
      } else if (poz && d[u].sat) {
        const getiri = (d[u].goreli / poz.giris - 1) * 100;
        GECMIS.portfoy_islemler.push({ ...poz, kapanis: SN.iso(SIMDI), cikis: d[u].goreli, mevduata_gore_pct: +getiri.toFixed(2), sebep: d[u].bozuk_teknik ? 'teknik bozuldu' : 'temel bozuldu' });
        delete GECMIS.portfoy_pozisyon[k];
        portfoy.olaylar.push({ varlik: v, ufuk: u, tur: 'sat', neden: d[u].neden });
      }
    }
  }
  const pc = (L) => { const n = L.length, k = L.filter((x) => x.mevduata_gore_pct > 0).length; return { n, isabet: n ? Math.round(k / n * 100) : null, ort_pct: n ? +(L.reduce((s, x) => s + x.mevduata_gore_pct, 0) / n).toFixed(2) : null }; };
  const fi = GECMIS.firsat_islemler || [];
  portfoy.firsat_cetele = { n: fi.length, isabet: fi.length ? Math.round(fi.filter((x) => x.mevduata_gore_pct > 0).length / fi.length * 100) : null, ort_pct: fi.length ? +(fi.reduce((s, x) => s + x.mevduata_gore_pct, 0) / fi.length).toFixed(2) : null, acik: Object.values(GECMIS.firsat_pozisyon || {}), kapanan: fi.slice(-20) };
  portfoy.cetele = { genel: pc(GECMIS.portfoy_islemler), orta: pc(GECMIS.portfoy_islemler.filter((x) => x.ufuk === 'orta')), uzun: pc(GECMIS.portfoy_islemler.filter((x) => x.ufuk === 'uzun')), acik: Object.values(GECMIS.portfoy_pozisyon), kapanan: GECMIS.portfoy_islemler.slice(-30) };

  fs.mkdirSync(VERI, { recursive: true });
  fs.writeFileSync(path.join(VERI, 'saatlik.json'), JSON.stringify({ guncelleme: SN.iso(SIMDI), kasa, portfoy }));
  fs.writeFileSync(path.join(VERI, 'gecmis.json'), JSON.stringify(GECMIS));

  // ---------- E-posta ----------
  const insAd = (kod) => K.enstrumanlar.find((x) => x.kod === kod)?.ad || kod;
  const fy = (v, kod) => { const ins = K.enstrumanlar.find((x) => x.kod === kod); return Number(v).toLocaleString('tr-TR', { minimumFractionDigits: ins?.ondalik ?? 2, maximumFractionDigits: ins?.ondalik ?? 2 }); };
  const trSaat = (ms) => new Date(ms).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  const gonder = yeniCanli.filter((s) => !s.bastirildi && !GECMIS.eposta.includes(s.id));
  const satirlar = [];
  for (const s of gonder) {
    satirlar.push(`${insAd(s.kod)} · ${s.yon === 1 ? 'AL (buy stop)' : 'SAT (sell stop)'} · ${K.stratejiler[s.strateji].ad}`,
      `  Tetik ${fy(s.tetik, s.kod)} · Stop ${fy(s.stop, s.kod)} · Hedef ${fy(s.hedef, s.kod)}`,
      `  Emir ${trSaat(s.ts + K.kurallar.emir_gecerlilik_saat * SN.SAAT + SN.SAAT)}'e kadar verilebilir.`,
      `  Neden: ${s.gerekce}`, '');
    GECMIS.eposta.push(s.id);
  }
  for (const o of portfoy.olaylar) satirlar.push(`Ana portföy · ${P.varliklar[o.varlik].ad} · ${o.ufuk === 'orta' ? 'orta vade' : o.ufuk === 'uzun' ? 'uzun vade' : 'fırsat alımı (nakit rezerv)'} · ${o.tur === 'al' ? 'ALIM koşulu oluştu' : o.tur === 'devir' ? 'trend sistemine DEVİR' : 'SATIŞ koşulu oluştu'}`, `  ${o.neden}`, '');
  GECMIS.eposta = GECMIS.eposta.slice(-500);
  fs.writeFileSync(path.join(VERI, 'gecmis.json'), JSON.stringify(GECMIS));
  if (satirlar.length) {
    const konu = gonder.length ? `${gonder.length} yeni sinyal: ` + gonder.map((s) => `${insAd(s.kod)} ${s.yon === 1 ? 'al' : 'sat'}`).join(', ') : 'Ana portföyde sistem önerisi';
    fs.writeFileSync('/tmp/eposta.txt', konu + '\n' + satirlar.join('\n') + '\nUygulamada tek tuşla emir ver: https://alicancatik.github.io/demo-portfoy/#islem\n\nSanal işlemdir; yatırım tavsiyesi değildir.\n');
  }
  const t = GECMIS.sinyaller.filter((s) => s.kaynak === 'test').length, c = GECMIS.sinyaller.filter((s) => s.kaynak === 'canli').length;
  console.log(`Tamam: ${Object.keys(kasa.enstrumanlar).length} enstrüman, ${Object.keys(portfoy.varliklar).length} varlık, ${t} test + ${c} canlı sinyal, ${gonder.length} e-posta sinyali, ${portfoy.olaylar.length} portföy olayı.`);
})().catch((e) => { console.error(e); process.exit(1); });
