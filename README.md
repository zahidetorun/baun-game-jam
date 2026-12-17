# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi, İleri İnternet Programlama dönem projesi. Kamp ve Game Jam etkinliklerini başvurudan arşive kadar yönetir.

## Durum

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | Hesaplar, oturum, yetkiler, etkinlik ve tema, e-posta kuyruğu, denetim kaydı | Çalışıyor |
| 2 | Başvuru formu, transkript, aday değerlendirme, kabul ve yedek liste | Çalışıyor |
| 3 | Eğitim, hakediş, QR yoklama, yaratıcı girdiler | Çalışıyor |
| 4 | Takım oluşturma, yarışma, oyun teslimi, jüri, halk oylaması | Çalışıyor |
| 5 | Duyuru, medya, belge, bütçe, sponsor, arşiv, raporlar | Çalışıyor |
| 6 | Kabul, yük ve yalıtım testleri; belgeler; yedekleme; canlı kurulum dosyaları | Hazır; canlı adres bekleniyor |

## Kurulum

Gerekenler: Node.js 22+, Docker (veya yerel PostgreSQL 16).

1. `npm install`
2. `.env.example` dosyasını `.env` adıyla kopyalayın; `SEED_PASSWORD` için en az 10 karakterlik bir parola yazın.
3. `docker compose up -d`
4. `npm run db:migrate`
5. `npm run db:seed`
6. Üç ayrı terminalde: `npm run dev`, `npm run worker`, `npm run games`

Örnek verileri baştan kurmak için `npm run db:reset` kullanın; yerel veritabanındaki **her şeyi siler**.

Uygulama http://localhost:3000 adresinde açılır. SMTP tanımlı değilse e-postalar `.mail/` klasörüne yazılır.

`worker` süreci e-postaları gönderir, süresi dolan davetleri kapatıp yedekleri çağırır ve saklama süresi dolan transkriptleri siler; duyuruları, hatırlatmaları ve belgeleri de zamanında oluşturur. Çalışmıyorsa bunlar bekler.

`games` süreci, tarayıcıda oynanan oyunları ana siteden ayrı bir adreste sunar; oyun dosyaları oturum bilgilerine ulaşamaz.

Demo hesapları (hepsinin parolası `SEED_PASSWORD`): `yonetici`, `organizator`, `organizator2`, `egitmen`, `yardimci`, `juri`, `juri2`, `katilimci`, `basvuran`; hepsi `@jam.test` ile biter. Kişiler uydurmadır.

Başvuruyu denemek için BAÜN Game Jam sayfasında `202300000001@ogr.jam.test` yazın; bağlantı `.mail/` klasörüne düşer. Aday seçimini denemek için `organizator` ile BAÜN Mini Jam başvurularını açın.

## Testler

Testler, adı `_test` ile biten ayrı bir veritabanının **bütün verisini siler**. Önce bir kez oluşturun:

`docker compose exec db createdb -U jam jam_test`

- `npm test`: birim ve entegrasyon testleri (gerçek PostgreSQL üzerinde)
- `npx playwright install chromium`, ardından `npm run test:e2e`: tarayıcı testleri
- `npm run typecheck`: tip kontrolü
- `npm run build && npm run test:perf`: ölçümlü yük testi

## Üniversite logosu

Mühür `public/baun-logo.png` dosyasından gelir. Daha yüksek çözünürlüklü resmî dosya için aynı klasöre `baun-logo.svg` koyup uygulamayı yeniden başlatın.

## Belgeler

- [Mimari, ER diyagramı, yetki matrisi, kararlar ve bilinen sınırlılıklar](docs/mimari.md)
- [API](docs/api.md)
- [Tehdit analizi ve güvenlik raporu](docs/tehdit-analizi.md)
- [Ödev metniyle madde madde karşılaştırma](docs/pdf-karsilastirma.md)
- [24 kabul testinin eşleştirmesi](docs/kabul-testleri.md)
- [Test ve performans raporu](docs/test-raporu.md)
- [Canlıya alma, yedekleme ve geri yükleme](docs/dagitim.md)
- [Tasarım sistemi](docs/tasarim.md)
- [Sürüm notları](SURUM_NOTLARI.md)
