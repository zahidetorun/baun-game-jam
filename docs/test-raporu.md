# Test ve performans raporu

Tarih: 24 Aralık 2026, sürüm 1.1.3

| Tür | Komut | Sonuç |
|---|---|---|
| Birim ve entegrasyon (gerçek PostgreSQL) | `npm test` | 145 geçti |
| Gerçek servisler: ClamAV, SMTP, GitHub | aşağıda | ClamAV (3) ve SMTP (1) geçti; GitHub testi CI'da çalışır |
| Uçtan uca, masaüstü ve telefon (Chromium) | `npm run test:e2e` | 45 geçti, 1 atlandı (durum değiştiren test telefonda yinelenmez) |
| Tip denetimi | `npm run typecheck` | Hatasız |
| Kod kuralları ve biçimi | `npm run lint` | Hatasız |
| Üretim bağımlılıkları | `npm audit --omit=dev` | 0 uyarı |

Erişilebilirlik testi, seçilmiş 15 sayfayı iki temada axe ile WCAG 2.1 AA kurallarına göre tarar ve ihlal bulmaz. Uçtan uca testler yedi rolün menüsündeki bütün sayfaları iki ekran boyunda açar; konsol hatası, yatay taşma ve erişilebilirlik ihlali arar. Yetki testi, yöneticinin ulaşabildiği adresleri ziyaretçi, aday ve başka etkinliğin organizatörüyle tek tek dener. 24 kritik senaryo: [kabul-testleri.md](kabul-testleri.md).

## Gerçek servislerle deneme

`tests/integration/gercek-servisler.test.ts` taklit sunucu kullanmaz. Adresler verilmezse atlanır; GitHub Actions üçünü de çalıştırır.

| Servis | Denenen | Sonuç |
|---|---|---|
| ClamAV 1.5.5 | EICAR deneme imzası; ZIP içine gizlenmiş hâli; temiz oyun ve transkript | Zararlı olan reddedildi, diski ve kaydı temiz kaldı; temiz dosyalar geçti |
| SMTP (Mailpit) | Kuyruktan gerçek SMTP ile gönderim, Türkçe karakterler | E-posta bozulmadan ulaştı, gövde veritabanından silindi |
| GitHub API | Depo sahibinin herkese açık özeti | GitHub Actions'ta çalışır |

```
docker run -d -p 3310:3310 clamav/clamav-debian:stable
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit --smtp-auth-accept-any --smtp-auth-allow-insecure
```

Ardından `TEST_CLAMAV_HOST=127.0.0.1:3310`, `TEST_SMTP_URL=smtp://test:test@127.0.0.1:1025`, `TEST_MAILPIT_URL=http://127.0.0.1:8025` ve `TEST_GITHUB_LOGIN=<kullanıcı adı>` ile `npm test`.

## Güvenlik taraması

OWASP ZAP 2.17.1, üretim derlemesine karşı iki kez çalıştırıldı: ziyaretçi olarak ve organizatör oturumuyla. Örümcek 232 ve 1.530 adres buldu; etkin tarama en çok 14'er dakika sürdü. Yüksek riskli bulgu yok.

| Bulgu | Değerlendirme |
|---|---|
| Boş bayt (`%00`) içeren adres 500 üretiyordu | Düzeltildi: 400 döner (`public.spec.ts`) |
| Sayfa hatasında sorgu değerleri sunucu günlüğüne yazılıyordu | Düzeltildi: değerler hatadan silinir (`auth.test.ts`) |
| Orta: `style-src 'unsafe-inline'` | Daraltıldı: `<style>` blokları nonce ister, yalnızca `style` özniteliği serbest |
| Orta (düşük güven): formlarda CSRF jetonu yok | Yanlış alarm: sunucu eylemleri `Origin` denetler, çerez `SameSite=Lax` |

Yetki testi ayrıca, katılımcının aday listesi adresini açınca 404 yerine 500 aldığını buldu; veri sızmıyordu, düzeltildi. ZAP, sunucu eylemlerinin iş kurallarını sınamaz; onlar servis testlerindedir.

## Eş zamanlılık

| Senaryo | Sonuç |
|---|---|
| 60 aday aynı anda ikişer kez başvurur | 60 başvuru, 60 dosya |
| 12 takım aynı anda dörder sürüm teslim eder | Her oyunda 1–4, boşluk ve yineleme yok |
| 40 kişi iki oyuna aynı anda oy verir | 40 oy |
| Son kontenjana iki kabul | 1 kabul |

## Performans

`npm run build && npm run test:perf`. 25 eş zamanlı istemci, sayfa başına 8 saniye, bekleme süresi olmadan. Veritabanında 2.000'den fazla başvuru vardır. Makine: 4 çekirdek, 16 GB; istemci, uygulama ve veritabanı aynı makinededir.

| Sayfa | İstek/sn | p50 (ms) | p95 (ms) | p99 (ms) | Hata |
|---|---|---|---|---|---|
| Ana sayfa | 61 | 400 | 487 | 913 | 0 |
| Etkinlik sayfası (arşiv) | 70 | 343 | 486 | 534 | 0 |
| Oyun galerisi, arama | 148 | 163 | 228 | 243 | 0 |
| Fotoğraf (küçük sürüm) | 772 | 31 | 45 | 55 | 0 |
| Organizatör paneli | 53 | 456 | 563 | 593 | 0 |
| 2.024 başvuruda liste | 52 | 471 | 602 | 675 | 0 |
| 2.024 başvuruda fakülte raporu | 109 | 227 | 267 | 305 | 0 |

Bekleme süresi olmadığı için süreler kuyrukta geçen zamanı da içerir. Sınırlayan, sayfanın sunucuda çizilmesidir (işlemci). Ham sonuç: [performans-sonuc.json](performans-sonuc.json).

**Yapılan iyileştirmeler:** sunucu tarafında sayfalama, süzme ve sıralama; yabancı anahtar ve filtre indeksleri; herkese açık veride 10 saniyelik önbellek; görsellerin WebP'ye çevrilmesi ve küçük sürümleri; ETag; e-posta, arşiv açma ve belge üretiminin ayrı işçide yapılması.
