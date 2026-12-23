# Test ve performans raporu

Tarih: 23 Aralık 2026, sürüm 1.1.2 (performans ölçümü 17 Aralık, sürüm 1.0.0)

| Tür | Komut | Sonuç |
|---|---|---|
| Birim ve entegrasyon (gerçek PostgreSQL) | `npm test` | 144 geçti |
| Uçtan uca, masaüstü ve telefon (Chromium) | `npm run test:e2e` | 42 geçti, 1 atlandı (durum değiştiren test telefonda yinelenmez) |
| Tip denetimi | `npm run typecheck` | Hatasız |
| Üretim bağımlılıkları | `npm audit --omit=dev` | 0 uyarı |

Erişilebilirlik testi, seçilmiş 15 sayfayı iki temada axe ile WCAG 2.1 AA kurallarına göre tarar ve ihlal bulmaz. Uçtan uca testler yedi rolün menüsündeki bütün sayfaları iki ekran boyunda açar; konsol hatası ve yatay taşma arar. 24 kritik senaryo: [kabul-testleri.md](kabul-testleri.md).

## Eş zamanlılık

| Senaryo | Sonuç |
|---|---|
| 60 aday aynı anda ikişer kez başvurur | 60 başvuru, 60 dosya |
| 12 takım aynı anda dörder sürüm teslim eder | Her oyunda 1–4, boşluk ve yineleme yok |
| 40 kişi iki oyuna aynı anda oy verir | 40 oy |
| Son kontenjana iki kabul | 1 kabul |

## Performans

`npm run build && npm run test:perf`. 25 eş zamanlı istemci, sayfa başına 8 saniye, bekleme süresi olmadan. Veritabanında 2.000'den fazla başvuru vardır. Makine: 2 çekirdek, 8 GB; istemci, uygulama ve veritabanı aynı makinededir.

| Sayfa | İstek/sn | p50 (ms) | p95 (ms) | p99 (ms) | Hata |
|---|---|---|---|---|---|
| Ana sayfa | 65 | 377 | 502 | 969 | 0 |
| Etkinlik sayfası (arşiv) | 47 | 522 | 625 | 681 | 0 |
| Oyun galerisi, arama | 132 | 185 | 260 | 319 | 0 |
| Fotoğraf (küçük sürüm) | 662 | 36 | 52 | 74 | 0 |
| Organizatör paneli | 49 | 515 | 600 | 618 | 0 |
| 2.024 başvuruda liste | 52 | 490 | 555 | 580 | 0 |
| 2.024 başvuruda fakülte raporu | 98 | 254 | 316 | 375 | 0 |

Bekleme süresi olmadığı için süreler kuyrukta geçen zamanı da içerir. Sınırlayan, sayfanın sunucuda çizilmesidir (işlemci). Ham sonuç: [performans-sonuc.json](performans-sonuc.json).

**Yapılan iyileştirmeler:** sunucu tarafında sayfalama, süzme ve sıralama; yabancı anahtar ve filtre indeksleri; herkese açık veride 10 saniyelik önbellek; görsellerin WebP'ye çevrilmesi ve küçük sürümleri; ETag; e-posta, arşiv açma ve belge üretiminin ayrı işçide yapılması.
