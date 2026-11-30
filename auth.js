'use strict';
// Giriş kapısı: e-posta + şifre, ardından e-postaya gelen kod. Kişisel veriler (defterler, raporlar)
// yalnızca iki adımı tamamlanmış oturumlara açılır; kural veritabanında (RLS) uygulanır.
(() => {
  const SB_URL = 'https://kwnbqivkkdnsbgxnwylv.supabase.co', SB_KEY = 'sb_publishable_udSb1h21vAED71clTUG_Lw_RfnhKqeB';
  const KISISEL = ['kaldirac_defter_v1', 'portfoy_defter_v1', 'td_key', 'td_son', 'bulut_kuyruk', 'uygulama_pin', 'pin_hata', 'faceid'];
  const $g = (s) => document.querySelector(s);
  let sb = null;

  function cihazAdi() {
    const u = navigator.userAgent;
    const os = /iPad/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Diğer';
    const tar = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Tarayıcı';
    const app = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    return `${os} · ${app ? 'ana ekran uygulaması' : tar}`;
  }
  const kutuGoster = (ad) => { ['#g-giris', '#g-kod', '#g-kayit', '#g-tamam', '#g-pin'].forEach((s) => { $g(s).hidden = s !== '#g-' + ad; }); $g('#giris-kapisi').classList.toggle('pin-modu', ad === 'pin'); mesaj(''); };
  const mesaj = (m, kotu) => { const n = $g(pinAcik ? '#pin-mesaj' : '#g-mesaj'); if (pinAcik) $g('#g-mesaj').textContent = ''; n.textContent = m; n.classList.toggle('bad', !!kotu); };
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
    window.OTURUM = session;
    window.dispatchEvent(new CustomEvent('oturum-hazir', { detail: session }));
    pinIste(); // içerik PIN girilene kadar kapalı kalır
  }
  function goster() { document.body.classList.remove('kilitli'); $g('#giris-kapisi').hidden = true; }

  // ---------- Uygulama PIN'i (6 hane, yalnızca bu cihazda; PBKDF2 ile saklanır) ----------
  const PIN_ANAHTAR = 'uygulama_pin', PIN_HATA = 'pin_hata', PIN_SURE = 2 * 60 * 1000, PIN_DENEME = 5;
  const b64 = (u8) => btoa(String.fromCharCode(...u8)), b64c = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function pinOzet(pin, tuz) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: tuz, iterations: 150000 }, k, 256)));
  }
  const pinKayit = () => { try { return JSON.parse(localStorage.getItem(PIN_ANAHTAR) || 'null'); } catch (e) { return null; } };
  let pinGirdi = '', pinMod = 'gir', pinIlk = '', pinAcik = false, pinGizlendi = 0;
  function pinNokta() { $g('#pin-noktalar').querySelectorAll('i').forEach((n, i) => { n.classList.toggle('dolu', i < pinGirdi.length); n.classList.toggle('aktif', i === pinGirdi.length); }); }
  function pinSalla() { const k = $g('#pin-noktalar'); k.classList.remove('salla'); void k.offsetWidth; k.classList.add('salla'); try { navigator.vibrate?.(120); } catch (e) { /* yok */ } }
  function pinBaslik() {
    $g('#pin-baslik').textContent = { gir: "PIN'ini gir", yeni: "Yeni 6 haneli PIN belirle", tekrar: "PIN'i tekrar gir", eski: "Mevcut PIN'ini gir" }[pinMod];
    $g('#pin-unuttum').hidden = pinMod === 'yeni' || pinMod === 'tekrar';
    const fc = pinMod === 'gir' && !!faceKayit(); $g('#pin-face').hidden = !fc; $g('#pin-bos').hidden = fc;
  }
  function pinKimlik() {
    const e = window.OTURUM?.user?.email || ''; const ad = e.split('@')[0].replace(/[._-]+/g, ' ').trim();
    $g('#pin-ad').textContent = e ? e : ''; $g('#pin-avatar').textContent = (ad[0] || 'D').toLocaleUpperCase('tr-TR');
  }
  function pinKapat() { $g('#giris-kapisi').classList.remove('pin-modu'); }
  function pinIste(mod) {
    pinMod = mod || (pinKayit() ? 'gir' : 'yeni'); pinGirdi = ''; pinIlk = ''; pinAcik = true;
    document.body.classList.add('kilitli'); $g('#giris-kapisi').hidden = false; $g('#giris-kapisi').classList.add('pin-modu'); kutuGoster('pin'); pinKimlik(); pinBaslik(); pinNokta();
    if (pinMod === 'gir' && faceKayit() && document.visibilityState === 'visible') setTimeout(() => faceAc(true), 350);
    if (pinMod === 'yeni') mesaj("Uygulamayı açarken kullanacağın 6 haneli PIN'i belirle. Banka uygulamaları gibi: şifre ve e-posta kodu yalnızca ilk girişte ve PIN unutulursa istenir.");
  }
  async function pinTamam() {
    const pin = pinGirdi; pinGirdi = ''; pinNokta();
    if (pinMod === 'yeni') {
      if (/^(\d)\1{5}$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) { pinSalla(); mesaj('Çok kolay bir PIN: tekrar eden ya da sıralı rakam kullanma.', true); return; }
      pinIlk = pin; pinMod = 'tekrar'; pinBaslik(); mesaj(''); return;
    }
    if (pinMod === 'tekrar') {
      if (pin !== pinIlk) { pinSalla(); pinMod = 'yeni'; pinBaslik(); mesaj('PIN\'ler eşleşmedi, baştan belirle.', true); return; }
      const tuz = crypto.getRandomValues(new Uint8Array(16));
      localStorage.setItem(PIN_ANAHTAR, JSON.stringify({ tuz: b64(tuz), ozet: await pinOzet(pin, tuz) })); localStorage.removeItem(PIN_HATA);
      mesaj(''); pinAcik = false; pinKapat(); goster(); return;
    }
    const k = pinKayit(); if (!k) { pinIste('yeni'); return; }
    const dogru = (await pinOzet(pin, b64c(k.tuz))) === k.ozet;
    if (dogru) {
      localStorage.removeItem(PIN_HATA); mesaj('');
      if (pinMod === 'eski') { pinMod = 'yeni'; pinBaslik(); return; }
      pinAcik = false; pinKapat(); goster(); return;
    }
    pinSalla(); const n = (+localStorage.getItem(PIN_HATA) || 0) + 1; localStorage.setItem(PIN_HATA, String(n));
    if (n >= PIN_DENEME) { mesaj('5 yanlış deneme: güvenlik için oturum kapatılıyor.', true); setTimeout(() => cikis(), 1200); return; }
    mesaj(`Yanlış PIN. ${PIN_DENEME - n} deneme hakkın kaldı.`, true);
  }
  function pinTus(t) {
    if (!pinAcik) return;
    if (t === '⌫' || t === 'sil') { pinGirdi = pinGirdi.slice(0, -1); pinNokta(); return; }
    if (!/^\d$/.test(t) || pinGirdi.length >= 6) return;
    pinGirdi += t; pinNokta(); if (pinGirdi.length === 6) setTimeout(pinTamam, 120);
  }
  $g('#pin-tus').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) pinTus(b.dataset.k); });
  document.addEventListener('keydown', (e) => { if (!pinAcik) return; if (/^\d$/.test(e.key)) pinTus(e.key); else if (e.key === 'Backspace') pinTus('⌫'); });
  $g('#pin-unuttum').onclick = () => { const b = $g('#pin-unuttum'); if (!b.dataset.emin) { b.dataset.emin = '1'; b.textContent = 'Oturum kapanacak, şifre + e-posta koduyla gireceksin. Emin misin? Tekrar bas'; return; } pinAcik = false; pinKapat(); cikis(); };
  const ayarKapat = () => { if (typeof window.ayarAc === 'function') window.ayarAc(false); else { const a = document.querySelector('#ayarlar'); if (a) a.hidden = true; document.body.style.overflow = ''; } };
  document.querySelector('#pin-degistir')?.addEventListener('click', () => { ayarKapat(); pinIste(pinKayit() ? 'eski' : 'yeni'); });
  document.querySelector('#pin-kilitle')?.addEventListener('click', () => { ayarKapat(); pinIste('gir'); });
  // ---------- Face ID / Touch ID (WebAuthn, cihazın biyometrisi). İmza uygulama içinde açık anahtarla doğrulanır. ----------
  const FACE = 'faceid';
  const b64u = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64uc = (s) => b64c(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const faceKayit = () => { try { return JSON.parse(localStorage.getItem(FACE) || 'null'); } catch (e) { return null; } };
  const faceVar = async () => { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } };
  function derHam(der) { // ECDSA imzası: DER → r||s (64 bayt)
    let i = 2; const parca = () => { i++; let n = der[i++]; let v = der.slice(i, i + n); i += n; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
    if (der[1] & 0x80) i += der[1] & 0x7f; const r = parca(), s2 = parca(); const out = new Uint8Array(64); out.set(r); out.set(s2, 32); return out;
  }
  async function faceKur() {
    const ch = crypto.getRandomValues(new Uint8Array(32));
    const c = await navigator.credentials.create({ publicKey: { rp: { name: 'Demo Portföy', id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: window.OTURUM?.user?.email || 'demo', displayName: 'Demo Portföy' }, challenge: ch, pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, attestation: 'none', timeout: 60000 } });
    const pub = c.response.getPublicKey ? c.response.getPublicKey() : null;
    if (!pub || (c.response.getPublicKeyAlgorithm && c.response.getPublicKeyAlgorithm() !== -7)) throw new Error('Bu cihaz desteklenmiyor');
    localStorage.setItem(FACE, JSON.stringify({ id: b64u(new Uint8Array(c.rawId)), pub: b64(new Uint8Array(pub)) }));
  }
  async function faceDogrula() {
    const k = faceKayit(); if (!k) return false;
    const ch = crypto.getRandomValues(new Uint8Array(32));
    const a = await navigator.credentials.get({ publicKey: { challenge: ch, rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: b64uc(k.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    const r = a.response, cd = JSON.parse(new TextDecoder().decode(r.clientDataJSON)), ad = new Uint8Array(r.authenticatorData);
    if (cd.type !== 'webauthn.get' || cd.challenge !== b64u(ch) || cd.origin !== location.origin) return false;
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
    if (rpHash.some((x, i) => x !== ad[i]) || !(ad[32] & 0x04)) return false; // alan adı ve biyometrik doğrulama bayrağı
    const ozet = new Uint8Array(await crypto.subtle.digest('SHA-256', r.clientDataJSON)), veri = new Uint8Array(ad.length + 32); veri.set(ad); veri.set(ozet, ad.length);
    const key = await crypto.subtle.importKey('spki', b64c(k.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derHam(new Uint8Array(r.signature)), veri);
  }
  let faceSuruyor = false;
  async function faceAc(otomatik) {
    if (faceSuruyor || !pinAcik) return; faceSuruyor = true;
    try { if (await faceDogrula()) { localStorage.removeItem(PIN_HATA); mesaj(''); pinAcik = false; pinKapat(); goster(); } else mesaj('Face ID doğrulanamadı; PIN ile gir.', true); }
    catch (e) {
      // Otomatik denemede tarayıcı dokunuş isteyebilir: o zaman sessizce düğmeye bırak.
      if (!otomatik) mesaj(e.name === 'NotAllowedError' ? 'Face ID iptal edildi ya da tanınmadı; PIN ile gir.' : 'Face ID kullanılamadı (' + (e.message || e.name) + '); PIN ile gir.', true);
    } finally { faceSuruyor = false; }
  }
  $g('#pin-face').onclick = () => faceAc(false);
  async function faceAyar() {
    const b = document.querySelector('#face-ac'), d = document.querySelector('#face-durum'); if (!b) return;
    if (!(await faceVar())) { b.hidden = true; d.textContent = 'Bu cihazda Face ID / Touch ID kullanılamıyor.'; return; }
    b.hidden = false; const var_ = !!faceKayit();
    b.textContent = var_ ? "Face ID'yi kapat" : 'Face ID ile açmayı etkinleştir';
    d.textContent = var_ ? 'Kilit ekranında "Face ID ile aç" düğmesi çıkar; PIN her zaman yedek olarak çalışır.' : '';
  }
  document.querySelector('#face-ac')?.addEventListener('click', async () => {
    const d = document.querySelector('#face-durum');
    if (faceKayit()) { localStorage.removeItem(FACE); faceAyar(); return; }
    try { await faceKur(); await faceAyar(); d.textContent = 'Face ID etkin. Bir dahaki kilitte "Face ID ile aç"a bas.'; }
    catch (e) { d.textContent = e.name === 'NotAllowedError' ? 'İptal edildi.' : 'Etkinleştirilemedi: ' + (e.message || e.name); }
  });
  window.faceAyar = faceAyar;
  // Arka planda 2 dakikadan uzun kalınca tekrar kilitle
  document.addEventListener('visibilitychange', () => {
    if (!window.OTURUM) return;
    if (document.visibilityState === 'hidden') pinGizlendi = Date.now();
    else if (pinGizlendi && Date.now() - pinGizlendi > PIN_SURE && !pinAcik && pinKayit()) pinIste('gir');
  });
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
