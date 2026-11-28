"""Yatırımcı portföyleri: SEC EDGAR'daki son iki 13F-HR bildirimini okur, data/yatirimcilar.json'a yazar.

- Kaynak: data.sec.gov ve sec.gov/Archives (ücretsiz, anahtarsız; SEC kuralı gereği User-Agent gerekir).
- CUSIP -> ticker eşlemesi OpenFIGI ile yapılır, data/cusip_ticker.json'da önbelleklenir.
- 13F yalnızca ABD'de işlem gören uzun pozisyonları ve opsiyonları gösterir; çeyrek sonundan 45 gün sonra yayınlanır.
"""
import json, os, re, sys, time, urllib.request, xml.etree.ElementTree as ET

UA = {"User-Agent": os.environ.get("SEC_UA", "Alican Catik alicancatik@users.noreply.github.com"), "Accept-Encoding": "identity", "Accept": "*/*"}
KOK = os.path.join(os.path.dirname(__file__), "..", "data")

YATIRIMCILAR = [
    {"id": "berkshire", "cik": 1067983, "ad": "Berkshire Hathaway", "yonetici": "Greg Abel (Buffett'ın halefi)",
     "tarz": "Uzun vadeli değer yatırımı; az işlem, büyük ve kalıcı pozisyonlar. Hamleleri yavaş ama ağırlıklı."},
    {"id": "duquesne", "cik": 1536411, "ad": "Duquesne Family Office", "yonetici": "Stanley Druckenmiller",
     "tarz": "Makro odaklı, hızlı pozisyon değiştirir. Fed, dolar ve emtia okuması için iyi bir pusula."},
    {"id": "pershing", "cik": 1336528, "ad": "Pershing Square", "yonetici": "Bill Ackman",
     "tarz": "Az sayıda hisseye yoğunlaşmış, aktivist yatırımcı. Her yeni pozisyon büyük bir inanç beyanıdır."},
    {"id": "appaloosa", "cik": 1656456, "ad": "Appaloosa", "yonetici": "David Tepper",
     "tarz": "Faiz ve Fed dönüşlerinde agresif; Çin ve büyük teknoloji hisselerinde fırsatçı."},
    {"id": "bridgewater", "cik": 1350694, "ad": "Bridgewater Associates", "yonetici": "Ray Dalio'nun kurduğu fon",
     "tarz": "Dünyanın en büyük makro fonu; geniş, çeşitlendirilmiş ve ETF ağırlıklı portföy."},
    {"id": "scion", "cik": 1649339, "ad": "Scion Asset Management", "yonetici": "Michael Burry",
     "tarz": "Karşıt görüşlü; büyük düşüş beklediğinde put opsiyonlarıyla pozisyon alır. Artık hamlelerini bülteninde paylaşıyor."},
]


def get(url, tekrar=3):
    for i in range(tekrar):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:
            print("  hata", url, e)
            time.sleep(3 * (i + 1))
    raise RuntimeError("alınamadı: " + url)


def son_13f(cik, adet=2):
    sub = json.loads(get(f"https://data.sec.gov/submissions/CIK{cik:010d}.json"))
    r = sub["filings"]["recent"]
    out = []
    for form, acc, per, fdate in zip(r["form"], r["accessionNumber"], r["reportDate"], r["filingDate"]):
        if form == "13F-HR" and per not in [o["donem"] for o in out]:
            out.append({"acc": acc, "donem": per, "tarih": fdate})
        if len(out) == adet:
            break
    time.sleep(0.3)
    return sub.get("name", ""), out


def bilgi_tablosu(cik, acc):
    nod = acc.replace("-", "")
    idx = json.loads(get(f"https://www.sec.gov/Archives/edgar/data/{cik}/{nod}/index.json"))
    xmls = [i["name"] for i in idx["directory"]["item"] if i["name"].lower().endswith(".xml") and i["name"].lower() != "primary_doc.xml"]
    time.sleep(0.3)
    for ad in xmls:
        raw = get(f"https://www.sec.gov/Archives/edgar/data/{cik}/{nod}/{ad}")
        time.sleep(0.3)
        if b"infoTable" in raw:
            return raw
    raise RuntimeError("bilgi tablosu yok: " + acc)


def ayristir(raw):
    root = ET.fromstring(raw)
    strip = lambda t: t.split("}", 1)[-1]
    satirlar = {}
    for it in root.iter():
        if strip(it.tag) != "infoTable":
            continue
        d = {strip(c.tag): c for c in it}
        sub = {strip(c.tag): (c.text or "").strip() for c in d.get("shrsOrPrnAmt", [])}
        putcall = (d["putCall"].text or "").strip().upper() if "putCall" in d else ""
        cusip = d["cusip"].text.strip().upper()
        k = (cusip, putcall)
        s = satirlar.setdefault(k, {"cusip": cusip, "ad": d["nameOfIssuer"].text.strip(), "sinif": (d.get("titleOfClass").text or "").strip() if "titleOfClass" in d else "",
                                    "tur": putcall, "deger": 0.0, "adet": 0.0})
        s["deger"] += float(d["value"].text)
        s["adet"] += float(sub.get("sshPrnamt") or 0)
    return list(satirlar.values())


