# Tasarım sistemi

Koyu zemin, fosforlu yeşil vurgu ve geniş, büyük harfli başlıklar: oyun stüdyosu dili. Renkler `src/app/globals.css` değişkenlerinden gelir; bileşenlerde renk kodu yazılmaz.

| Rol | Koyu tema | Açık tema | Değişken |
|---|---|---|---|
| Arka plan | `#0B0D16` | `#F6F7F2` | `--ground` |
| Kart | `#12151F` | `#FFFFFF` | `--surface` |
| Vurgu: eylem, etkin öğe, veri | `#C8FA2C` | `#4C6A00` | `--brand` |
| Dolu fosforlu yüzey | `#C8FA2C` | `#C8FA2C` | `--lime` |
| Bilgi etiketi | `#5685FF` | `#2F5BDB` | `--info` |
| Metin / ikincil metin | `#F8FAFC` / `#9AA3B5` | `#0B0D16` / `#555D6E` | `--ink` / `--muted` |

Başlık yazı tipi Archivo (geniş kesim), gövde Inter. Fosforlu yeşil açık zeminde okunmadığı için açık temada koyu tonu kullanılır.

## Markaya özgü parçalar

- **Küp** (`voxel-cube.tsx`): çerçeve içinde piksellerden kurulu oyun kolu. Etkinliğin kendi rengini alır, imleci izler, tıklanınca dağılıp toplanır. Kütüphanesizdir.
- **Karakter sahnesi** (`scroll-character.tsx`): bize özel 3B karakter ve oyun kolu. Blender ile `tasarim/karakter.py` betiğinden 36 kare çizilir, `public/karakter` içinde durur (1,4 MB, bölüme yaklaşınca yüklenir). Kaydırdıkça karakter döner, el sallar ve gözlüğündeki ifade değişir. Yeniden çizmek için: `python tasarim/karakter.py klasör karakter 36 880 28`.
- **Buzlu cam** (`.glass`): üst menü ve rozetler.
- **Başlık** (`headline.tsx`): iki renkli, kaydırdıkça sözcük sözcük aydınlanır. Yalnızca CSS kullanır; desteklemeyen tarayıcı başlığı doğrudan gösterir.
- **Köşeli hücre** (`.cell`), **ızgara zemin** (`.grid-floor`), **piksel arazi** (`terrain.tsx`) ve **seviye çubuğu** (`PhaseSteps`).
- **Üniversite logosu** (`uni-logo.tsx`): yalnızca resmî dosyadan gelir. `public/baun-logo.svg` veya `public/baun-logo.png` yoksa etkinliğin kendi işareti görünür. Logonun rengi ve oranı değiştirilmez.

## Kurallar

- Büyük harfli başlık herkese açık sayfalardadır. Panelde aynı renkler ve yazı tipi sakin kullanılır.
- Sürekli hareket yalnızca küp, ızgara zemin ve imleç izindedir. Küp ekran dışında durur; `prefers-reduced-motion` hepsini kapatır.
- Dokunma hedefi telefonda en az 44 px'tir.
