# Ödev metniyle karşılaştırma

Her maddenin nerede karşılandığı. `…` = `/panel/etkinlikler/{etkinlik}`.

| Madde | Nerede | Not |
|---|---|---|
| 01 Kullanıcı ve yetki | `/panel/kullanicilar`, `/panel/profil`, `/panel/parola`, `/parolami-unuttum` | 7 rol + ziyaretçi; roller etkinliğe bağlı |
| 02 Etkinlik ve tema | `…`, `…/icerik`, `…/onizleme`, `/panel/etkinlikler/yeni` | Önceki etkinliğin ayar, kriter, SSS ve şablonlarını kopyalama; logo, kapak, arka plan, SSS |
| 03 Başvuru | `/etkinlik/{ad}/basvuru`, `…/basvuru-ayarlari` | OBS bağlantısı yok; e-posta bağlantısı + elle transkript kontrolü |
| 04 Aday seçimi | `…/basvurular`, `…/basvurular/secim` | GitHub özeti, bağımsız puan, özel not, asil/yedek, CSV |
| 05 Kabul ve onay | `/panel`, `/panel/epostalar` | Geçici parola yerine süreli etkinleştirme bağlantısı |
| 06 Eğitim | `…/egitimler` | Takvim, not/dosya/video/bağlantı, soru, değerlendirme |
| 07 Hakediş | `…/hakedis` | Kişi ve eğitim bazlı tarife, onay, ödeme, düzeltme kaydı |
| 08 Yoklama | `…/yoklama`, `…/egitimler/{id}/qr`, `/yoklama/{kod}` | Elle ve 20 saniyede yenilenen QR |
| 09 Yaratıcı girdiler | `…/girdiler`, `…/kurallar` | Sayı ve tür ayarlanır |
| 10 Takım | `…/takimlar` | Ön izleme, yeniden oluşturma, gerekçeli değişiklik, geçmiş |
| 11 Game Jam | `…/yarisma`, `…/takimlar/{id}` | Zamanlı tema, süre uzatma, görev, günlük, destek |
| 12 Oyun teslimi | `…/takimlar/{id}/oyun`, `…/oyunlar`, `/oyun/{ad}` | Sürümler, kesinleştirme, yalıtılmış HTML5 |
| 13 Jüri | `…/juri`, `/oy` | Taslak, onay, eşitlik kuralı, halk oylaması |
| 14 Duyuru | `…/duyurular`, `/panel/bildirimler`, `…/sablonlar` | Zamanlama ve beş tür hatırlatma |
| 15 Medya | `…/medya`, `/medya`, `/etkinlik/{ad}/duvar` | Beğeni, yorum, etiket, bildirim, albüm, canlı duvar |
| 16 Belge | `…/belgeler`, `/panel/belgelerim`, `/belge/{no}` | PDF, QR, iptal |
| 17 Sponsor ve bütçe | `…/organizasyon` | Bütçe, sponsor, görev, ekipman, alan, yemek |
| 18 Arşiv | `/arsiv`, `/etkinlik/{ad}` | Kendi temasıyla; kişisel veri yok |
| 19 Raporlar | `…/raporlar`, `/panel/karsilastirma` | 13 rapor; Excel, CSV, PDF |
| 20 Yapılandırma | `…/kurallar`, `…/basvuru-ayarlari`, `…/juri`, `…/hakedis` | Kurallar panelden değişir |
| 21 Mimari | [mimari.md](mimari.md) | |
| 22–24 Güvenlik | [tehdit-analizi.md](tehdit-analizi.md) | Transkript ve kişisel bilgi için ayrı saklama süreleri |
| 25 UI, performans, test | [tasarim.md](tasarim.md), [test-raporu.md](test-raporu.md) | Bütün rollerin sayfalarında WCAG 2.1 AA otomatik taraması |
| 26 Kabul testleri | [kabul-testleri.md](kabul-testleri.md) | |
| 27 Git ve canlı | [vercel.md](vercel.md), [dagitim.md](dagitim.md), [sürüm notları](../SURUM_NOTLARI.md) | Canlı: [baun-game-jam-henna.vercel.app](https://baun-game-jam-henna.vercel.app) |
