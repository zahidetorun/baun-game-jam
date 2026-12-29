# Sürüm notları

## 1.3.3 (29 Aralık 2026)
- `main` dalına gönderilen güncelleme Vercel'de atlanmıyor; diğer dallar yine yayınlanmıyor

## 1.3.2 (29 Aralık 2026)
- Örnek hesapların `.test` adreslerine gerçek e-posta gönderilmez; gönderen hesaba "teslim edilemedi" iletileri dönmez. Gerçek adreslere gönderim aynıdır

## 1.3.1 (27 Aralık 2026)
- Site yayında: [baun-game-jam-henna.vercel.app](https://baun-game-jam-henna.vercel.app)
- Vercel'de videolar ileri sarılabiliyor; yayından kaldırılan dosya Vercel'in ara belleğinde kalmıyor
- `APP_URL` eksikse Vercel derlemesi nedenini yazıp duruyor

## 1.3.0 (27 Aralık 2026)
- Vercel'de çalışır: dosyalar özel Vercel Blob'da, arka plan işleri ziyaretlerle ve günlük zamanlanmış istekle, oyunlar projenin ikinci adresinde ([adımlar](docs/vercel.md))
- Büyük dosyalar Vercel'de tarayıcıdan doğrudan depoya yüklenir, kaydedilmeden önce sunucuda denetlenir
- `npm run vercel:ayar`: Vercel'e aktarılacak ayar dosyasını hazırlar

## 1.2.1 (27 Aralık 2026)
- Üst menü dar telefonda (320-360 px) ve tablette ekrandan taşmıyor; tablette bağlantılar yan menüde açılıyor
- Organizasyon, ön izleme ve yarışma sayfaları telefonda sağa kaymıyor; tutarlar kutularına sığıyor; oyun kartında etkinlik adı kesilmiyor
- Telefonda form alanına dokununca sayfa yakınlaşmıyor; küçük bağlantılar 44 px dokunma alanına çıkarıldı
- Uçtan uca testler sayfaları 320, 360, 768 ve 1024 px genişlikte de taşma için denetliyor

## 1.2.0 (26 Aralık 2026)
- Okul e-postasıyla kayıt: gelen kutusuna giden 6 haneli kod doğrulanınca hesap açılır, sonra normal giriş yapılır
- `npm run eposta:kur`: Gmail uygulama şifresiyle gerçek e-posta gönderimini ayarlar

## 1.1.4 (24 Aralık 2026)
- `npm run yonetici` komutu: kendi e-postanızla yönetici hesabı açar, parola belirleme bağlantısı verir

## 1.1.3 (24 Aralık 2026)
- Kod biçimi Prettier ve ESLint ile denetleniyor; uzun SQL sorguları satırlara bölündü
- ClamAV, SMTP ve GitHub gerçek servislerle test ediliyor
- OWASP ZAP taramasıyla bulunanlar: boş bayt içeren adres 500 yerine 400 döner; sorgu değerleri sunucu günlüğüne yazılmaz; stil politikası daraltıldı
- Katılımcı aday listesinin adresini açarsa 500 yerine 404 alır
- Dar ekranda kayan tablolar klavyeyle kaydırılabiliyor
- Azure ve DuckDNS kurulum betiği; örnek veri üretim imajında da kurulabiliyor

## 1.1.2 (23 Aralık 2026)
- Etkinlik kopyalanınca jüri kriterleri, ödüller, SSS, belge ve e-posta şablonları ile görev tarifeleri de kopyalanıyor
- İptal edilen eğitimin açık QR kodu hemen kapanıyor; o kodla yoklama verilemiyor
- Saklama süresi dolan başvurulardaki kişisel bilgiler siliniyor; süre başvuru ayarlarından belirleniyor (varsayılan 730 gün)

## 1.1.1 (17 Aralık 2026)
- Karakter kaydırmaya bağlı kalmadan, kendiliğinden ve akıcı hareket ediyor; durdurma düğmesi eklendi
- Karakterin eli oyun kolunu doğru kavrıyor

## 1.1.0 (17 Aralık 2026)
- Ana sayfada kaydırmayla hareket eden 3B karakter sahnesi, buzlu cam üst menü
- Üniversite logosu, erişilebilirlik taraması, sayfa yükleniyor çubuğu

## 1.0.0 (17 Aralık 2026)
- Yeni arayüz: 3B küp, iki renkli büyük başlıklar, koyu ve açık tema; üniversite logosu alanı
- Eş zamanlı yük, HTML5 yalıtımı ve performans testleri; 24 kabul testinin eşleştirmesi
- Docker ile canlı kurulum, yedekleme ve geri yükleme, GitHub Actions
- Herkese açık sayfalarda kısa ömürlü önbellek; dışa aktarmalarda istek sınırı

## 0.5.0
- Duyuru ve hatırlatmalar, fotoğraf ve video, canlı duvar, QR doğrulamalı belgeler
- Sponsor, bütçe, ekipman, yemek ve görev yönetimi; 13 rapor; arşiv

## 0.4.0
- Dengeli takım oluşturma, yarışma teması, sürümlü oyun teslimi, tarayıcıda oynama, jüri ve halk oylaması

## 0.3.0
- Eğitimler, materyal ve sorular, hakediş, QR yoklama, yaratıcı girdiler

## 0.2.0
- Başvuru, transkript, aday puanlama, asil ve yedek listeler, kabul ve onay

## 0.1.0
- Hesaplar, yetkiler, etkinlik ve tema, e-posta kuyruğu, denetim kaydı
