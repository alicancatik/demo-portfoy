"""Günlük fiyat güncellemesi: Alpha Vantage'dan son kapanışları alır, data/fiyatlar.json'a yazar.

Dosya her Cuma için bir satır, en sonda da (Cuma değilse) en güncel kapanış gününün satırını tutar.
Ücretsiz anahtar günde 25 istek ve saniyede 1 istekle sınırlı; bu betik günde 6 istek yapar.
"""
import csv, datetime as dt, io, json, os, sys, time, urllib.parse, urllib.request

KEY = os.environ.get("ALPHAVANTAGE_API_KEY", "").strip()
PATH = os.path.join(os.path.dirname(__file__), "..", "data", "fiyatlar.json")
if not KEY:
    print("ALPHAVANTAGE_API_KEY tanımlı değil; güncelleme atlandı.")
    sys.exit(0)

def get(params):
    params = {**params, "apikey": KEY, "datatype": "csv"}
    url = "https://www.alphavantage.co/query?" + urllib.parse.urlencode(params)
    for deneme in range(2):
        with urllib.request.urlopen(url, timeout=60) as r:
            text = r.read().decode("utf-8")
        if text.lstrip().startswith("{"):  # hata/limit mesajı JSON döner
            print("Uyarı:", params.get("function"), params.get("symbol", ""), text[:200])
            time.sleep(65)
            continue
        rows = list(csv.DictReader(io.StringIO(text)))
        time.sleep(2)
        return rows
    return []

def seri(rows, tarih_kol, deger_kol):
    out = {}
    for r in rows:
        try:
            out[r[tarih_kol]] = float(r[deger_kol])
        except (KeyError, ValueError):
            pass
    return sorted(out.items())

yeni = {
    "usdtry": seri(get({"function": "FX_DAILY", "from_symbol": "USD", "to_symbol": "TRY"}), "timestamp", "close"),
    "spy": seri(get({"function": "TIME_SERIES_DAILY", "symbol": "SPY"}), "timestamp", "close"),
    "qqq": seri(get({"function": "TIME_SERIES_DAILY", "symbol": "QQQ"}), "timestamp", "close"),
    "gold": seri(get({"function": "GOLD_SILVER_HISTORY", "symbol": "GOLD", "interval": "weekly"}), "date", "price"),
    "btc": seri(get({"function": "DIGITAL_CURRENCY_DAILY", "symbol": "BTC", "market": "USD"}), "timestamp", "close"),
    "eth": seri(get({"function": "DIGITAL_CURRENCY_DAILY", "symbol": "ETH", "market": "USD"}), "timestamp", "close"),
}
rows = json.load(open(PATH, encoding="utf-8"))
rows.sort(key=lambda r: r["tarih"])
if not yeni["usdtry"]:
    print("USD/TRY alınamadı; dosya değişmedi.")
    sys.exit(0)

def asof(k, d, onceki):
    vals = [v for t, v in yeni[k] if t <= d]
    return round(vals[-1], 4) if vals else onceki[k]

if dt.date.fromisoformat(rows[-1]["tarih"]).weekday() != 4:
    rows.pop()
son_cuma = dt.date.fromisoformat(rows[-1]["tarih"])
D = dt.date.fromisoformat(yeni["usdtry"][-1][0])
eklenecek = []
d = son_cuma + dt.timedelta(days=7)
while d <= D:
    eklenecek.append(d)
    d += dt.timedelta(days=7)
if D.weekday() != 4:
    eklenecek.append(D)
for d in eklenecek:
    onceki = rows[-1]
    rows.append({"tarih": d.isoformat(), **{k: asof(k, d.isoformat(), onceki) for k in ["usdtry", "spy", "qqq", "gold", "btc", "eth"]}})
json.dump(rows, open(PATH, "w", encoding="utf-8"), ensure_ascii=False)
print("Son tarih:", rows[-1]["tarih"], "USD/TRY:", rows[-1]["usdtry"])
