# Mimari

## Aday puanı

Her değerlendirme için `toplam(puan / en yüksek puan × ağırlık)` hesaplanır (0–100), değerlendirmelerin ortalaması alınır. Üstüne öncelikli sınıf ve önceki yıllarda reddedilme ek puanları gelir. Eşitlikte not ortalaması, sonra başvuru zamanı belirler. Ek puanlar, ağırlıklar ve sınıflar panelden ayarlanır.

## Katmanlar

| Katman | Yer | Görevi |
|---|---|---|
| Arayüz | `src/app`, `src/components` | Sayfalar ve formlar. İş kuralı içermez. |
| Sunucu eylemleri | `src/app/**/actions.ts` | Oturumu bulur, servisi çağırır, hatayı forma çevirir. |
| Servisler | `src/server/modules` | Yetki, doğrulama, iş kuralı, transaction. |
| Veri | `src/server/db` | Şema ve bağlantı. |

Servisler Next.js'i bilmez; testler onları doğrudan çağırır. Yetki kontrolü servisin ilk satırındadır, bu yüzden arayüz atlanıp eylem doğrudan çağrılsa da geçerlidir.

## Teknoloji gerekçeleri

- **Next.js + TypeScript:** arayüz ve sunucu tek projede, uçtan uca tip güvenliği.
- **PostgreSQL:** satır kilidi, benzersizlik ve CHECK kısıtları, trigger. Kuralların son güvencesi veritabanıdır.
- **Drizzle ORM:** şema TypeScript'te, migrasyonlar okunabilir SQL; `FOR UPDATE` ve `SKIP LOCKED` doğrudan kullanılır.
- **Zod:** istemciden gelen her veri serviste yeniden doğrulanır.

## ER diyagramı

```mermaid
erDiagram
  users ||--o{ sessions : acar
  users ||--o{ one_time_tokens : alir
  users ||--o{ role_assignments : ustlenir
  events ||--o{ role_assignments : kapsar
  users ||--o{ audit_logs : yapar
  users { uuid id PK
    text email UK
    text password_hash
    bool is_active }
  events { uuid id PK
    text slug UK
    enum status
    jsonb theme
    int version }
  role_assignments { uuid id PK
    uuid user_id FK
    enum role
    uuid event_id FK }
  sessions { uuid id PK
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at }
  one_time_tokens { uuid id PK
    text token_hash UK
    enum purpose
    timestamptz used_at }
  events ||--|| application_settings : ayarlanir
  events ||--o{ evaluation_criteria : tanimlar
  events ||--o{ applications : alir
  events ||--o{ application_access : acar
  faculties ||--o{ departments : icerir
  departments ||--o{ applications : bolumu
  files |o--o| applications : transkripti
  users |o--o{ applications : kabulde_baglanir
  applications ||--o{ reviews : puanlanir
  users ||--o{ reviews : yazar
  reviews ||--|{ review_scores : icerir
  evaluation_criteria ||--o{ review_scores : olcer
  applications { uuid id PK
    uuid event_id FK
    text student_no "etkinlikte tekil"
    text email "etkinlikte tekil"
    enum status
    enum student_check
    int waitlist_rank
    timestamptz confirm_by }
  reviews { uuid id PK
    uuid application_id FK
    uuid reviewer_id FK
    text private_note }
  files { uuid id PK
    text storage_key UK
    text sha256 }
  audit_logs { bigint id PK
    uuid actor_id FK
    text action
    jsonb data }
  email_outbox { uuid id PK
    enum status
    int attempts }
  rate_limits { text key PK
    int count }
```

## Yetki matrisi

Kaynağı `src/server/auth/permissions.ts`. Etkinlik rolleri yalnızca atandıkları etkinlikte geçerlidir.

| İşlem | Yönetici | Organizatör | Eğitmen, yardımcı, jüri | Katılımcı, başvuru sahibi | Ziyaretçi |
|---|---|---|---|---|---|
| Yayındaki etkinliği görme | ✓ | ✓ | ✓ | ✓ | ✓ |
| Taslağı görme | ✓ | ✓ | ✓ | | |
| Etkinliği ve temayı düzenleme, yayınlama, arşivleme | ✓ | ✓ | | | |
| Eğitmen, yardımcı, jüri atama | ✓ | ✓ | | | |
| Başvuruları ve transkriptleri görme, puanlama, karar, dışa aktarma, başvuru ayarları | ✓ | ✓ | | | |
| Organizatör atama, etkinlik oluşturma | ✓ | | | | |
| Hesaplar, fakülte listesi, e-posta kuyruğu, denetim kaydı | ✓ | | | | |

