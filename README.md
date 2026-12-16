# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi, İleri İnternet Programlama dönem projesi. Kamp ve Game Jam etkinliklerini başvurudan arşive kadar yönetir.

## Durum

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | Hesaplar, oturum, yetkiler, etkinlik ve tema, e-posta kuyruğu, denetim kaydı | Çalışıyor, eksikleri aşağıda |
| 2 | Başvuru formu, transkript, aday değerlendirme, kabul ve yedek liste | Çalışıyor |
| 3 | Eğitim, hakediş, QR yoklama, yaratıcı girdiler | Yapılacak |
| 4 | Takım oluşturma, yarışma, oyun teslimi, jüri, halk oylaması | Yapılacak |
| 5 | Bildirim, medya, sertifika, bütçe, arşiv, raporlar | Yapılacak |
| 6 | Güvenlik ve performans raporları, canlıya alma | Yapılacak |

**1. aşamadan kalanlar:** logo, kapak ve arka plan görseli, SSS, sponsor ve ekip bölümleri, yöneticinin verdiği geçici parola.

## Kurulum

Gerekenler: Node.js 22+, Docker (veya yerel PostgreSQL 16).

1. `npm install`
2. `.env.example` dosyasını `.env` adıyla kopyalayın; `SEED_PASSWORD` için en az 10 karakterlik bir parola yazın.
3. `docker compose up -d`
4. `npm run db:migrate`
5. `npm run db:seed`
6. `npm run dev` ve ayrı bir terminalde `npm run worker`

Uygulama http://localhost:3000 adresinde açılır. SMTP tanımlı değilse e-postalar `.mail/` klasörüne yazılır.

`worker` süreci e-postaları gönderir, süresi dolan davetleri kapatıp yedekleri çağırır ve saklama süresi dolan transkriptleri siler. Çalışmıyorsa bunlar bekler.

Demo hesapları (hepsinin parolası `SEED_PASSWORD`): `yonetici`, `organizator`, `organizator2`, `egitmen`, `yardimci`, `juri`, `katilimci`, `basvuran`; hepsi `@jam.test` ile biter. Kişiler uydurmadır.

Başvuruyu denemek için Kazdağı Game Jam sayfasında `202300000001@ogr.jam.test` yazın; bağlantı `.mail/` klasörüne düşer. Aday seçimini denemek için `organizator` ile Marmara Jam başvurularını açın.

## Testler

Testler, adı `_test` ile biten ayrı bir veritabanının **bütün verisini siler**. Önce bir kez oluşturun:

`docker compose exec db createdb -U jam jam_test`

- `npm test`: birim ve entegrasyon testleri (gerçek PostgreSQL üzerinde)
- `npx playwright install chromium`, ardından `npm run test:e2e`: tarayıcı testleri
- `npm run typecheck`: tip kontrolü

## Belgeler

[Mimari, ER diyagramı, yetki matrisi ve güvenlik kararları](docs/mimari.md)
