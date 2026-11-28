"""Haftalık rapor için rakamları hesaplar (uygulamadaki hesapla aynı yöntem) ve JSON olarak yazdırır.

Kullanım: python scripts/haftalik_ozet.py
Çıktı: portföyün güncel değeri, haftalık ve başlangıçtan beri değişim, kovalar, kıyaslar (TÜFE, mevduat, S&P 500 TL),
enstrümanların haftalık değişimi ve kaldıraçlı işlemler taraması.
Not: Kaldıraçlı işlemler kasası yalnızca 5.000 TL başlangıç tutarıyla sayılır; işlem defteri kullanıcıya özeldir ve burada okunmaz.
"""
import datetime as dt, json, os, subprocess

K = os.path.join(os.path.dirname(__file__), "..", "data")
L = lambda f: json.load(open(os.path.join(K, f), encoding="utf-8"))
fiyat = sorted(L("fiyatlar.json"), key=lambda r: r["tarih"])
poz, tufe = L("pozisyonlar.json"), L("tufe.json")
par = {r["ad"]: r["deger"] for r in L("parametreler.json")}
D = lambda s: dt.date.fromisoformat(s)

def tl(v, r):
    return {"gold": r["gold"] * r["usdtry"], "usd": r["usdtry"], "spy": r["spy"] * r["usdtry"], "qqq": r["qqq"] * r["usdtry"],
            "btc": r["btc"] * r["usdtry"], "eth": r["eth"] * r["usdtry"]}[v]

MEVF = {ay: brut / 100 * (1 - (0.15 if ay < "2025-07" else 0.175)) for ay, brut in L("mevduat_faiz.json")["aylar"]}

def mev_buyume(a, b):
    """Tarihi aylık net faizle, 32 günlük vade yenilemesi varsayımıyla günlük bileşik (uygulamayla aynı)."""
    v, d = 1.0, D(a)
    while d < D(b):
        v *= (1 + MEVF.get(d.isoformat()[:7], par["mevduat_net_yillik"]) * 32 / 365) ** (1 / 32)
        d += dt.timedelta(days=1)
    return v

bas = next(r for r in fiyat if r["tarih"] >= par["baslangic"])
mev = lambda gun: mev_buyume(bas["tarih"], (D(bas["tarih"]) + dt.timedelta(days=gun)).isoformat())

D = lambda s: dt.date.fromisoformat(s)

def deger(r):
    gun = max(0, (D(r["tarih"]) - D(bas["tarih"])).days)
    out = []
    for x in poz:
        if x["varlik"] == "nakit": d = x["tutar_tl"]
        elif x["varlik"] == "mevduat": d = x["tutar_tl"] * mev(gun)
        else: d = x["tutar_tl"] * (1 - x["giris_maliyeti_pct"] / 100) / tl(x["varlik"], bas) * tl(x["varlik"], r)
        out.append({**x, "deger": d})
    return out

son = fiyat[-1]
once = [r for r in fiyat if D(r["tarih"]) <= D(son["tarih"]) - dt.timedelta(days=6)]
once = once[-1] if once and once[-1]["tarih"] >= bas["tarih"] else bas
P1, P0 = deger(son), deger(once)
top1, top0, tutar = sum(x["deger"] for x in P1), sum(x["deger"] for x in P0), sum(x["tutar_tl"] for x in poz)
kovalar = []
for k in ["Düşük risk", "Orta risk", "Yüksek risk", "Nakit rezerv"]:
    a = sum(x["deger"] for x in P1 if x["kova"] == k); b = sum(x["deger"] for x in P0 if x["kova"] == k); t = sum(x["tutar_tl"] for x in poz if x["kova"] == k)
    kovalar.append({"kova": k, "deger": round(a), "haftalik_pct": round((a / b - 1) * 100, 2), "baslangic_pct": round((a / t - 1) * 100, 2)})
pozlar = [{"ad": x["ad"], "deger": round(x["deger"]), "haftalik_pct": round((x["deger"] / y["deger"] - 1) * 100, 2), "baslangic_pct": round((x["deger"] / x["tutar_tl"] - 1) * 100, 2)} for x, y in zip(P1, P0)]

# TÜFE: son açıklanan ayın aylık oranı ve başlangıçtan beri kabaca birikim (aylık oranın gün payı)
son_tufe = tufe[-1]
gun = (D(son["tarih"]) - D(bas["tarih"])).days
tufe_bas = round(((1 + son_tufe["aylik_pct"] / 100) ** (gun / 30) - 1) * 100, 2)
sp_bas = round((tl("spy", son) / tl("spy", bas) - 1) * 100, 2)

ohlc = L("ohlc.json")["enstrumanlar"]
ad = {"EURUSD": "EUR/USD", "GBPUSD": "GBP/USD", "USDJPY": "USD/JPY", "AUDUSD": "AUD/USD", "USDCAD": "USD/CAD", "EURGBP": "EUR/GBP",
      "GLD": "Altın (GLD)", "SPY": "S&P 500 (SPY)", "QQQ": "Nasdaq 100 (QQQ)", "EWG": "Almanya (EWG)", "BTC": "Bitcoin"}
piyasa = []
for k, s in ohlc.items():
    b = s["bar"]
    if not b: continue
    sd = D(b[-1][0]); onceki = [x for x in b if D(x[0]) <= sd - dt.timedelta(days=7)]
    if onceki: piyasa.append({"ad": ad.get(k, k), "son": b[-1][4], "tarih": b[-1][0], "haftalik_pct": round((b[-1][4] / onceki[-1][4] - 1) * 100, 2)})
piyasa.append({"ad": "USD/TRY", "son": son["usdtry"], "tarih": son["tarih"], "haftalik_pct": round((son["usdtry"] / once["usdtry"] - 1) * 100, 2)})

try:
    tarama = json.loads(subprocess.run(["node", os.path.join(os.path.dirname(__file__), "tarama.js")], capture_output=True, text=True, timeout=60).stdout)
except Exception as e:
    tarama = {"hata": str(e)}

print(json.dumps({
    "not": "Rakamlar başlangıç dağılımına (hiç dokunulmamış portföy) göredir; kullanıcının portföy alım/satımları ve kaldıraçlı işlemleri kişiye özel defterdedir, burada görünmez. Raporda bunu belirt.",
    "son_kapanis": son["tarih"], "karsilastirma_tarihi": once["tarih"], "baslangic": bas["tarih"],
    "portfoy": {"deger": round(top1), "haftalik_tl": round(top1 - top0), "haftalik_pct": round((top1 / top0 - 1) * 100, 2),
                "baslangic_tl": round(top1 - tutar), "baslangic_pct": round((top1 / tutar - 1) * 100, 2)},
    "kiyas_baslangictan": {"portfoy_pct": round((top1 / tutar - 1) * 100, 2), "mevduat_pct": round((mev(gun) - 1) * 100, 2),
                           "sp500_tl_pct": sp_bas, "tufe_tahmini_pct": tufe_bas, "tufe_son_ay": son_tufe},
    "kovalar": kovalar, "pozisyonlar": pozlar, "piyasa_haftalik": piyasa, "kaldirac_tarama": tarama,
}, ensure_ascii=False, indent=1))
