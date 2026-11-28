'use strict';
// Giriş kapısı: e-posta + şifre, ardından e-postaya gelen kod. Kişisel veriler (defterler, raporlar)
// yalnızca iki adımı tamamlanmış oturumlara açılır; kural veritabanında (RLS) uygulanır.
(() => {
  const SB_URL = 'https://kwnbqivkkdnsbgxnwylv.supabase.co', SB_KEY = 'sb_publishable_udSb1h21vAED71clTUG_Lw_RfnhKqeB';
  const KISISEL = ['kaldirac_defter_v1', 'portfoy_defter_v1', 'td_key', 'td_son', 'bulut_kuyruk'];
  const $g = (s) => document.querySelector(s);
  let sb = null;

  function cihazAdi() {
    const u = navigator.userAgent;
    const os = /iPad/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Diğer';
    const tar = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Tarayıcı';
    const app = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    return `${os} · ${app ? 'ana ekran uygulaması' : tar}`;
  }
  const kutuGoster = (ad) => { ['#g-giris', '#g-kod', '#g-kayit', '#g-tamam'].forEach((s) => { $g(s).hidden = s !== '#g-' + ad; }); mesaj(''); };
  const mesaj = (m, kotu) => { const n = $g('#g-mesaj'); n.textContent = m; n.classList.toggle('bad', !!kotu); };
  const mesajCevir = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-posta veya şifre hatalı.';
    if (/Email not confirmed/i.test(m)) return 'E-posta henüz onaylanmadı: gelen kutundaki onay bağlantısına bas.';
    if (/expired|invalid/i.test(m) && /token|otp/i.test(m)) return 'Kod hatalı veya süresi dolmuş. Yeni kod iste.';
    if (/rate limit|too many/i.test(m)) return 'Çok sık denendi; birkaç dakika sonra tekrar dene.';
    if (/Signups not allowed|not allowed/i.test(m)) return 'Bu e-postayla hesap yok.';
    return m;
  };
  function kilitle() { document.body.classList.add('kilitli'); $g('#giris-kapisi').hidden = false; }
  function ac(session) {
    window.OTURUM = session; document.body.classList.remove('kilitli'); $g('#giris-kapisi').hidden = true;
    window.dispatchEvent(new CustomEvent('oturum-hazir', { detail: session }));
  }
  function kisiselTemizle() { KISISEL.forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* yok */ } }); }

  async function kutuphane() {
    if (sb) return sb;
    await new Promise((ok, hata) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'; s.onload = ok; s.onerror = () => hata(new Error('Bağlantı kurulamadı. İnternetini kontrol et.')); document.head.append(s); });
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'portfoy_oturum', detectSessionInUrl: true } });
    return sb;
  }
  window.SBhazir = kutuphane();

  async function onayliMi() { const { data, error } = await sb.rpc('iki_adim'); return !error && data === true; }

  const ONAY_ANAHTAR = 'bekleyen_onay';
  let yoklama = null;
  async function baslat() {
    kilitle();
    try { await window.SBhazir; } catch (e) { mesaj(e.message, true); return; }
    const url = new URL(location.href), istek = url.searchParams.get('onay');
    const { data } = await sb.auth.getSession();
    const s = data.session;
    // E-postadaki onay bağlantısıyla gelindi
    if (istek) {
      history.replaceState(null, '', location.pathname + location.hash);
      if (!s) { kutuGoster('giris'); return mesaj('Onay bağlantısı açılamadı veya süresi doldu; şifreyle baştan gir.', true); }
      const ayni = localStorage.getItem(ONAY_ANAHTAR) === istek;
      const r = await sb.rpc('onay_ver', { istek, bu_oturum: ayni });
      localStorage.removeItem(ONAY_ANAHTAR);
      if (r.error) { await sb.auth.signOut({ scope: 'local' }); kutuGoster('giris'); return mesaj(/süresi doldu|bulunamadı/.test(r.error.message) ? 'Onay bağlantısının süresi dolmuş; şifreyle baştan gir.' : mesajCevir(r.error), true); }
      if (ayni) return ac((await sb.auth.getSession()).data.session);
      await sb.auth.signOut({ scope: 'local' });
      kutuGoster('tamam'); return;
    }
    if (s) {
      if (await onayliMi()) return ac(s);
      const bek = localStorage.getItem(ONAY_ANAHTAR);
      if (bek && JSON.stringify(s.user?.amr || []).includes('password')) { kutuGoster('kod'); $g('#g-kod-bilgi').textContent = 'Onay bekleniyor. E-postadaki bağlantıya bas.'; return bekle(s); }
      await sb.auth.signOut({ scope: 'local' });
    }
    kutuGoster('giris');
  }
  function bekle(session) {
    clearInterval(yoklama);
    yoklama = setInterval(async () => { if (await onayliMi()) { clearInterval(yoklama); localStorage.removeItem(ONAY_ANAHTAR); ac(session); } }, 3000);
  }

  // 1. adım şifre; 2. adım e-postaya gelen 6 haneli kod
  let bekleyenEposta = '', bekleyenIstek = '';
  async function sifreAdimi() {
    const email = $g('#g-email').value.trim().toLowerCase(), sifre = $g('#g-sifre').value;
    if (!email || !sifre) return mesaj('E-posta ve şifreyi yaz.', true);
    mesaj('Kontrol ediliyor…');
    const r1 = await sb.auth.signInWithPassword({ email, password: sifre });
    if (r1.error) return mesaj(mesajCevir(r1.error), true);
    const r2 = await sb.rpc('onay_iste', { cihaz: cihazAdi() });
    await sb.auth.signOut({ scope: 'local' });
    if (r2.error) return mesaj(mesajCevir(r2.error), true);
    const r3 = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (r3.error) return mesaj(mesajCevir(r3.error), true);
    bekleyenEposta = email; bekleyenIstek = r2.data; $g('#g-sifre').value = '';
    kutuGoster('kod'); $g('#g-kod-bilgi').textContent = `${email} adresine 6 haneli bir kod gönderildi. 15 dakika içinde gir.`; $g('#g-kodu').focus();
  }
  async function kodAdimi() {
    const token = $g('#g-kodu').value.replace(/\D/g, '');
    if (token.length < 6) return mesaj('E-postadaki 6 haneli kodu yaz.', true);
    mesaj('Doğrulanıyor…');
    const r1 = await sb.auth.verifyOtp({ email: bekleyenEposta, token, type: 'email' });
    if (r1.error) return mesaj(mesajCevir(r1.error), true);
    const r2 = await sb.rpc('onay_ver', { istek: bekleyenIstek, bu_oturum: true });
    if (r2.error) { await sb.auth.signOut({ scope: 'local' }); kutuGoster('giris'); return mesaj(/süresi doldu|bulunamadı/.test(r2.error.message) ? 'Süre doldu; şifreyle baştan gir.' : mesajCevir(r2.error), true); }
    $g('#g-kodu').value = ''; ac(r1.data.session);
  }
  async function kayit() {
    const email = $g('#k-email').value.trim().toLowerCase(), s1 = $g('#k-sifre').value, s2 = $g('#k-sifre2').value;
    if (!email || s1.length < 10) return mesaj('Şifre en az 10 karakter olmalı.', true);
    if (s1 !== s2) return mesaj('Şifreler aynı değil.', true);
    mesaj('Hesap açılıyor…');
    const r = await sb.auth.signUp({ email, password: s1, options: { emailRedirectTo: location.origin + location.pathname } });
    if (r.error) return mesaj(mesajCevir(r.error), true);
    if (r.data.session) await sb.auth.signOut({ scope: 'local' });
    $g('#k-sifre').value = $g('#k-sifre2').value = '';
    kutuGoster('giris'); $g('#g-email').value = email;
    mesaj('Onay e-postası gönderildi. Bağlantıya bastıktan sonra buraya dönüp e-posta ve şifrenle giriş yap.');
  }

  // Cihazlar (Ayarlar → Güvenlik)
  const zaman = (t) => (t ? new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  async function cihazlariCiz() {
    const kutu = $g('#cihazlar'); if (!kutu || !window.OTURUM) return;
    const { data, error } = await sb.rpc('oturumlarim');
    kutu.replaceChildren();
    if (error) { kutu.textContent = 'Liste alınamadı: ' + error.message; return; }
    for (const s of data) {
      const r = document.createElement('div'); r.className = 'cihaz';
      const sol = document.createElement('div');
      const b = document.createElement('b'); b.textContent = (s.cihaz || 'Bilinmeyen cihaz') + (s.bu_cihaz ? ' · bu cihaz' : ''); sol.append(b);
      const k = document.createElement('span'); k.className = 'small muted'; k.textContent = `Son kullanım ${zaman(s.son_kullanim)} · açılış ${zaman(s.acilis)}${s.ip ? ' · IP ' + s.ip : ''}${s.onayli ? '' : ' · onaysız (veriye erişemez)'}`; sol.append(k);
      r.append(sol);
      if (!s.bu_cihaz) { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn sm'; x.textContent = 'Kapat'; x.onclick = async () => { x.disabled = true; await sb.rpc('oturum_kapat', { sid: s.id }); cihazlariCiz(); }; r.append(x); }
      kutu.append(r);
    }
  }
  async function digerleriniKapat() { await sb.auth.signOut({ scope: 'others' }); cihazlariCiz(); }
  async function cikis() { await sb.auth.signOut({ scope: 'local' }); kisiselTemizle(); window.OTURUM = null; location.reload(); }
  window.cihazlariCiz = cihazlariCiz;

  // Oturum başka cihazdan kapatıldıysa: veriyi temizle, kapıya dön
  // Oturum denetimi: yalnızca sunucu açıkça "oturum yok" veya "onaysız" derse çıkış yapılır.
  // İnternet yoksa veya istek hata verirse hiçbir şey yapılmaz (metroda, asansörde oturum düşmez).
  async function denetle() {
    if (!window.OTURUM || !sb || !navigator.onLine) return;
    try {
      const { data: s, error: e1 } = await sb.auth.getSession(); if (e1) return;
      let onayli = false;
      if (s.session) { const { data, error } = await sb.rpc('iki_adim'); if (error) return; onayli = data === true; }
      if (onayli) return;
      try { if (s.session && window.kuyrukGonder) await window.kuyrukGonder(); } catch (e) { /* yok */ }
      await sb.auth.signOut({ scope: 'local' }); kisiselTemizle(); window.OTURUM = null; location.reload();
    } catch (e) { /* ağ hatası: bekle */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') denetle(); });
  setInterval(denetle, 10 * 60 * 1000);

  document.addEventListener('DOMContentLoaded', () => {
    $g('#g-devam').onclick = sifreAdimi; $g('#g-sifre').addEventListener('keydown', (e) => { if (e.key === 'Enter') sifreAdimi(); });
    $g('#g-dogrula').onclick = kodAdimi; $g('#g-kodu').addEventListener('keydown', (e) => { if (e.key === 'Enter') kodAdimi(); });
    $g('#g-tekrar').onclick = async () => { kutuGoster('giris'); $g('#g-email').value = bekleyenEposta; mesaj('Güvenlik için şifreni tekrar gir; yeni kod gönderilecek.'); };
    $g('#g-kayit-ac').onclick = () => kutuGoster('kayit'); $g('#g-kayit-geri').onclick = () => kutuGoster('giris');
    $g('#k-olustur').onclick = kayit;
    $g('#cihaz-yenile').onclick = cihazlariCiz; $g('#cihaz-digerleri').onclick = digerleriniKapat; $g('#cikis-yap').onclick = cikis;
    baslat();
  });
})();
