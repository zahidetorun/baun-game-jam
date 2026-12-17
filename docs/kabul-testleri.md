# 26. madde: kritik kabul testleri

`npm test` ve `npm run test:e2e` ile tekrarlanır. Dosyalar `tests/integration` (E2E olanlar `tests/e2e`) altındadır.

| No | Beklenen | Kanıtlayan test |
|---|---|---|
| 01 | Mükerrer başvuru engellenir | `applications` eş zamanlı iki gönderim tek başvuru ve tek dosya bırakır; `yuk` 60 kişi ikişer kez |
| 02 | Son kontenjana iki eş zamanlı kabul kotayı aşmaz | `selection` son kontenjan için eş zamanlı iki kabulden yalnızca biri başarılı olur |
| 03 | Önceki ret tanınır | `selection` ağırlıklı ortalamaya sınıf ve tekrar başvuru önceliği ekler |
| 04 | E-posta hatasında kabul korunur, yeniden gönderilir | `selection` SMTP hatasında kabul ve hesap korunur, e-posta sonra gider |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | `auth` etkinleştirme bağlantısı yalnızca bir kez çalışır; eş zamanlı iki kullanım |
| 06 | Başkasının transkripti açılamaz | `applications` transkripti yalnızca kendi etkinliğinin organizatörü açar; E2E `basvuru` |
| 07 | Yetkisiz etkinliğe erişilemez | `events` organizatör başka etkinliği göremez ve değiştiremez; E2E `panel` |
| 08 | Süresi dolmuş QR reddedilir | `camp` eskiyen, süresi dolan, uydurma kodu ve katılımcı olmayanı reddeder |
| 09 | Mükerrer yoklama reddedilir | `camp` QR ile bir kez kaydolunur; E2E `yoklama` |
| 10 | Yetersiz tasarımcıda takım üretilmez | `jam` yetersiz tasarımcıda ne taslak ne takım oluşur |
| 11 | Tema erken okunamaz | `jam` açıklanma anından önce katılımcıya, jüriye ve denetim kaydına sızmaz |
| 12 | Ayrılan üyenin yetkisi güncellenir | `jam` ayrılan üyenin bütün erişimi açık oturumunda bile hemen düşer |
| 13 | Süre sonrası teslim engellenir | `jam` süre dolunca bilgiler, sürüm ve kesinleştirme kapanır; doğrudan SQL de reddedilir |
| 14 | Başka jürinin puanı değişmez | `jam` taslak değişir, onaylanan değişmez; başka jürinin puanına dokunulamaz |
| 15 | Hatalı ağırlık reddedilir | `jam` toplamı 100 olmayan ağırlıkları reddeder |
| 16 | Onaylı hakediş korunur | `camp` tarife sonradan değişse de onaylı hakediş korunur |
| 17 | Süre düzeltmesi denetlenir | `camp` düzeltme eski tarifeyle ve gerekçeyle yapılır |
| 18 | Başkasının ücreti okunamaz | `camp` eğitmen yalnızca kendi ücretini görür |
| 19 | Zararlı dosya reddedilir | `community` uzantısı veya içeriği uymayan dosya; `applications` dosya güvenliği; `jam` tehlikeli arşivler |
| 20 | Yeni tema eskiyi etkilemez | `events` kopyanın teması değişince arşivdeki etkinlik aynı kalır; `community` arşiv |
| 21 | GitHub kesintisinde sistem çalışır | `applications` GitHub kesintisinde son özet korunur |
| 22 | İptal belge geçersizdir | `community` iptal edilen belge geçersiz görünür ve indirilemez |
| 23 | HTML5 oyun izoledir | E2E `izolasyon` kötü niyetli oyun oturuma, sayfaya ve uygulamaya ulaşamaz |
| 24 | Eş zamanlı oylar tutarlıdır | `jam` eş zamanlı oylardan yalnızca biri sayılır; `yuk` 40 kişi iki oyuna aynı anda |
