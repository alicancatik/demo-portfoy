"""Saatlik işin hazırladığı bildirimi Gmail SMTP ile gönderir. Ayarlar GitHub gizli değişkenlerinden gelir;
eksikse sessizce geçer. İlk satır konu, gerisi metin."""
import os
import smtplib
import sys
from email.mime.text import MIMEText
from email.utils import formataddr

DOSYA = "/tmp/eposta.txt"
kullanici, sifre, alici = os.environ.get("EPOSTA_KULLANICI"), os.environ.get("EPOSTA_SIFRE"), os.environ.get("EPOSTA_ALICI")
if not os.path.exists(DOSYA):
    print("Gönderilecek bildirim yok.")
    sys.exit(0)
if not (kullanici and sifre and alici):
    print("E-posta ayarları eksik; bildirim gönderilmedi.")
    sys.exit(0)
konu, _, govde = open(DOSYA, encoding="utf-8").read().partition("\n")
m = MIMEText(govde, "plain", "utf-8")
m["Subject"] = "Demo Portföy · " + konu
m["From"] = formataddr(("Demo Portföy", kullanici))
m["To"] = alici
with smtplib.SMTP("smtp.gmail.com", 587, timeout=30) as s:
    s.starttls()
    s.login(kullanici, sifre.replace(" ", ""))
    s.sendmail(kullanici, [alici], m.as_string())
print("E-posta gönderildi:", konu)