## Önemli kararlar

| Sorun | Çözüm |
|---|---|
| Veritabanı sızarsa oturumlar çalınır mı? | Oturum ve bağlantı değerlerinin yalnızca SHA-256 özeti saklanır. Parolalar Argon2id'dir. |
| Aynı bağlantı iki kez kullanılabilir mi? | Tek bir koşullu `UPDATE ... WHERE used_at IS NULL` tüketir; ikinci istek satır bulamaz. |
| İki organizatör aynı anda düzenlerse? | `version` alanı ve satır kilidi; ikinci kayıt uyarı alır. |
| İki yönetici birbirini aynı anda kaldırırsa? | Advisory lock işlemleri sıraya sokar; son yönetici kalır. |
| Yeni tema eski etkinliği bozar mı? | Tema etkinliğin kendi satırındadır. Arşiv satırı trigger ile kilitlidir. |
| SMTP kapalıysa? | E-posta, asıl kayıtla aynı transaction'da kuyruğa yazılır; ayrı süreç artan aralıklarla 5 kez dener. |
| Hesap var mı diye denenebilir mi? | Giriş ve sıfırlama her durumda aynı yanıtı verir; hesap yoksa da özet hesaplanır. |
| Başvuranın gerçekten BAÜN öğrencisi olduğu nasıl anlaşılır? | Form, öğrenci e-postasına giden tek kullanımlık bağlantıyla açılır; numara e-postadan alınır. Öğrencilik durumu transkriptten elle doğrulanır. OBS bağlantısı yoktur. |
| Son kontenjana iki kabul aynı anda gelirse? | Kontenjanı değiştiren her işlem önce etkinlik satırını `FOR UPDATE` ile kilitler; ikincisi güncel sayıyı görür ve reddedilir. |
| Ön izlemeden sonra puan değişirse? | Ön izleme listelerin özetini taşır; uygularken özet farklıysa işlem durur. |
| Organizatörler birbirinden etkilenir mi? | Kendi puanını vermeyen, diğerlerinin puanını ve ortalamayı görmez. Özel notu yalnızca yazan görür. |
| Zararlı transkript | İçerik imzası, 10 MB sınırı, etkin PDF içeriği taraması, isteğe bağlı ClamAV; rastgele adla web kökü dışında saklanır, yalnızca indirilir, her açılış kaydedilir. |
| GitHub kapalıysa? | Yalnızca düğmeyle çağrılır, 5 saniyede vazgeçer, son özet durur. |
| Excel'de formül enjeksiyonu | `=`, `+`, `-`, `@` ile başlayan CSV hücreleri metne çevrilir. |
| XSS ve CSRF | İsteğe özel nonce'lu CSP; `SameSite=Lax` çerez ve Next.js'in sunucu eylemlerindeki Origin kontrolü. |

## Bilinen sınırlılıklar

- CSP'de `style-src 'unsafe-inline'` açıktır; temalar satır içi CSS değişkeni kullanır. Renkler bu yüzden yalnızca `#RRGGBB` kabul eder.
- `TRUST_PROXY=0` iken IP bazlı sınır çalışmaz, yalnızca hesap bazlı sınır çalışır. Canlıda vekil arkasında `1` yapılmalıdır.
- Gönderilmeyi bekleyen e-postanın gövdesi (bağlantı dahil) veritabanında durur; gönderilince silinir.
- E-posta en az bir kez gönderilir: işçi gönderimden hemen sonra çökerse aynı e-posta yinelenebilir.
- Sıkıştırılmış nesne içine gizlenmiş PDF betiklerini imza taraması yakalamaz; canlıda `CLAMAV_HOST` tanımlanmalıdır. Gerçek clamd ile denenmedi, protokol taklit sunucuyla test edildi.
- GitHub özeti sahte yanıtlarla test edildi; gerçek API ile henüz denenmedi.
- Seçim ön izlemesi sıralamayı, kendi puanını henüz vermemiş organizatöre de gösterir.
- `npm audit`, yalnızca geliştirmede kullanılan `drizzle-kit` altındaki eski `esbuild` için orta düzey uyarı verir; üretim bağımlılıklarında uyarı yoktur.
