"""Haftalık rapor için rakamları hesaplar (uygulamadaki hesapla aynı yöntem) ve JSON olarak yazdırır.

Kullanım: python scripts/haftalik_ozet.py
Çıktı: portföyün güncel değeri, haftalık ve başlangıçtan beri değişim, kovalar, kıyaslar (TÜFE, mevduat, S&P 500 TL),
enstrümanların haftalık değişimi ve kaldıraçlı işlemler taraması.
Kaldıraçlı kasalar: 5.000 TL saatlik sistem kasası (--kaldirac) + 1.000 TL EUR/USD scalp hesabı (--scalp, 1 Ara 2026 Ethereum'dan aktarıldı); portföyde tek satır olarak durur.
"""
import argparse, datetime as dt, json, os, subprocess

ap = argparse.ArgumentParser()
ap.add_argument("--portfoy", help="portföy işlemleri JSON listesi (Supabase portfoy_islemleri.veri)")
ap.add_argument("--kaldirac", help="kaldıraçlı işlem defteri JSON listesi (Supabase islemler.veri)")
ap.add_argument("--scalp", help="scalp defteri JSON listesi (Supabase scalp_islemler.veri)")
ap.add_argument("--saatlik", help="veri dalındaki saatlik.json (sinyal çetelesi ve sistem durumu)")
ap.add_argument("--gun", type=int, default=7, help="dönem uzunluğu (gün): haftalık 7, aylık 30")
ARG = ap.parse_args()
yukle = lambda f: json.load(open(f, encoding="utf-8")) if f and os.path.exists(f) else []
PD, KD, SC = yukle(ARG.portfoy), yukle(ARG.kaldirac), yukle(ARG.scalp)

K = os.path.join(os.path.dirname(__file__), "..", "data")
L = lambda f: json.load(open(os.path.join(K, f), encoding="utf-8"))
fiyat = sorted(L("fiyatlar.json"), key=lambda r: r["tarih"])
poz, tufe = L("pozisyonlar.json"), L("tufe.json")
par = {r["ad"]: r["deger"] for r in L("parametreler.json")}
D = lambda s: dt.date.fromisoformat(s)

def tl(v, r):
    return {"gold": r["gold"] * r["usdtry"], "usd": r["usdtry"], "spy": r["spy"] * r["usdtry"], "qqq": r["qqq"] * r["usdtry"],
            "btc": r["btc"] * r["usdtry"], "eth": r["eth"] * r["usdtry"], "bist": r.get("bist") or 0}[v]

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

MALIYET = {"mevduat": 0, "gold": 1, "usd": 0.2, "spy": 0.25, "qqq": 0.25, "btc": 0.5, "eth": 0.5, "bist": 0.2, "nakit": 0}

NAKIT_C = float(next((x["deger"] for x in json.load(open(os.path.join(os.path.dirname(__file__), "..", "data", "parametreler.json"), encoding="utf-8")) if x["ad"] == "nakit_getiri_carpani"), 0.9))
nakit_b = lambda t: mev_buyume(bas["tarih"], t) ** NAKIT_C  # nakit rezerv: para piyasası fonu (mevduat getirisinin %90'ı)

def birim(v, r):
    return nakit_b(r["tarih"]) if v == "nakit" else mev_buyume(bas["tarih"], r["tarih"]) if v == "mevduat" else tl(v, r)

def kasa_kz(r, defter=True):
    if not defter: return 0.0
    kd = sum(t.get("net", 0) for t in KD if t.get("kapanis") and t["kapanis"]["tarih"] <= r["tarih"])
    sc = sum(t.get("net_tl", 0) for t in SC if t.get("tur") == "islem" and t.get("durum") == "kapali" and t.get("cikis_ts") and dt.datetime.utcfromtimestamp(t["cikis_ts"] / 1000 + 3 * 3600).date().isoformat() <= r["tarih"])
    return kd + sc

def scalp_ozet():
    """EUR/USD 1 dk scalp hesabı: işlemler (masraf dahil TL ve R) ve sinyal çetelesi ('alınsaydı')."""
    gun = lambda ms: dt.datetime.utcfromtimestamp(ms / 1000 + 3 * 3600).date()
    bas = D(son["tarih"]) - dt.timedelta(days=ARG.gun - 1)
    isl = [t for t in SC if t.get("tur") == "islem" and t.get("durum") == "kapali"]
    sig = [x for x in SC if x.get("tur") == "sinyal" and x.get("r") is not None]
    ozet = lambda L_, alan: {"n": len(L_), "kazanma": round(sum(1 for t in L_ if t[alan] > 0) / len(L_), 2) if L_ else None,
                            "ort_R": round(sum(t["r"] for t in L_) / len(L_), 2) if L_ else None}
    return {
        "hesap_tl": round(1000 + sum(t.get("net_tl", 0) for t in isl), 1),
        "donem_islem": ozet([t for t in isl if gun(t["ts"]) >= bas], "r") | {"net_tl": round(sum(t["net_tl"] for t in isl if gun(t["ts"]) >= bas), 1)},
        "toplam_islem": ozet(isl, "r") | {"net_tl": round(sum(t["net_tl"] for t in isl), 1), "kural_disi_elle": sum(1 for t in isl if t.get("sebep") == "elle")},
        "cetele_gecerli": ozet([x for x in sig if x.get("gecerli")], "r"),
        "cetele_seans": {s_: ozet([x for x in sig if x.get("gecerli") and x.get("seans") == s_], "r") for s_ in ("Londra açılışı", "Londra–New York")},
        "cetele_filtreye_takilan": ozet([x for x in sig if not x.get("gecerli")], "r"),
    }

