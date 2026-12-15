# Mimari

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
| Organizatör atama, etkinlik oluşturma | ✓ | | | | |
| Hesaplar, e-posta kuyruğu, denetim kaydı | ✓ | | | | |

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
| XSS ve CSRF | İsteğe özel nonce'lu CSP; `SameSite=Lax` çerez ve Next.js'in sunucu eylemlerindeki Origin kontrolü. |

## Bilinen sınırlılıklar

- CSP'de `style-src 'unsafe-inline'` açıktır; temalar satır içi CSS değişkeni kullanır. Renkler bu yüzden yalnızca `#RRGGBB` kabul eder.
- `TRUST_PROXY=0` iken IP bazlı sınır çalışmaz, yalnızca hesap bazlı sınır çalışır. Canlıda vekil arkasında `1` yapılmalıdır.
- Gönderilmeyi bekleyen e-postanın gövdesi (bağlantı dahil) veritabanında durur; gönderilince silinir.
- E-posta en az bir kez gönderilir: işçi gönderimden hemen sonra çökerse aynı e-posta yinelenebilir.
- `npm audit`, yalnızca geliştirmede kullanılan `drizzle-kit` altındaki eski `esbuild` için orta düzey uyarı verir; üretim bağımlılıklarında uyarı yoktur.
