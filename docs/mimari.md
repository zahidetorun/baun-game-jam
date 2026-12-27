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

## Vercel düzeni

Kod tek, düzen ikidir. `src/server/storage.ts` dosyaları `BLOB_READ_WRITE_TOKEN` varsa özel Vercel Blob'a, yoksa diske yazar; servisler farkı bilmez. İşlerin listesi `src/server/jobs.ts` içindedir: sunucuda `scripts/worker.ts` sürekli döner, Vercel'de `kick.ts` yanıttan sonra zamanı gelenleri başlatır. Sıra `job_runs` tablosunda tek SQL ifadesiyle alınır, bu yüzden aynı iş iki istekte birden çalışmaz. Oyunları iki düzende de `src/server/play.ts` sunar; Vercel'de `proxy.ts` oyun adresine gelen isteği çerezlerini atarak oraya yönlendirir. Ayrıntı: [Vercel'de yayınlama](vercel.md).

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
  signups { uuid id PK
    text token_hash UK
    text email
    text code_hash
    int attempts }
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
    timestamptz anonymized_at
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

### Eğitim, yoklama ve hakediş

```mermaid
erDiagram
  events ||--o{ creative_inputs : ""
  events ||--o{ email_templates : ""
  events ||--o{ event_settings : ""
  events ||--o{ notifications : ""
  events ||--o{ pay_rates : ""
  events ||--o{ trainings : ""
  files ||--o{ training_materials : ""
  pay_entries ||--o{ pay_corrections : ""
  training_questions ||--o{ training_answers : ""
  trainings ||--o{ attendance : ""
  trainings ||--o{ attendance_codes : ""
  trainings ||--o{ attendance_history : ""
  trainings ||--o{ pay_entries : ""
  trainings ||--o{ pay_rates : ""
  trainings ||--o{ training_feedback : ""
  trainings ||--o{ training_materials : ""
  trainings ||--o{ training_questions : ""
  trainings ||--o{ training_staff : ""
  users ||--o{ attendance : ""
  users ||--o{ attendance_codes : ""
  users ||--o{ attendance_history : ""
  users ||--o{ creative_inputs : ""
  users ||--o{ notifications : ""
  users ||--o{ pay_corrections : ""
  users ||--o{ pay_entries : ""
  users ||--o{ pay_rates : ""
  users ||--o{ training_answers : ""
  users ||--o{ training_feedback : ""
  users ||--o{ training_materials : ""
  users ||--o{ training_questions : ""
  users ||--o{ training_staff : ""
```

### Takım, yarışma ve jüri

```mermaid
erDiagram
  awards ||--o{ award_winners : ""
  events ||--o{ awards : ""
  events ||--o{ event_results : ""
  events ||--o{ game_results : ""
  events ||--o{ games : ""
  events ||--o{ jam_extensions : ""
  events ||--o{ jam_themes : ""
  events ||--o{ jury_criteria : ""
  events ||--o{ team_runs : ""
  events ||--o{ teams : ""
  events ||--o{ vote_links : ""
  events ||--o{ votes : ""
  files ||--o{ devlogs : ""
  files ||--o{ game_shots : ""
  files ||--o{ game_versions : ""
  files ||--o{ games : ""
  files ||--o{ teams : ""
  games ||--o{ award_winners : ""
  games ||--o{ awards : ""
  games ||--o{ game_results : ""
  games ||--o{ game_shots : ""
  games ||--o{ game_versions : ""
  games ||--o{ jury_reviews : ""
  games ||--o{ vote_links : ""
  games ||--o{ votes : ""
  jury_criteria ||--o{ awards : ""
  jury_criteria ||--o{ jury_scores : ""
  jury_reviews ||--o{ jury_scores : ""
  support_requests ||--o{ support_messages : ""
  teams ||--o{ devlogs : ""
  teams ||--o{ games : ""
  teams ||--o{ jam_extensions : ""
  teams ||--o{ support_requests : ""
  teams ||--o{ team_members : ""
  teams ||--o{ team_tasks : ""
  users ||--o{ devlogs : ""
  users ||--o{ event_results : ""
  users ||--o{ game_versions : ""
  users ||--o{ jam_extensions : ""
  users ||--o{ jury_reviews : ""
  users ||--o{ support_messages : ""
  users ||--o{ support_requests : ""
  users ||--o{ team_members : ""
  users ||--o{ team_runs : ""
  users ||--o{ team_tasks : ""
```