def deger(r, defter=True):
    """Uygulamadaki guncel() ile aynı: başlangıç birimleri + portföy işlemleri (r tarihine kadar)."""
    out = []
    for x in poz:
        adet = x["tutar_tl"] if x["varlik"] == "nakit" else 0.0 if not x["tutar_tl"] else x["tutar_tl"] * (1 - x["giris_maliyeti_pct"] / 100) / birim(x["varlik"], bas)
        out.append({**x, "adet": adet, "yatirilan": x["tutar_tl"]})
    satir = lambda v: next((y for y in out if y["varlik"] == v and not y.get("kaldirac")), None)
    if defter:
        for e in sorted((e for e in PD if not e.get("silindi") and e["tarih"] <= r["tarih"]), key=lambda e: e["tarih"]):
            a, n = satir(e["varlik"]), satir("nakit")
            if not a or not n: continue
            nb = nakit_b(e.get("fiyat_tarihi") or e["tarih"])
            if e["tur"] == "aktar":  # varlıktan kaldıraçlı kasaya
                k = next((y for y in out if y.get("kaldirac")), None)
                once = a["adet"]; a["adet"] = max(0, a["adet"] - e["tutar_tl"] / e["birim"]); a["yatirilan"] *= (a["adet"] / once) if once else 0
                if k: k["adet"] += e["tutar_tl"] - e["maliyet_tl"]; k["yatirilan"] += e["tutar_tl"] - e["maliyet_tl"]
                continue
            if e["tur"] == "al":
                n["adet"] -= e["tutar_tl"] / nb; a["adet"] += (e["tutar_tl"] - e["maliyet_tl"]) / e["birim"]; a["yatirilan"] += e["tutar_tl"]; n["yatirilan"] -= e["tutar_tl"]
            else:
                once = a["adet"]; a["adet"] = max(0, a["adet"] - e["tutar_tl"] / e["birim"]); a["yatirilan"] *= (a["adet"] / once) if once else 0
                n["adet"] += (e["tutar_tl"] - e["maliyet_tl"]) / nb; n["yatirilan"] += e["tutar_tl"] - e["maliyet_tl"]
    for y in out:
        y["deger"] = (y["adet"] if y.get("kaldirac") else y["adet"] * birim(y["varlik"], r)) + (kasa_kz(r, defter) if y.get("kaldirac") else 0)
    return out

son = fiyat[-1]
once = [r for r in fiyat if D(r["tarih"]) <= D(son["tarih"]) - dt.timedelta(days=ARG.gun - 1)]
once = once[-1] if once and once[-1]["tarih"] >= bas["tarih"] else bas
P1, P0 = deger(son), deger(once)
top1, top0, tutar = sum(x["deger"] for x in P1), sum(x["deger"] for x in P0), sum(x["tutar_tl"] for x in poz)
kovalar = []
for k in ["Düşük risk", "Orta risk", "Yüksek risk", "Nakit rezerv"]:
    a = sum(x["deger"] for x in P1 if x["kova"] == k); b = sum(x["deger"] for x in P0 if x["kova"] == k); t = sum(x["yatirilan"] for x in P1 if x["kova"] == k)
    hedef = sum(x["tutar_tl"] for x in poz if x["kova"] == k)
    kovalar.append({"kova": k, "deger": round(a), "pay_pct": round(a / top1 * 100, 1), "hedef_pct": round(hedef / tutar * 100, 1), "haftalik_pct": round((a / b - 1) * 100, 2) if b else None, "baslangic_pct": round((a / t - 1) * 100, 2) if t else None})
pozlar = [{"ad": x["ad"], "deger": round(x["deger"]), "haftalik_pct": round((x["deger"] / y["deger"] - 1) * 100, 2) if y["deger"] else None, "maliyete_gore_pct": round((x["deger"] / x["yatirilan"] - 1) * 100, 2) if x["yatirilan"] > 1 else None} for x, y in zip(P1, P0)]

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
    sd = D(b[-1][0]); onceki = [x for x in b if D(x[0]) <= sd - dt.timedelta(days=ARG.gun)]
    if onceki: piyasa.append({"ad": ad.get(k, k), "son": b[-1][4], "tarih": b[-1][0], "haftalik_pct": round((b[-1][4] / onceki[-1][4] - 1) * 100, 2)})
piyasa.append({"ad": "USD/TRY", "son": son["usdtry"], "tarih": son["tarih"], "haftalik_pct": round((son["usdtry"] / once["usdtry"] - 1) * 100, 2)})

