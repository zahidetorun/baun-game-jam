# Tasarım sistemi: Academic Technology × Indie Game Studio

Koyu tema önceliklidir. Bütün renkler `src/app/globals.css` içindeki değişkenlerden gelir; bileşenlerde renk kodu yazılmaz.

| Rol | Koyu tema | Değişken |
|---|---|---|
| Arka plan | `#101827` | `--ground` |
| Kart | `#192638` | `--surface` |
| Ana vurgu: eylem, etkin öğe, ilerleme | `#20D6C7` | `--brand` |
| İkincil vurgu: veri, bilgi etiketi | `#5685FF` | `--info` |
| Ana metin | `#F8FAFC` | `--ink` |
| İkincil metin | `#94A3B8` | `--muted` |

Başlık yazı tipi Space Grotesk, gövde Inter. Açık tema, aynı iki vurgunun beyaz zeminde okunan tonlarını kullanır (ödev her iki temayı da istiyor).

## Markaya özgü parçalar

- **Piksel arazi** (`components/terrain.tsx`): etkinliğin adından, etkinliğin kendi renkleriyle üretilir. Aynı ad hep aynı manzarayı verir; görsel yüklenmemiş etkinliğin de kendi kapağı olur.
- **Seviye çubuğu** (`PhaseSteps`): dört aşama, her biri sekiz blok. Dolan bloklar aşamada geçen süreyi gösterir.
- **İşaret** (`Mark`): piksellerden bir dağ ve tepesinde bayrak.

## Kurallar

- Turkuaz yalnızca eylem ve durum içindir; grafikler mavidir. Tek serili grafikte açıklama kutusu yoktur, değerler tabloda da okunur.
- Kartlarda gölge ve renk geçişi yoktur; 1 px kenarlık kullanılır.
- Hareket yalnızca kişinin eylemine yanıt verir (çekmece, düğme, kart). Arazideki birkaç ışık yavaşça yanıp söner; `prefers-reduced-motion` hepsini kapatır.
- Dokunma hedefi telefonda en az 44 px'tir.
