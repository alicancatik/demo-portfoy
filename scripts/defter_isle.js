// Haftalık rapor için: kaldıraçlı işlem defterini saatlik mumlarla işler (emir dolumları ve kural kapanışları),
// uygulamanın kullandığı aynı fonksiyonla (KD.isle). Uygulama hiç açılmamış olsa da rapor güncel defterle hesaplanır.
// Kullanım: node scripts/defter_isle.js /tmp/kd.json /tmp/saatlik.json > /tmp/kd_islenmis.json
const fs = require('fs');
const path = require('path');
global.KD = require(path.join(__dirname, '..', 'islem.js'));
const SN = require(path.join(__dirname, '..', 'sinyal.js'));
const K = require(path.join(__dirname, '..', 'data', 'kaldirac.json'));

const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8') || '[]');
const S = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : null;
const XS = {};
for (const ins of K.enstrumanlar) {
  const v = S?.kasa?.enstrumanlar?.[ins.kod];
  if (v?.bar?.length > 30) XS[ins.kod] = SN.gosterge(v.bar.map((b) => [b[0] * 1000, b[1], b[2], b[3], b[4]]));
}
const degisen = KD.isle(L, XS, K, new Date().toISOString());
process.stderr.write(`defter_isle: ${L.length} kayıt, ${degisen.length} kayıt güncellendi\n`);
process.stdout.write(JSON.stringify(L));
