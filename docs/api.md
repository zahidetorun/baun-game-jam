# API

Formlar Next.js sunucu eylemleriyle gönderilir; adresleri derlemede üretilir ve dışarıya açık bir sözleşme değildir. İş kuralları `src/server/modules` servislerindedir. Aşağıdakiler sabit HTTP uçlarıdır. Oturum, `__Host-oturum` çerezinden okunur (geliştirmede `oturum`).

| Uç | Yetki | Yanıt |
|---|---|---|
| `GET /api/saglik` | Herkes | 200 `{"durum":"calisiyor"}` veya 503 |
| `POST /api/dosya?tur=image\|video\|document\|game&ad=…` | Rolü olan kullanıcı; aynı site `Origin`'i; 10 dakikada 60 | Gövde ham dosyadır. 201 `{"id":"…"}` |
| `POST /api/dosya/izin` | Yukarıdakiyle aynı | Yalnızca Vercel Blob kurulumunda. Gövde `{"kind","name","size"}`; 200 `{"key","token"}`. İzin 30 dakika, tek dosya için geçerlidir |
| `POST /api/dosya/tamam` | Yukarıdakiyle aynı; yalnızca kendi yüklemesi | Gövde `{"kind","name","key"}`. Depodaki dosyayı denetler, 201 `{"id":"…"}` |
| `GET /api/isler` | `Authorization: Bearer CRON_SECRET` | Zamanı gelen arka plan işlerini çalıştırır; anahtarsız 404 |
| `GET /dosya/{id}[?k=1]` | Dosyanın kapsamına göre: herkes, etkinlik, takım, sahip | Dosya. `k=1` küçük görsel. `Range` ve `ETag` desteklenir |
| `GET /panel/etkinlikler/{id}/basvurular/{başvuru}/transkript` | `application.review` | PDF, yalnızca indirme; her açılış kaydedilir |
| `GET /panel/etkinlikler/{id}/basvurular/disa-aktar` | `application.export` | CSV |
| `GET /panel/etkinlikler/{id}/rapor?tur=…&bicim=xlsx\|csv\|pdf` | `report.view` | Dosya. Türler: durum, fakulte, bolum, sinif, kategori, tekrar, devam, egitim, hakedis, teslim, juri, sonuc, butce |
| `GET /panel/karsilastirma/excel` | Yönetici, organizatör | XLSX |
| `GET /belge/{numara}` | Herkes; dakikada 120 | Doğrulama sayfası |
| `GET /belge/{numara}/pdf` | Belge sahibi veya `certificate.manage` | PDF |

Dışa aktarmalar kişi başına dakikada 30 ile sınırlıdır.

| Durum | Anlamı |
|---|---|
| 400 | Geçersiz girdi |
| 401 | Giriş gerekli |
| 404 | Kayıt yok veya görme yetkiniz yok (ikisi ayırt edilmez) |
| 409 | İşlem şu anki durumla çelişiyor |
| 429 | İstek sınırı aşıldı |
| 500 / 503 | Beklenmeyen hata / veritabanına ulaşılamıyor |

Hata gövdesi düz metindir; `/api/dosya` `{"error":"…"}` döner.

Oyunlar ayrı kökendeki oyun sunucusundan gelir: `GET {GAME_ORIGIN}/{sürüm kimliği}/{dosya}`. Çerez okumaz, oturum açmaz. Vercel'de aynı adres uygulamanın ikinci alan adıdır; `proxy.ts` orada yalnızca oyun dosyası verir.
