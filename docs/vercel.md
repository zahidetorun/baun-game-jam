# Vercel'de yayınlama

Canlı site: [baun-game-jam-henna.vercel.app](https://baun-game-jam-henna.vercel.app)

Vercel sürekli çalışan süreç ve kalıcı disk sunmaz. Aynı kod orada şu düzenle çalışır; başka sunucularda ve geliştirmede hiçbir şey değişmez.

| Parça | Kendi sunucunuzda | Vercel'de |
|---|---|---|
| Veritabanı | PostgreSQL | Neon PostgreSQL (Vercel Storage) |
| Yüklenen dosyalar | `STORAGE_DIR` klasörü | Özel (private) Vercel Blob; yalnızca uygulama okur |
| 4 MB'tan büyük yükleme | Uygulamadan geçer | Tek kullanımlık izinle tarayıcıdan depoya gider, sunucu denetleyip kaydeder |
| Arka plan işleri | `npm run worker` | Ziyaretlerden sonra ve günde bir kez zamanlanmış istekle (`/api/isler`) |
| Oyunlar | `npm run games` | Aynı projenin ikinci adresi; uygulamanın sayfaları o adreste açılmaz |

## Kurulum

1. Yerel klasörde `npm.cmd run vercel:ayar -- baun-game-jam-oyun` çalıştırın. Anahtarlar `.env.vercel` dosyasına yazılır; dosya GitHub'a gitmez. Sondaki ad, oyunların adresi olur.
2. [vercel.com/new](https://vercel.com/new) sayfasında GitHub ile giriş yapıp `baun-game-jam` deposunu içe aktarın. **Environment Variables** bölümünde `.env.vercel` dosyasını içe aktarın ve **Deploy**'a basın. İlk dağıtımda veritabanı olmadığı için site henüz çalışmaz.
3. Projenin **Storage** sekmesinden **Neon** (bölge Frankfurt, plan Free, Auth kapalı) oluşturup projeye bağlayın. Değişken adlarına ön ek vermeyin.
4. Aynı sekmeden **Blob** oluşturun: erişim **Private**, **Add a read-write token env var to this connection** işaretli.
5. **Settings → Domains** bölümünden `baun-game-jam-oyun.vercel.app` adresini projeye ekleyin. Ad alınmışsa başka bir ad ekleyip `GAME_ORIGIN` değişkenini ona göre değiştirin.
6. **Environment Variables** sayfasında `APP_URL` değişkenine sitenin adresini yazın (ör. `https://baun-game-jam-henna.vercel.app`). Yazılmazsa Vercel en kısa canlı adresi bildirir; bu, oyun adresi olabilir.
7. **Deployments** sekmesinde son dağıtımı **Redeploy** edin. Derleme tabloları kurar ve boş veritabanına örnek veriyi ekler.
8. `/api/saglik` adresinin `calisiyor` dediğini görün.

Sonraki güncellemeler için `git push` yeterlidir. Yalnızca `main` dalı yayınlanır. Örnek veri, veritabanı boşsa eklenir; dolu veritabanına dokunulmaz.

## Sınırlar

- Ücretsiz planda zamanlanmış istek günde bir kez çalışır. Site ziyaret edildikçe işler gecikmez; kimse girmezse duyuru ve hatırlatmalar ilk ziyarete ya da günlük isteğe kalır.
- Blob'un ücretsiz alanı 1 GB'tır, bu yüzden toplam kota 800 MB'tır (`STORAGE_QUOTA_MB`). Sınır aşılırsa Vercel depoyu 30 gün kapatır.
- Transkript en fazla 4 MB olabilir (başka kurulumlarda 10 MB), çünkü Vercel 4,5 MB'tan büyük istek gövdesini kabul etmez.
- ClamAV Vercel'de çalışmaz. Dosya imzası, PDF ve arşiv denetimleri sürer; virüs taraması için dışarıdaki bir ClamAV sunucusu `CLAMAV_HOST` ile tanımlanabilir.
- Oyun arşivi, sunucunun geçici alanında ilk açılışta hazırlanır; büyük oyunların ilk açılışı birkaç saniye sürebilir.
