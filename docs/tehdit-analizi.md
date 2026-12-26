# Tehdit analizi ve güvenlik raporu

Başvuru kaynakları: OWASP ASVS başlıkları ve OWASP Cheat Sheet Series. Bu belge projenin kendi incelemesidir. Uygulama OWASP ZAP ile tarandı ([sonuçlar](test-raporu.md#güvenlik-taraması)); bağımsız bir uzman sızma testi yapmamıştır.

## Korunanlar

Transkript, öğrenci numarası ve iletişim bilgisi; ücretler; açıklanmamış tema, puan ve sonuçlar; oturumlar; arşivin bütünlüğü.

## Güven sınırları

```mermaid
flowchart LR
  Z[Ziyaretçi / kullanıcı tarayıcısı] -->|HTTPS| C[Caddy]
  C --> W[Uygulama]
  C --> O[Oyun sunucusu, ayrı alan adı]
  W --> P[(PostgreSQL)]
  W --> D[(Dosya deposu, web kökü dışında)]
  I[İşçi] --> P
  I --> S[SMTP]
  W --> G[GitHub API]
  W --> K[ClamAV]
  O -->|salt okunur| D
```

## Tehditler (STRIDE)

| Tehdit | Örnek saldırı | Önlem | Kanıt |
|---|---|---|---|
| Kimlik taklidi | Parola deneme, çerez çalma | Argon2id; kişi ve IP başına deneme sınırı; `HttpOnly`, `Secure`, `__Host-` çerez; veritabanında yalnızca özet; parola değişince diğer oturumlar kapanır | `auth.test.ts` |
| Kimlik taklidi | Öğrenci olmayanın başvurması | Üniversite e-postasına tek kullanımlık bağlantı, numara e-postadan alınır, transkript elle doğrulanır | `applications.test.ts` |
| Kimlik taklidi | Başkasının e-postasıyla kayıt | Yalnızca okul alan adları; 6 haneli kod 15 dakika ve 5 deneme geçerli; kod, kaydı başlatan tarayıcının çerezi olmadan işe yaramaz; kayıtlı adres ekranda belli edilmez | `signup.test.ts` |
| Kurcalama | Form alanına `status`, `userId` ekleme | Zod şeması yalnızca beklenen alanları alır | `applications.test.ts` |
| Kurcalama | Onaylı puanı, hakedişi veya arşivi değiştirme | Servis kuralı ve veritabanı trigger'ı birlikte | `jam`, `camp`, `events` |
| Kurcalama | SQL enjeksiyonu | Bütün değerler parametredir; birleştirilmiş SQL yok | `selection.test.ts` |
| İnkâr | "Ben onaylamadım" | Kritik işlemler, değiştirilemeyen denetim kaydında | `auth.test.ts` |
| Bilgi sızması | Kimliği değiştirip başkasının kaydını açma (IDOR) | Yetki, adresteki değil satırdaki etkinliğe göre verilir; yetkisiz istek 404 alır | `yetki.spec.ts`, bütün servis testleri |
| Bilgi sızması | Gizlenen fotoğrafın adresini kullanma | Dosya yetkisi her istekte; gizlenince dosya da kapanır | `topluluk.spec.ts` |
| Bilgi sızması | Arşivden kişisel bilgi toplama | Genel sorgular bu sütunları hiç seçmez | `topluluk.spec.ts` |
| Hizmet engelleme | Büyük dosya, zip bombası, sık istek | Boyut ve kota sınırı, açılmış boyut ve dosya sayısı sınırı, istek sınırı | `community`, `jam` |
| Yetki yükseltme | Yüklenen oyunun oturumu çalması | Ayrı alan adı, `sandbox` (allow-same-origin yok), katı CSP | `izolasyon.spec.ts` |
| Yetki yükseltme | Yorumda betik (XSS) | React kaçışı, nonce'lu CSP, `dangerouslySetInnerHTML` yok | `public.spec.ts` |
| Yetki yükseltme | Başka siteden istek (CSRF) | `SameSite=Lax`, sunucu eylemlerinde ve dosya ucunda Origin denetimi | `route.ts` |

## ASVS başlıklarına göre durum

| Başlık | Durum |
|---|---|
| Parola ve oturum | Karşılanıyor. İki adımlı giriş yok. |
| Erişim denetimi | Karşılanıyor: rol + etkinlik + kaynak sahipliği, sunucuda. |
| Girdi doğrulama, çıktı kodlama | Karşılanıyor. CSP yalnızca `style` özniteliğinde satır içi stile izin verir (tema değişkenleri). |
| Dosya yükleme | İçerik imzası, yeniden kodlama, rastgele ad, isteğe bağlı ClamAV. |
| Kayıt ve hata | İletiler teknik ayrıntı vermez; kayıtlara parola, jeton ve sorgu değerleri yazılmaz. |
| İletişim | HTTPS ve HSTS; sertifika Caddy'den. |
| Bağımlılıklar | `npm audit --omit=dev` CI'da çalışır; bu sürümde uyarı yok. |

## Veri saklama

Transkriptler, etkinlik ayarındaki süre dolunca silinir. Başvurudaki ad, öğrenci numarası, e-posta, telefon, bağlantılar, yanıtlar ve değerlendirme notları da kendi süresi dolunca (varsayılan 730 gün) silinir; bölüm, sınıf, ortalama, kategori ve sonuç istatistik için kalır. Numaranın yerine gizli anahtarlı özeti konur: önceki ret, numara saklanmadan tanınır. Kabul edilenin hesabı, takım üyeliği ve belgeleri kendi kaydı olarak durur; denetim kaydındaki gerekçe metinleri değiştirilemez. Bağlanmamış yüklemeler 24 saat içinde temizlenir. Gönderilen e-postanın gövdesi silinir. Ziyaretçi oyunda e-posta adresi değil, gizli anahtarlı özeti saklanır. Geliştirme ve testlerde yalnızca uydurma veri vardır.

## Kalan riskler

- Gerçek ClamAV ve bir SMTP test sunucusuyla denendi; gerçek bir e-posta sağlayıcısıyla gönderim canlı kurulumda denenecektir.
- Uygulama tek sunucuda çalışır; ağ düzeyinde saldırı koruması barındırma sağlayıcısına bağlıdır.
- Yedekler şifrelenmez; erişimi kısıtlı bir yerde tutulmalıdır.
