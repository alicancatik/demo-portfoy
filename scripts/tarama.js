// Haftalık rapor için: kaldıraçlı işlemler taramasını son kapanan mumlarla çalıştırır, JSON yazdırır.
const path = require('path');
const KD = require(path.join(__dirname, '..', 'islem.js'));
const O = require(path.join(__dirname, '..', 'data', 'ohlc.json'));
const K = require(path.join(__dirname, '..', 'data', 'kaldirac.json'));
const out = K.enstrumanlar.map((ins) => {
  const s = O.enstrumanlar[ins.kod];
  if (!s || !s.bar.length) return { ad: ins.ad, durum: 'veri yok' };
  const X = KD.hesapla(s), t = KD.tara(X, K);
  return { ad: ins.ad, tarih: t.tarih, rejim: t.rejim, adx: t.adx && Math.round(t.adx), durum: t.durum, sinyal: t.sinyal ? { strateji: t.sinyal.strateji, yon: t.sinyal.yon === 1 ? 'al' : 'sat' } : null };
});
console.log(JSON.stringify(out));
