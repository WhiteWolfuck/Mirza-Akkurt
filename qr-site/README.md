# Akkurt QR satış sitesi

Dinamik QR kod hizmetini satmak için tek sayfalık açılış sitesi. Derleme adımı yok; klasörü olduğu gibi herhangi bir statik barındırmaya (Netlify, Vercel, GitHub Pages, cPanel) yükleyin.

| Dosya | İçerik |
| --- | --- |
| `index.html` | Sayfa yapısı ve sabit metinler |
| `styles.css` | Renkler, yazı tipleri, açık/koyu tema |
| `app.js` | QR oluşturucu, fiyat planları, SSS, kullanım alanları, panel önizlemesi, kayıt formu |
| `vendor/qrcode.min.js` | QR kodlayıcı (qrcode-generator 1.4.4, Kazuhiko Arase, MIT lisansı) |

## Yayına almadan önce değiştirin

- **Fiyatlar**: `app.js` içindeki `PLANS` dizisi. Şu anki ₺149 / ₺349 / ₺999 değerleri yer tutucu. Yıllık fiyat "2 ay bedava" kuralıyla (aylık × 10) hesaplanır.
- **Kayıt formu**: `app.js` başındaki `SIGNUP_URL`. Boşken form "kayıtlar yakında açılıyor" der ve hiçbir veri göndermez. Adres verilince `{"email": "..."}` gövdesiyle POST atar.
- **Kısa link alan adı**: `qr.akkurtsoft.com/k7mq` örnektir (`index.html` ve `app.js`).
- **İş kuralları**: SSS'teki iptal politikası ve istatistik/KVKK cevabı, kayıt bandındaki "14 gün Pro deneme", plan içerikleri. Bunlar taslak; gerçek politikanızla eşleştirin.
- **Yasal linkler**: alt bilgideki KVKK, gizlilik, çerez ve mesafeli satış sözleşmesi linkleri `#` gösteriyor.
- **Panel önizlemesi**: rakamlar örnek veridir ve sayfada öyle işaretlidir.

## Oluşturucu

Link, WhatsApp, Wi-Fi, kartvizit (vCard 3.0) ve metin kodları tarayıcıda üretilir; sunucuya hiçbir şey gönderilmez. Kare, yuvarlak ve nokta modül, kare veya oval köşe, renk, zemin ve ortaya logo seçenekleri var. Logo eklenince hata düzeltme H seviyesine geçer. PNG (1024 px) ve SVG indirilebilir. Son ayarlar tarayıcının `localStorage`'ında tutulur.

Bütün tür/şekil/köşe/logo kombinasyonları jsQR ile çözülerek test edildi.