### Topluluk ve organizasyon

```mermaid
erDiagram
  albums ||--o{ media_posts : ""
  awards ||--o{ certificates : ""
  events ||--o{ albums : ""
  events ||--o{ announcements : ""
  events ||--o{ budget_items : ""
  events ||--o{ certificate_templates : ""
  events ||--o{ certificates : ""
  events ||--o{ equipment : ""
  events ||--o{ event_assets : ""
  events ||--o{ event_faqs : ""
  events ||--o{ meals : ""
  events ||--o{ media_posts : ""
  events ||--o{ org_tasks : ""
  events ||--o{ sponsors : ""
  events ||--o{ workspaces : ""
  files ||--o{ event_assets : ""
  files ||--o{ media_posts : ""
  files ||--o{ sponsors : ""
  media_comments ||--o{ media_reports : ""
  media_posts ||--o{ media_comments : ""
  media_posts ||--o{ media_likes : ""
  media_posts ||--o{ media_reports : ""
  media_posts ||--o{ media_tags : ""
  teams ||--o{ equipment : ""
  teams ||--o{ media_tags : ""
  teams ||--o{ workspaces : ""
  users ||--o{ announcements : ""
  users ||--o{ certificates : ""
  users ||--o{ media_comments : ""
  users ||--o{ media_likes : ""
  users ||--o{ media_posts : ""
  users ||--o{ media_reports : ""
  users ||--o{ media_tags : ""
  users ||--o{ org_tasks : ""
```

Veritabanının kendisinin koruduğu kurallar: etkinlikte tek başvuru, eğitimde tek yoklama, kişi başına tek oy, kişi–tür–ödül başına tek belge (benzersizlik); arşivlenen etkinlik, onaylı hakediş, onaylı jüri puanı, kesinleşen sürüm, oylar ve denetim kaydı (trigger).

## Yetki matrisi

Kaynağı `src/server/auth/permissions.ts`. Etkinlik rolleri yalnızca atandıkları etkinlikte geçerlidir.

| İşlem | Yönetici | Organizatör | Eğitmen | Yardımcı | Jüri | Katılımcı | Ziyaretçi |
|---|---|---|---|---|---|---|---|
| Yayındaki etkinliği, yayımlanmış oyunu ve herkese açık medyayı görme | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Etkinlik alanı: program, duyuru (kendi rolü), medya paylaşma | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Etkinlik, tema, kurallar, ekip, yayınlama, arşivleme | ✓ | ✓ | | | | | |
| Başvuru ve transkript inceleme, puanlama, seçim | ✓ | ✓ | | | | | |
| Eğitim planlama, ücret tarifesi, hakediş onayı | ✓ | ✓ (kendisininkini onaylayamaz) | | | | | |
| Materyal ekleme, soru yanıtlama, yoklama alma, süre girme | ✓ | ✓ | kendi eğitimi | kendi eğitimi | | | |
| Hakediş görme | ✓ | ✓ | kendi | kendi | | | |
| Devam durumu | ✓ | ✓ | kendi eğitimi | kendi eğitimi | | kendi | |
| Takım kurma, tema, süre uzatma, oyun yayınlama | ✓ | ✓ | | | | | |
| Takım alanı, görev, oyun teslimi | izler | izler | izler | izler | izler | kendi takımı | |
| Destek talebi yanıtlama | ✓ | ✓ | ✓ | ✓ | | | |
| Jüri puanı verme | | | | | ✓ (kendi) | | |
| Kriter, ödül, sonucu kesinleştirme | ✓ | ✓ | | | | | |
| Duyuru, moderasyon, belge, bütçe, rapor | ✓ | ✓ | | | | | |
| Belge indirme | ✓ | ✓ | kendi | kendi | kendi | kendi | |
| Oy verme | ✓ | ✓ | ✓ | ✓ | ✓ | kendi oyunu hariç | e-posta doğrulayarak |
| Hesaplar, etkinlik açma, organizatör atama, fakülteler, e-posta kuyruğu, denetim | ✓ | | | | | | |

