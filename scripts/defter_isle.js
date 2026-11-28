// Haftalık rapor için: kaldıraçlı işlem defterini son mumlarla işler (emir dolumları ve kural kapanışları),
// uygulamanın kullandığı aynı fonksiyonla (KD.isle). Uygulama hiç açılmamış olsa da rapor güncel defterle hesaplanır.
// Kullanım: node scripts/defter_isle.js /tmp/kd.json > /tmp/kd_islenmis.json
const fs = require('fs');
const path = require('path');
const KD = require(path.join(__dirname, '..', 'islem.js'));
const O = require(path.join(__dirname, '..', 'data', 'ohlc.json'));
const K = require(path.join(__dirname, '..', 'data', 'kaldirac.json'));

const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8') || '[]');
const XS = {};
for (const ins of K.enstrumanlar) {
  const s = O.enstrumanlar[ins.kod];
  if (s && s.bar && s.bar.length) XS[ins.kod] = KD.hesapla(s);
}
const degisen = KD.isle(L, XS, K, new Date().toISOString());
process.stderr.write(`defter_isle: ${L.length} kayıt, ${degisen.length} kayıt güncellendi\n`);
process.stdout.write(JSON.stringify(L));