H1 = sum(x["deger"] for x in deger(son, defter=False))
hafta_bas = (D(son["tarih"]) - dt.timedelta(days=ARG.gun - 1)).isoformat()
pf_islem = [{k: e.get(k) for k in ("tarih", "tur", "ad", "tutar_tl", "vade", "gerekce")} for e in PD if not e.get("silindi")]
kapanan = [t for t in KD if t.get("kapanis")]
kald = {
    "kasa_tl": round(L("kaldirac.json")["kasa_tl"] + sum(t.get("net", 0) for t in kapanan)),
    "acik": [{k: t.get(k) for k in ("ad", "strateji", "yon", "giris", "stop", "hedef", "acilis")} for t in KD if t.get("durum") == "acik" and not t.get("kapanis")],
    "bekleyen_emir": [{"ad": t.get("ad"), "strateji": t.get("strateji"), "emir_tarih": t.get("emir_tarih"), "bacaklar": t.get("bacaklar")} for t in KD if t.get("durum") == "bekliyor"],
    "bu_hafta_kapanan": [{k: t.get(k) for k in ("ad", "strateji", "yon", "net", "R")} | {"sebep": t["kapanis"]["sebep"], "tarih": t["kapanis"]["tarih"]} for t in kapanan if t["kapanis"]["tarih"] >= hafta_bas],
    "toplam": {"islem": len(kapanan), "net_tl": round(sum(t.get("net", 0) for t in kapanan)), "kazanan": sum(1 for t in kapanan if t.get("net", 0) > 0),
               "ort_R": round(sum(t.get("R", 0) for t in kapanan) / len(kapanan), 2) if kapanan else None},
    "strateji": {s_: {"islem": len(L_), "net_tl": round(sum(t.get("net", 0) for t in L_)), "ort_R": round(sum(t.get("R", 0) for t in L_) / len(L_), 2) if L_ else None}
                 for s_, L_ in ((s_, [t for t in kapanan if t.get("strateji") == s_]) for s_ in "ABC")},
    "dolmayan_emir": sum(1 for t in KD if t.get("durum") == "iptal"),
}

try:
    S = json.load(open(ARG.saatlik, encoding="utf-8")) if ARG.saatlik else {}
    k = S.get("kasa", {})
    tarama = {"guncelleme": S.get("guncelleme"), "cetele_canli": k.get("cetele", {}).get("canli"), "cetele_test_genel": (k.get("cetele", {}).get("test") or {}).get("genel"),
              "cetele_test_strateji": ((k.get("cetele", {}).get("test") or {}).get("etiketler") or {}).get("strateji"),
              "son_14_gun_sinyal": len(k.get("sinyaller", [])), "piyasa": {kod: v.get("durum") for kod, v in k.get("enstrumanlar", {}).items()},
              "portfoy_sistem": {v: {u: {kk: d[u].get(kk) for kk in ("teknik", "temel", "al", "sat")} for u in ("orta", "uzun") if u in d} for v, d in S.get("portfoy", {}).get("varliklar", {}).items()},
              "portfoy_cetele": {kk: vv for kk, vv in (S.get("portfoy", {}).get("cetele") or {}).items() if kk != "kapanan"},
              "firsat_durum": {v: {kk: (d.get("firsat") or {}).get(kk) for kk in ("al", "dusus", "min_rsi", "temel")} for v, d in S.get("portfoy", {}).get("varliklar", {}).items() if d.get("firsat")},
              "firsat_cetele": S.get("portfoy", {}).get("firsat_cetele")}
except Exception as e:
    tarama = {"hata": str(e)}

print(json.dumps({
    "donem_gun": ARG.gun,
    "defter_okundu": {"portfoy_islemi": len(PD), "kaldirac_kaydi": len(KD), "scalp_kaydi": len(SC)},
    "scalp": scalp_ozet(),
    "dokunulmasaydi": {"deger": round(H1), "islem_katkisi_tl": round(top1 - H1)},
    "portfoy_islemleri": pf_islem, "kaldirac": kald,
    "son_kapanis": son["tarih"], "karsilastirma_tarihi": once["tarih"], "baslangic": bas["tarih"],
    "portfoy": {"deger": round(top1), "haftalik_tl": round(top1 - top0), "haftalik_pct": round((top1 / top0 - 1) * 100, 2),
                "baslangic_tl": round(top1 - tutar), "baslangic_pct": round((top1 / tutar - 1) * 100, 2)},
    "kiyas_baslangictan": {"portfoy_pct": round((top1 / tutar - 1) * 100, 2), "mevduat_pct": round((mev(gun) - 1) * 100, 2),
                           "sp500_tl_pct": sp_bas, "tufe_tahmini_pct": tufe_bas, "tufe_son_ay": son_tufe},
    "kovalar": kovalar, "pozisyonlar": pozlar, "piyasa_haftalik": piyasa, "kaldirac_tarama": tarama,
}, ensure_ascii=False, indent=1))
