<div align="center">

<img src="public/baun-logo.png" width="92" alt="Balıkesir Üniversitesi">

# BAÜN Game Jam

**Oyun geliştirme kampı ve Game Jam yönetim platformu**

Başvurudan arşive kadar bütün süreç tek yerde.<br>
Balıkesir Üniversitesi, İleri İnternet Programlama dönem projesi

**Canlı site:** <https://baun-game-jam-henna.vercel.app>

[![Kalite](https://github.com/zahidetorun/baun-game-jam/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zahidetorun/baun-game-jam/actions/workflows/ci.yml)

[Özellikler](#özellikler) · [Ekranlar](#ekranlar) · [Mimari](#mimari) · [Kurulum](#kurulum) · [Demo](#demo) · [Testler](#testler) · [Belgeler](#belgeler)

<img src="docs/gorseller/kup.webp" width="900" alt="Ana sayfa: piksellerden kurulu oyun kolu, çerçeve bir küpün içinde dönüyor">

</div>

## Canlı karakter

Karakter kendiliğinden sağa sola döner, el sallar ve gözlüğündeki ifade değişir. Karakter bu proje için Blender'da [modellendi](tasarim/karakter.py); küp ise kütüphane kullanmadan tuvale çizilir.

<div align="center">
<img src="docs/gorseller/karakter-hareketli.webp" width="900" alt="VR gözlüklü 3B karakter sağa sola dönüyor ve el sallıyor">
</div>

## Özellikler

| | |
|---|---|
| **Başvuru ve seçim** | Üniversite e-postasıyla doğrulama, transkript, bağımsız puanlama, asil ve yedek listeler |
| **Eğitim kampı** | Program, materyaller, 20 saniyede değişen QR ile yoklama, eğitmen hakedişleri |
| **Takım ve yarışma** | Dengeli takım kurma, zamanında açılan tema, sürümlü oyun teslimi, tarayıcıda oynama |
| **Jüri ve ödüller** | Ağırlıklı kriterler, eşitlik kuralları, halk oylaması |
| **Topluluk** | Duyurular, fotoğraf ve video, canlı duvar, QR ile doğrulanan belgeler |
| **Organizasyon** | Bütçe, sponsorlar, ekipman, görevler, 13 rapor (Excel, CSV, PDF) |
| **Arşiv** | Her yıl kendi temasıyla, kişisel veri içermeden saklanır |

## Ekranlar

| Ana sayfa | Karakter sahnesi |
|---|---|
| ![Ana sayfa](docs/gorseller/ana.webp) | ![Karakter sahnesi](docs/gorseller/karakter.webp) |
| **Kamp programı** | **Geçen yılın kazananları** |
| ![Kamp programı](docs/gorseller/program.webp) | ![Kazananlar](docs/gorseller/kazananlar.webp) |
| **Oyun galerisi** | **Açık tema** |
| ![Oyun galerisi](docs/gorseller/galeri.webp) | ![Açık tema](docs/gorseller/acik.webp) |
| **Organizatör paneli** | **Bütçe** |
| ![Organizatör paneli](docs/gorseller/panel.webp) | ![Bütçe](docs/gorseller/butce.webp) |

<div align="center">
<img src="docs/gorseller/telefon.webp" width="560" alt="Telefonda ana sayfa ve karakter sahnesi">
</div>

Görsellerdeki kişiler, oyunlar ve sponsorlar uydurmadır.

## Mimari

```mermaid
flowchart LR
  T[Tarayıcı] --> W[Uygulama<br>Next.js]
  T --> O[Oyun sunucusu<br>ayrı adres]
  W --> P[(PostgreSQL)]
  W --> D[(Dosya deposu)]
  I[İşçi] --> P
  I --> D
  I --> E[E-posta]
  O -->|salt okunur| D
```

| Süreç | Komut | Görevi |
|---|---|---|
| Uygulama | `npm run dev` | Sayfalar, formlar ve iş kuralları |
| İşçi | `npm run worker` | E-postaları, duyuruları ve belgeleri hazırlar; süresi dolan davetleri kapatıp yedekleri çağırır; saklama süresi dolan verileri siler |
| Oyun sunucusu | `npm run games` | Yüklenen oyunları ayrı bir adresten sunar; oyunlar oturum bilgilerine ulaşamaz |

| Teknoloji | Neden |
|---|---|
| Next.js, TypeScript | Arayüz ve sunucu tek projede, uçtan uca tip güvenliği |
| PostgreSQL | Kuralların son güvencesi: satır kilitleri, kısıtlar ve trigger'lar |
| Drizzle ORM | TypeScript şeması, okunabilir SQL migrasyonları |
| Zod | İstemciden gelen veri sunucuda yeniden doğrulanır |
| Tailwind CSS | Etkinliğe göre değişen tema |
| Vitest, Playwright | Gerçek veritabanında servis testleri, gerçek tarayıcıda uçtan uca testler |

```text
src/app              sayfalar ve sunucu eylemleri
src/components       ortak arayüz parçaları
src/server/modules   iş kuralları ve yetki kontrolü
src/server/db        veritabanı şeması
drizzle              SQL migrasyonları
scripts              işçi, oyun sunucusu, örnek veri, yedekleme
tests                birim, entegrasyon ve tarayıcı testleri
deploy               canlı kurulum dosyaları
```

Veri modeli, yetki matrisi ve kararlar [mimari belgesinde](docs/mimari.md), alınan önlemler ve kalan riskler [güvenlik raporunda](docs/tehdit-analizi.md).

## Kurulum

Gerekenler: [Git](https://git-scm.com), [Node.js 22 veya üstü](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/). Komutlar Windows PowerShell içindir. macOS ve Linux'ta `npm.cmd` yerine `npm`, `Copy-Item` yerine `cp` yazın.

**1. Projeyi indirin**

```powershell
git clone https://github.com/zahidetorun/baun-game-jam.git
cd baun-game-jam
npm.cmd install
```

**2. Ayar dosyasını oluşturun**

```powershell
Copy-Item .env.example .env
notepad .env
```

Açılan dosyada `SEED_PASSWORD=` satırına en az 10 karakterlik bir parola yazıp kaydedin. Demo hesaplarının parolası bu olur.

**3. Veritabanını hazırlayın** (Docker Desktop açık olmalı)

```powershell
docker compose up -d
npm.cmd run db:migrate
npm.cmd run db:seed
```

**4. Üç süreci başlatın**, her birini ayrı bir PowerShell penceresinde:

```powershell
npm.cmd run dev
```

```powershell
npm.cmd run worker
```

```powershell
npm.cmd run games
```

Uygulama http://localhost:3000 adresinde açılır. SMTP tanımlı değilse e-postalar gönderilmez, `.mail/` klasörüne yazılır.

**5. Kayıt kodlarının gerçekten gelmesi için** (isteğe bağlı) bir Gmail adresi ve o hesabın [uygulama şifresi](https://myaccount.google.com/apppasswords) ile gönderimi açın. Kod, okul e-postasının Outlook gelen kutusuna düşer:

```powershell
npm.cmd run eposta:kur
```

Kayıt sayfası http://localhost:3000/kayit adresindedir. `SIGNUP_DOMAINS` ayarındaki alan adları kabul edilir.

**6. Kendinizi yönetici yapın** (isteğe bağlı). Komut, yazdığınız adresi yönetici yapar ve parolanızı belirleyeceğiniz bir bağlantı verir:

```powershell
npm.cmd run yonetici -- ad.soyad@ornek.edu.tr "Ad Soyad"
```

### Sorun çıkarsa

| Belirti | Çözüm |
|---|---|
| `db:migrate` veritabanına bağlanamıyor | Docker Desktop'ın açık olduğuna bakın, birkaç saniye sonra yeniden deneyin |
| Demo hesabı "hatalı" diyor | `SEED_PASSWORD` yalnızca örnek veri kurulurken okunur. Sonradan değiştirdiyseniz `npm.cmd run db:reset` çalıştırın |
| Kayıt kodu gelmiyor | `npm.cmd run eposta:kur` çalıştırıldı mı bakın; Outlook'ta Önemsiz klasörünü kontrol edin |
| E-posta gelmiyor, duyuru çıkmıyor | `worker` penceresi kapalı olabilir |
| Oyun tarayıcıda açılmıyor | `games` ya da yüklenen oyunu açan `worker` penceresi kapalı olabilir |

`db:reset`, yerel veritabanındaki **her şeyi siler** ve örnek verileri baştan kurar. Kendi hesabınızı da siler; 6. adımı yeniden çalıştırın.

## Demo

Bütün hesapların parolası `SEED_PASSWORD` değeridir. Kişiler uydurmadır.

| Hesap | Rol |
|---|---|
| `yonetici@jam.test` | Sistem yöneticisi |
| `organizator@jam.test`, `organizator2@jam.test` | Organizatör |
| `egitmen@jam.test` | Eğitmen |
| `yardimci@jam.test` | Yardımcı eğitmen |
| `juri@jam.test`, `juri2@jam.test` | Jüri |
| `katilimci@jam.test` | Katılımcı |
| `basvuran@jam.test` | Başvuru sahibi |

Örnek etkinliklerin her biri sürecin başka bir aşamasındadır:

| Etkinlik | Aşama |
|---|---|
| BAÜN Game Jam | Başvurular açık |
| BAÜN Mini Jam | Adaylar değerlendiriliyor |
| BAÜN Oyun Kampı | Eğitimler sürüyor |
| BAÜN Kış Jam | Jüri değerlendirmesi ve halk oylaması |
| BAÜN Game Jam (geçen yıl) | Arşivde |

- **Başvuru yapmak için:** BAÜN Game Jam sayfasında `202300000001@ogr.jam.test` yazın. Bağlantı `.mail/` klasörüne düşer.
- **Aday seçmek için:** `organizator@jam.test` ile girip BAÜN Mini Jam başvurularını açın.

## Testler

Testler, adı `_test` ile biten ayrı bir veritabanının **bütün verisini siler**. Bu veritabanını ve test tarayıcısını bir kez kurun:

```powershell
docker compose exec db createdb -U jam jam_test
npx.cmd playwright install chromium
```

| Komut | Ne yapar |
|---|---|
| `npm.cmd test` | Birim ve entegrasyon testleri, gerçek PostgreSQL üzerinde |
| `npm.cmd run test:e2e` | Tarayıcı testleri, masaüstü ve telefon boyutunda |
| `npm.cmd run typecheck` | Tip kontrolü |
| `npm.cmd run lint` | Kod kuralları ve biçim kontrolü |
| `npm.cmd run build`, ardından `npm.cmd run test:perf` | Yük testi |

Tip kontrolü ile birim, entegrasyon ve tarayıcı testleri, `main` dalına her gönderimde GitHub Actions'ta da çalışır. Sonuçlar [test raporunda](docs/test-raporu.md).

## Canlıya alma

**Canlı site: [baun-game-jam-henna.vercel.app](https://baun-game-jam-henna.vercel.app)**

**Vercel:** uygulama tek projede, Neon PostgreSQL ve özel Vercel Blob ile yayınlanır. Adımlar ve sınırlar [Vercel belgesinde](docs/vercel.md).

**Kendi sunucunuz:** `deploy/` klasörü; uygulamayı, işçiyi, oyun sunucusunu, veritabanını, virüs taramasını ve otomatik HTTPS'i tek komutla kurar. Adımlar, yedekleme ve geri yükleme [dağıtım belgesinde](docs/dagitim.md).

## Üniversite logosu

Mühür `public/baun-logo.png` dosyasından gelir. Daha yüksek çözünürlüklü resmî dosya için aynı klasöre `baun-logo.svg` koyup uygulamayı yeniden başlatın.

## Belgeler

- [Mimari, ER diyagramı, yetki matrisi, kararlar ve bilinen sınırlılıklar](docs/mimari.md)
- [API](docs/api.md)
- [Tehdit analizi ve güvenlik raporu](docs/tehdit-analizi.md)
- [Ödev metniyle madde madde karşılaştırma](docs/pdf-karsilastirma.md)
- [24 kabul testinin eşleştirmesi](docs/kabul-testleri.md)
- [Test ve performans raporu](docs/test-raporu.md)
- [Vercel'de yayınlama](docs/vercel.md)
- [Canlıya alma, yedekleme ve geri yükleme](docs/dagitim.md)
- [Tasarım sistemi](docs/tasarim.md)
- [Sürüm notları](SURUM_NOTLARI.md)

## Geliştiren

[Zahide Torun](https://github.com/zahidetorun), Balıkesir Üniversitesi Bilgisayar Mühendisliği