Başvuru sahibi yalnızca kendi başvurusunu görür. Bir kişi birden çok role sahip olabilir; yetkiler toplanır.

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
| Zararlı transkript | İçerik imzası, 10 MB sınırı (Vercel'de 4 MB), etkin PDF içeriği taraması, isteğe bağlı ClamAV; rastgele adla web kökü dışında saklanır, yalnızca indirilir, her açılış kaydedilir. |
| GitHub kapalıysa? | Yalnızca düğmeyle çağrılır, 5 saniyede vazgeçer, son özet durur. |
| Excel'de formül enjeksiyonu | `=`, `+`, `-`, `@` ile başlayan CSV hücreleri metne çevrilir. |
| Süre bitiminde gelen teslim kabul edilir mi? | Saat veritabanındadır; son tarih hem serviste hem trigger'da denetlenir. |
| Yüklenen oyun oturumu çalabilir mi? | Oyunlar ayrı alan adında ve `allow-same-origin` olmadan çalışır; kökeni `null` olur. |
| Ziyaretçi birden çok oy verebilir mi? | E-posta doğrulanır, adres sadeleştirilip anahtarlı özeti alınır, özet etkinlikte tekildir. Çok sayıda gerçek posta kutusu olan biri yine de birden çok oy verebilir. |
| Belge metni sonradan değişir mi? | Basılan metin belgeyle saklanır; ad veya şablon değişse de belge aynı kalır. |
| Rapor Excel'de formül çalıştırır mı? | XLSX hücreleri satır içi metindir; CSV hücreleri etkisizleştirilir. |
| Geçmiş etkinlik nasıl sabit kalır? | Her kayıt kendi etkinliğine bağlıdır; arşivlenen etkinliğe yazma serviste reddedilir. |
| Sayfalar nasıl hızlanır? | Ana sayfa ve etkinlik sayfasının herkese açık verisi 10 saniye bellekte paylaşılır; panelde bir değişiklik olunca boşaltılır. Görseller WebP ve küçük sürümle, ETag ile sunulur. |
| XSS ve CSRF | İsteğe özel nonce'lu CSP; `SameSite=Lax` çerez ve Next.js'in sunucu eylemlerindeki Origin kontrolü. |

## Bilinen sınırlılıklar

- `APP_SECRET` değişirse kişisel bilgisi silinmiş eski başvurular aynı öğrencinin yeni başvurusuyla eşleşmez.
- CSP'de `style-src-attr 'unsafe-inline'` açıktır; temalar `style` özniteliğinde CSS değişkeni kullanır. Renkler bu yüzden yalnızca `#RRGGBB` kabul eder.
- `TRUST_PROXY=0` iken IP bazlı sınır çalışmaz, yalnızca hesap bazlı sınır çalışır. Canlıda vekil arkasında `1` yapılmalıdır.
- Gönderilmeyi bekleyen e-postanın gövdesi (bağlantı dahil) veritabanında durur; gönderilince silinir.
- E-posta en az bir kez gönderilir: işçi gönderimden hemen sonra çökerse aynı e-posta yinelenebilir.
- Sıkıştırılmış nesne içine gizlenmiş PDF betiklerini imza taraması yakalamaz; canlıda `CLAMAV_HOST` tanımlanmalıdır.
- Seçim ön izlemesi sıralamayı, kendi puanını henüz vermemiş organizatöre de gösterir.
- `npm audit`, yalnızca geliştirmede kullanılan `drizzle-kit` altındaki eski `esbuild` için orta düzey uyarı verir; üretim bağımlılıklarında uyarı yoktur.
- İşlem önbelleği süreç içindedir; uygulama birden çok kopya çalışırsa diğer kopyalar değişikliği en geç 10 saniyede görür.
- Docker imajı ve `deploy/compose.yml` yapılandırması doğrulandı, ancak imaj bu ortamda derlenip canlıda çalıştırılmadı.
