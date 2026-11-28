"""BIST endeks ve hisselerinin günlük kapanışlarını çeker, data/bist.json yazar.

TradingView'in gömülü araçları BIST verisini (lisans nedeniyle) göstermiyor; bu yüzden
liste uygulamanın kendi tablosunda gösterilir. Kaynak: Yahoo Finance'in herkese açık
grafik verisi (anahtar gerekmez). Bir sembol alınamazsa önceki değeri korunur.
"""
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
HEDEF = KOK / "data" / "bist.json"

# (kod, ad, grup)
SEMBOLLER = [
    ("XU100", "BIST 100", "Endeks"), ("XU030", "BIST 30", "Endeks"),
    ("XBANK", "Banka", "Sektör"), ("XUSIN", "Sanayi", "Sektör"), ("XHOLD", "Holding", "Sektör"),
    ("XUTEK", "Teknoloji", "Sektör"), ("XULAS", "Ulaştırma", "Sektör"), ("XGIDA", "Gıda-içecek", "Sektör"),
    ("XMADN", "Madencilik", "Sektör"), ("XINSA", "İnşaat", "Sektör"), ("XKMYA", "Kimya-petrol", "Sektör"),
    ("XELKT", "Elektrik", "Sektör"), ("XGMYO", "Gayrimenkul YO", "Sektör"),
    ("THYAO", "THY", "Hisse"), ("PGSUS", "Pegasus", "Hisse"), ("ASELS", "Aselsan", "Hisse"),
    ("GARAN", "Garanti BBVA", "Hisse"), ("AKBNK", "Akbank", "Hisse"), ("YKBNK", "Yapı Kredi", "Hisse"),
    ("ISCTR", "İş Bankası (C)", "Hisse"), ("KCHOL", "Koç Holding", "Hisse"), ("SAHOL", "Sabancı Holding", "Hisse"),
    ("TUPRS", "Tüpraş", "Hisse"), ("BIMAS", "BİM", "Hisse"), ("MGROS", "Migros", "Hisse"),
    ("EREGL", "Ereğli Demir Çelik", "Hisse"), ("FROTO", "Ford Otosan", "Hisse"), ("TOASO", "Tofaş", "Hisse"),
    ("TCELL", "Turkcell", "Hisse"), ("TTKOM", "Türk Telekom", "Hisse"), ("SISE", "Şişecam", "Hisse"),
    ("ENKAI", "Enka İnşaat", "Hisse"), ("TRALT", "Türk Altın İşletmeleri", "Hisse"), ("ASTOR", "Astor Enerji", "Hisse"),
    ("PETKM", "Petkim", "Hisse"), ("SASA", "Sasa Polyester", "Hisse"),
]
UA = "demo-portfoy/1.0 (+https://github.com/alicancatik/demo-portfoy)"


def cek(sembol):
    for host in ("query1", "query2"):
        url = f"https://{host}.finance.yahoo.com/v8/finance/chart/{sembol}?range=1y&interval=1d"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=20) as r:
                j = json.load(r)
            res = j["chart"]["result"][0]
            ts, kap = res["timestamp"], res["indicators"]["quote"][0]["close"]
            satir = [(datetime.fromtimestamp(t + 10800, tz=timezone.utc).strftime("%Y-%m-%d"), c) for t, c in zip(ts, kap) if c is not None]
            if satir:
                return satir
        except Exception as e:  # noqa: BLE001
            print("Uyarı:", sembol, host, str(e)[:120])
        time.sleep(2)
    return None


def degisim(seri, n):
    if len(seri) <= n:
        return None
    return round((seri[-1][1] / seri[-1 - n][1] - 1) * 100, 2)


def fiyatlara_ekle():
    """Ana portföy fiyat dosyasına (haftalık satırlar) BIST 100 kapanışını ekler; uygulama BIST'i varlık olarak değerler."""
    yol = KOK / "data" / "fiyatlar.json"
    seri = None
    for host in ("query1", "query2"):
        try:
            req = urllib.request.Request(f"https://{host}.finance.yahoo.com/v8/finance/chart/XU100.IS?range=5y&interval=1d", headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=20) as r:
                res = json.load(r)["chart"]["result"][0]
            seri = [(datetime.fromtimestamp(t + 10800, tz=timezone.utc).strftime("%Y-%m-%d"), c)
                    for t, c in zip(res["timestamp"], res["indicators"]["quote"][0]["close"]) if c is not None]
            break
        except Exception as e:  # noqa: BLE001
            print("Uyarı: XU100 günlük", host, str(e)[:120])
    if not seri:
        return
    rows = json.loads(yol.read_text(encoding="utf-8"))
    degisti = False
    for r in rows:
        onceki = [c for d, c in seri if d <= r["tarih"]]
        if onceki:
            v = round(onceki[-1], 2)
            if r.get("bist") != v:
                r["bist"] = v
                degisti = True
    if degisti:
        yol.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
        print("fiyatlar.json: BIST 100 eklendi/güncellendi.")


def main():
    eski = {}
    if HEDEF.exists():
        try:
            eski = {x["kod"]: x for x in json.loads(HEDEF.read_text())["semboller"]}
        except Exception:  # noqa: BLE001
            eski = {}
    kur = cek("TRY=X")
    out = []
    for kod, ad, grup in SEMBOLLER:
        seri = cek(kod + ".IS")
        time.sleep(1)
        if not seri:
            if kod in eski:
                out.append(eski[kod])
            continue
        yil = seri[-1][0][:4]
        ilk = next((c for d, c in seri if d[:4] == yil), None)
        k = {
            "kod": kod, "ad": ad, "grup": grup, "tarih": seri[-1][0], "son": round(seri[-1][1], 2),
            "gun": degisim(seri, 1), "hafta": degisim(seri, 5), "ay": degisim(seri, 21),
            "yil": round((seri[-1][1] / ilk - 1) * 100, 2) if ilk else None,
            "iz": [round(c, 2) for _, c in seri[-60:]],
        }
        # BIST 100'ün dolar karşılığı: TL'deki yükselişin ne kadarının kurdan geldiğini gösterir
        if kod == "XU100" and kur:
            kmap = dict(kur)
            usd = [(d, c / kmap[d]) for d, c in seri if d in kmap]
            if len(usd) > 21:
                out.append({"kod": "XU100USD", "ad": "BIST 100 (dolar)", "grup": "Endeks", "tarih": usd[-1][0],
                            "son": round(usd[-1][1], 2), "gun": degisim(usd, 1), "hafta": degisim(usd, 5), "ay": degisim(usd, 21),
                            "yil": round((usd[-1][1] / next(c for d, c in usd if d[:4] == yil) - 1) * 100, 2),
                            "iz": [round(c, 2) for _, c in usd[-60:]]})
        out.append(k)
    if not out:
        print("Hiç veri alınamadı; dosya değiştirilmedi.")
        return
    sira = {k: i for i, (k, _, _) in enumerate(SEMBOLLER)}
    sira["XU100USD"] = 0.5
    out.sort(key=lambda x: sira.get(x["kod"], 999))
    fiyatlara_ekle()
    HEDEF.write_text(json.dumps({"guncelleme": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
                                 "kaynak": "Yahoo Finance (günlük kapanış, gecikmeli)", "semboller": out},
                                ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} sembol yazıldı.")


if __name__ == "__main__":
    main()