def figi_esle(cusipler, cache):
    eksik = [c for c in cusipler if c not in cache]
    for i in range(0, len(eksik), 10):
        parca = eksik[i:i + 10]
        body = json.dumps([{"idType": "ID_CUSIP", "idValue": c, "exchCode": "US"} for c in parca]).encode()
        req = urllib.request.Request("https://api.openfigi.com/v3/mapping", data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                res = json.load(r)
        except Exception as e:
            print("  OpenFIGI hatası", e); time.sleep(10); continue
        for c, x in zip(parca, res):
            veri = x.get("data") or []
            cache[c] = (veri[0].get("ticker") or "").replace("/", ".") if veri else ""
        time.sleep(2.6)  # anahtarsız sınır: dakikada 25 istek
    return cache


def main():
    try:
        get('https://data.sec.gov/submissions/CIK0001067983.json', tekrar=1)
    except Exception as e:
        print('SEC erişimi yok, mevcut dosya korunuyor:', e); return
    cache_yol = os.path.join(KOK, "cusip_ticker.json")
    cache = json.load(open(cache_yol)) if os.path.exists(cache_yol) else {}
    eski_yol = os.path.join(KOK, "yatirimcilar.json")
    eski = {y["id"]: y for y in json.load(open(eski_yol))["yatirimcilar"]} if os.path.exists(eski_yol) else {}
    sonuc = []
    for Y in YATIRIMCILAR:
        print("==", Y["ad"])
        try:
            resmi_ad, dosyalar = son_13f(Y["cik"])
            print("  EDGAR adı:", resmi_ad, [d["donem"] for d in dosyalar])
            if not dosyalar:
                raise RuntimeError("13F-HR bulunamadı")
            simdi = ayristir(bilgi_tablosu(Y["cik"], dosyalar[0]["acc"]))
            once = ayristir(bilgi_tablosu(Y["cik"], dosyalar[1]["acc"])) if len(dosyalar) > 1 else []
        except Exception as e:
            print("  ATLANDI:", e)
            if Y["id"] in eski:
                sonuc.append(eski[Y["id"]])
            continue
        hisse = [s for s in simdi if not s["tur"]]
        toplam = sum(s["deger"] for s in hisse) or 1
        once_h = {s["cusip"]: s for s in once if not s["tur"]}
        simdi_h = {s["cusip"]: s for s in hisse}
        hisse.sort(key=lambda s: -s["deger"])
        ilk = hisse[:10]
        yeni, artan, azalan, cikan = [], [], [], []
        for c, s in simdi_h.items():
            o = once_h.get(c)
            if not o or o["adet"] == 0:
                yeni.append(s)
            elif s["adet"] > o["adet"] * 1.02:
                artan.append({**s, "oran": (s["adet"] / o["adet"] - 1) * 100})
            elif s["adet"] < o["adet"] * 0.98:
                azalan.append({**s, "oran": (s["adet"] / o["adet"] - 1) * 100})
        for c, o in once_h.items():
            if c not in simdi_h:
                cikan.append(o)
        sirala = lambda L: sorted(L, key=lambda s: -s["deger"])[:8]
        yeni, artan, azalan, cikan = map(sirala, (yeni, artan, azalan, cikan))
        opsiyon = sorted([s for s in simdi if s["tur"]], key=lambda s: -s["deger"])[:6]
        gerekli = {s["cusip"] for L in (ilk, yeni, artan, azalan, cikan, opsiyon) for s in L}
        figi_esle(sorted(gerekli), cache)
        satir = lambda s, extra=None: {"ad": s["ad"].title(), "ticker": cache.get(s["cusip"], ""), "cusip": s["cusip"], "deger": round(s["deger"]),
                                       "agirlik": round(s["deger"] / toplam * 100, 2), **({"oran": round(extra, 1)} if extra is not None else {})}
        sonuc.append({**{k: Y[k] for k in ("id", "ad", "yonetici", "tarz")}, "cik": Y["cik"], "edgar_ad": resmi_ad,
                      "donem": dosyalar[0]["donem"], "dosyalama": dosyalar[0]["tarih"], "onceki_donem": dosyalar[1]["donem"] if len(dosyalar) > 1 else None,
                      "toplam_usd": round(toplam), "pozisyon": len(hisse),
                      "ilk10": [satir(s) for s in ilk],
                      "yeni": [satir(s) for s in yeni], "artan": [satir(s, s["oran"]) for s in artan],
                      "azalan": [satir(s, s["oran"]) for s in azalan], "cikan": [{**satir(s), "agirlik": None} for s in cikan],
                      "opsiyon": [{**satir(s), "tur": s["tur"]} for s in opsiyon],
                      "edgar": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={Y['cik']}&type=13F-HR"})
        print("  toplam $%.1f mlr, %d pozisyon, yeni %d, çıkan %d" % (toplam / 1e9, len(hisse), len(yeni), len(cikan)))
    json.dump(cache, open(cache_yol, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    json.dump({"guncelleme": time.strftime("%Y-%m-%d"), "yatirimcilar": sonuc}, open(eski_yol, "w"), ensure_ascii=False, indent=1)
    print("Yazıldı:", len(sonuc), "yatırımcı")


if __name__ == "__main__":
    main()
