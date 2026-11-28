"""Kaldıraçlı işlemler için günlük OHLC verisi: Alpha Vantage'dan alır, data/ohlc.json'a yazar.

- Forex (6 parite) ve Bitcoin tam geçmişle gelir.
- Endeksler ve altın için ücretsiz anahtarda endeks verisi yok; ETF muadilleri kullanılır
  (S&P 500 → SPY, Nasdaq 100 → QQQ, DAX → EWG, altın → GLD). Ücretsiz günlük seri son 100 günü verir,
  bu yüzden her gün dosyadaki geçmişle birleştirilip biriktirilir. 200 günlük ortalama için haftalık
  kapanışlar da tutulur (40 hafta ≈ 200 gün).
- Henüz kapanmamış mum (bugünün tarihi) atılır; tarayıcı yalnızca tamamlanmış mumlarla çalışır.
Günde 13 istek yapar; fiyat betiğiyle birlikte toplam 19 (ücretsiz sınır 25).
"""
import csv, datetime as dt, io, json, os, sys, time, urllib.parse, urllib.request

KEY = os.environ.get("ALPHAVANTAGE_API_KEY", "").strip()
KOK = os.path.join(os.path.dirname(__file__), "..", "data")
PATH = os.path.join(KOK, "ohlc.json")
if not KEY:
    print("ALPHAVANTAGE_API_KEY tanımlı değil; OHLC güncellemesi atlandı.")
    sys.exit(0)

GUNLUK = {
    "EURUSD": {"function": "FX_DAILY", "from_symbol": "EUR", "to_symbol": "USD", "outputsize": "full"},
    "GBPUSD": {"function": "FX_DAILY", "from_symbol": "GBP", "to_symbol": "USD", "outputsize": "full"},
    "USDJPY": {"function": "FX_DAILY", "from_symbol": "USD", "to_symbol": "JPY", "outputsize": "full"},
    "AUDUSD": {"function": "FX_DAILY", "from_symbol": "AUD", "to_symbol": "USD", "outputsize": "full"},
    "USDCAD": {"function": "FX_DAILY", "from_symbol": "USD", "to_symbol": "CAD", "outputsize": "full"},
    "EURGBP": {"function": "FX_DAILY", "from_symbol": "EUR", "to_symbol": "GBP", "outputsize": "full"},
    "GLD": {"function": "TIME_SERIES_DAILY", "symbol": "GLD"},
    "SPY": {"function": "TIME_SERIES_DAILY", "symbol": "SPY"},
    "QQQ": {"function": "TIME_SERIES_DAILY", "symbol": "QQQ"},
    "EWG": {"function": "TIME_SERIES_DAILY", "symbol": "EWG"},
    "BTC": {"function": "DIGITAL_CURRENCY_DAILY", "symbol": "BTC", "market": "USD"},
}
HAFTALIK = {"GLD": "GLD", "EWG": "EWG"}  # SPY ve QQQ haftalıkları fiyatlar.json'dan gelir
TUT_GUN, TUT_HAFTA = 420, 80


def get(params):
    params = {**params, "apikey": KEY, "datatype": "csv"}
    url = "https://www.alphavantage.co/query?" + urllib.parse.urlencode(params)
    for deneme in range(2):
        try:
            with urllib.request.urlopen(url, timeout=90) as r:
                text = r.read().decode("utf-8")
        except Exception as e:  # ağ hatası: bu enstrümanı atla, eski veri kalır
            print("Ağ hatası:", params.get("symbol") or params.get("from_symbol"), e)
            return []
        if text.lstrip().startswith("{"):
            print("Uyarı:", params.get("function"), params.get("symbol") or params.get("from_symbol"), text[:160].replace("\n", " "))
            if "per day" in text or "25 requests" in text:
                return []  # günlük sınır doldu; tekrar denemek boşuna
            time.sleep(65)
            continue
        time.sleep(2)
        return list(csv.DictReader(io.StringIO(text)))
    return []


def yuvarla(v):
    return float(f"{v:.6g}")


bugun = dt.datetime.utcnow().date().isoformat()
eski = {}
if os.path.exists(PATH):
    try:
        eski = json.load(open(PATH, encoding="utf-8")).get("enstrumanlar", {})
    except Exception:
        eski = {}

out = {}
for ad, params in GUNLUK.items():
    bars = {b[0]: b for b in eski.get(ad, {}).get("bar", [])}
    rows = get(params)
    yeni = 0
    for r in rows:
        try:
            d = r["timestamp"]
            b = [d] + [yuvarla(float(r[k])) for k in ("open", "high", "low", "close")]
        except (KeyError, ValueError):
            continue
        if d >= bugun:
            continue
        bars[d] = b
        yeni += 1
    seri = sorted(bars.values())[-TUT_GUN:]
    out[ad] = {"bar": seri, "hafta": eski.get(ad, {}).get("hafta", [])}
    print(f"{ad}: {len(seri)} mum (bu çalıştırmada {yeni} satır)", seri[-1][0] if seri else "-")

for ad, sym in HAFTALIK.items():
    rows = get({"function": "TIME_SERIES_WEEKLY", "symbol": sym})
    h = {x[0]: x for x in out[ad]["hafta"]}
    for r in rows:
        try:
            h[r["timestamp"]] = [r["timestamp"], yuvarla(float(r["close"]))]
        except (KeyError, ValueError):
            pass
    out[ad]["hafta"] = sorted(h.values())[-TUT_HAFTA:]

fiyat = json.load(open(os.path.join(KOK, "fiyatlar.json"), encoding="utf-8"))
for ad, k in (("SPY", "spy"), ("QQQ", "qqq")):
    out[ad]["hafta"] = [[r["tarih"], r[k]] for r in sorted(fiyat, key=lambda r: r["tarih"])
                        if dt.date.fromisoformat(r["tarih"]).weekday() == 4][-TUT_HAFTA:]

if not any(v["bar"] for v in out.values()):
    print("Hiç veri yok; dosya yazılmadı.")
    sys.exit(0)
json.dump({"guncelleme": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"), "enstrumanlar": out},
          open(PATH, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("Yazıldı:", PATH)
