# Akkurt QR

Dinamik QR kod hizmeti: satış sitesi, kullanıcı paneli ve kısa link yönlendirme sunucusu. Harici paket kullanmaz; yalnızca Node.js 22.13 veya üstü gerekir (veritabanı Node'un yerleşik SQLite modülüdür).

```bash
cd qr-site
npm start          # http://localhost:3000
npm test           # sunucu testleri
```

## Neler çalışıyor

- **Satış sitesi** (`/`): canlı statik QR oluşturucu, fiyatlar, SSS. Kayıt formu e-postayı panele taşır.
- **Panel** (`/panel`): e-posta + şifre ile kayıt ve giriş, dinamik QR oluşturma, hedefi değiştirme, silme, PNG/SVG indirme, kısa linki kopyalama, 7/30/90 günlük istatistik (günlük tarama, cihaz, şehir, saat).
- **Yönlendirme** (`/k/<kod>`): taramayı kaydeder ve 302 ile hedefe gönderir. Plan süresi bitmiş hesabın kodları silinmez; "etkin değil" sayfası gösterir, plan yenilenince aynı kod tekrar çalışır.
- **Planlar**: yeni hesap 14 gün Pro deneme alır (100 dinamik QR). Başlangıç 10, Pro 100, İşletme sınırsız. Sınırlar `db.js` içindeki `PLANS`'ta.

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| `server.js` | HTTP sunucusu: API, `/k/` yönlendirmesi, statik dosyalar, güvenlik başlıkları |
| `db.js` | Veritabanı şeması, plan sınırları, şifre özetleme (scrypt) |
| `admin.js` | Yönetim komutları (aşağıda) |
| `public/` | Tarayıcıya giden her şey: `index.html` + `app.js` (satış sitesi), `panel.html` + `panel.js` (panel), `qr-render.js` (ortak QR çizici), `vendor/qrcode.min.js` (QR kodlayıcı, MIT) |
| `data/qr.db` | Veritabanı; ilk çalıştırmada oluşur, git'e girmez. **Yedekleyin.** |
| `test/` | `npm test` ile çalışan sunucu testleri |

## Ayarlar (ortam değişkenleri)

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `PORT` | `3000` | Dinlenen port |
| `BASE_URL` | `http://localhost:PORT` | Sitenin dışarıdan görünen adresi. QR kodlara bu yazılır: **yayında mutlaka ayarlayın** (ör. `https://qr.akkurtsoft.com`). `https://` ile başlarsa çerezler `Secure` olur. |
| `DB_FILE` | `data/qr.db` | Veritabanı dosyası |
| `TRUST_PROXY` | kapalı | Nginx/Caddy/Cloudflare arkasındaysanız `1` yapın (gerçek IP ve host başlıkları için) |
| `CITY_HEADER` | `cf-ipcity` | Şehir bilgisini taşıyan başlık. Cloudflare'de "Add visitor location headers" dönüşümünü açınca gelir; yoksa şehir "Bilinmiyor" görünür. |
| `TZ_OFFSET_MIN` | `180` | İstatistik günlerinin saat dilimi (Türkiye UTC+3) |
| `TRIAL_DAYS` | `14` | Deneme süresi |

## Yönetim

Ödeme entegrasyonu gelene kadar ödeme alan müşterinin planını elle açın:

```bash
npm run admin -- users
npm run admin -- plan musteri@ornek.com pro 30
```

## Yayına alma (VPS)

1. Sunucuya Node.js 22.13+ kurun, `qr-site` klasörünü kopyalayın.
2. Alan adını sunucuya yönlendirin (ör. `qr.akkurtsoft.com`).
3. HTTPS için Caddy en kısa yol. `/etc/caddy/Caddyfile`:
   ```
   qr.akkurtsoft.com {
     reverse_proxy localhost:3000
   }
   ```
4. Sunucuyu servis olarak çalıştırın, `/etc/systemd/system/akkurt-qr.service`:
   ```
   [Unit]
   Description=Akkurt QR
   After=network.target

   [Service]
   WorkingDirectory=/srv/qr-site
   ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
   Environment=PORT=3000 BASE_URL=https://qr.akkurtsoft.com TRUST_PROXY=1
   Restart=always
   User=www-data

   [Install]
   WantedBy=multi-user.target
   ```
   `systemctl enable --now akkurt-qr`
5. `data/qr.db` dosyasını her gün yedekleyin (ör. `sqlite3 data/qr.db ".backup yedek.db"`).

**Kısa link alan adını sonradan değiştirmeyin**: basılmış her QR kod `BASE_URL`'deki adrese gider.

## Henüz yok (sıradaki işler)

- **Ödeme**: iyzico/PayTR ile abonelik. Şimdilik planlar `admin.js` ile açılıyor.
- **Şifre sıfırlama ve e-posta doğrulama**: e-posta gönderen bir servis (SMTP) gerekir.
- **Kötüye kullanım önlemi**: dinamik QR, herhangi bir adrese yönlendiren bir kısa link servisidir; dolandırıcılar oltalama için kullanmaya çalışabilir. Yayından önce hedef adresleri Google Safe Browsing gibi bir listeyle denetlemeyi ve şikâyet/engelleme yolunu ekleyin.
- **Yasal sayfalar**: alt bilgideki KVKK, gizlilik, çerez ve mesafeli satış sözleşmesi linkleri boş.

## Yayından önce gözden geçirin

- `public/app.js` içindeki `PLANS` fiyatları (₺149 / ₺349 / ₺999) yer tutucudur. Sınırlar `db.js` ile aynı kalmalı.
- SSS'teki iptal politikası ve istatistik/KVKK cevabı sunucunun bugünkü davranışını anlatıyor (kodlar silinmez; IP ve tam konum saklanmaz). Politikanız farklıysa ikisini birlikte değiştirin.
- Panel önizlemesindeki rakamlar örnek veridir ve sayfada öyle işaretlidir.
