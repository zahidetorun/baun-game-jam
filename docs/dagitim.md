# Canlıya alma, yedekleme ve geri yükleme

## Gerekenler

Docker kurulu bir Linux sunucu (en az 2 çekirdek, 4 GB bellek; ClamAV yaklaşık 1,5 GB kullanır) ve sunucuya yönlenen iki alan adı. Oyunların alan adı, uygulamanınkinden farklı olmalıdır.

## Kurulum

1. Depoyu sunucuya alın: `git clone … && cd baun-game-jam`
2. `cp deploy/ornek.env deploy/.env` yapıp alanları doldurun. Bu dosya GitHub'a gönderilmez.
3. `docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build`
4. Yalnızca ilk kurulumda örnek veriyi ekleyin: `docker compose -f deploy/compose.yml --env-file deploy/.env run --rm -e SEED_PASSWORD='uzun-bir-parola' web npx tsx scripts/seed.ts`
5. `https://ALAN_ADI/api/saglik` adresinin `calisiyor` dediğini görün.

Güncelleme: `git pull`, ardından 3. adım. Migrasyonlar uygulama başlamadan çalışır.

Docker olmayan bir barındırmada da çalışır: PostgreSQL 16, kalıcı disk ve üç süreç (`next start`, `scripts/worker.ts`, `scripts/game-server.ts`) gerekir. Yalnızca sunucusuz işlev sunan servisler, kalıcı disk ve işçi olmadığı için uygun değildir.

## Azure ve DuckDNS ile örnek kurulum

Windows'ta bu adımların hepsini tek betik yapar: `az` kurulu ve duckdns.org'da iki ad alınmışken PowerShell'de `powershell -ExecutionPolicy Bypass -File .\deploy\azure-kur.ps1`. Betik aboneliğin izin verdiği bir bölgede sunucuyu açar, adresleri yönlendirir, siteyi ve örnek veriyi kurar. Sırlar komut satırında sorulur, depoya yazılmaz. Sunucudaki klasör `/opt/baun-game-jam`, kurulum günlüğü `/var/log/baun-kurulum.log`. Elle kurmak için:

1. duckdns.org'da iki adres alın; biri site, biri oyunlar için.
2. Azure'da Ubuntu 24.04 LTS sanal makine açın: 2 çekirdek, 4 GB bellek, 22, 80 ve 443 numaralı bağlantı noktaları açık, sabit genel IP.
3. IP adresini iki DuckDNS adresine de yazın.
4. Makineye bağlanıp `curl -fsSL https://get.docker.com | sudo sh` çalıştırın ve yukarıdaki **Kurulum** adımlarını `sudo docker` ile uygulayın.

SMTP için Azure'ın 25 numaralı çıkışı kapalı olabilir; `SMTP_URL` içinde 587 veya 465 kullanan bir e-posta hizmeti yazın.

## Yedekleme

`DATABASE_URL=… STORAGE_DIR=… scripts/yedekle.sh /yedek` veritabanını ve dosyaları tek arşivde toplar, 30 günden eskileri siler. Günlük çalıştırmak için cron'a ekleyin ve arşivi başka bir makineye kopyalayın.

Geri yükleme: `DATABASE_URL=<boş veritabanı> STORAGE_DIR=<boş klasör> scripts/geri-yukle.sh yedek.tar.gz`. Özetler denetlenir; hedef boş değilse betik durur.

**Tatbikat (17 Aralık 2026):** örnek veri yedeklendi, boş bir veritabanına geri yüklendi. Başvuru kayıtlarının özeti, belge ve trigger sayıları ile bütün dosyalar aynı çıktı; süre yarım saniyenin altındaydı.
