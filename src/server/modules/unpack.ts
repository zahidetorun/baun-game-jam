import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

const MAX_FILES = 3000,
  MAX_TOTAL = 400 * 1024 * 1024,
  MAX_RATIO = 200;
const ALLOWED =
  /\.(html?|js|mjs|css|json|wasm|data|unityweb|symbols|png|jpe?g|gif|webp|avif|svg|ico|mp3|ogg|wav|m4a|aac|opus|mp4|webm|ttf|otf|woff2?|txt|md|xml|csv|glb|gltf|bin|pck|atlas|fnt|glsl|map|mem|br|gz)$/i;
export class UnpackError extends Error {}

/**
 * HTML5 oyun arşivini açar. Yol kaçışı (zip slip), sembolik bağlantı, şifreli girdi, aşırı büyüme (zip bomb)
 * ve statik web dışındaki dosyalar reddedilir. Hata olursa yarım klasör kalmaz. Kök index.html'in yolu döner.
 */
export async function unpackGame(zipFile: string, target: string): Promise<string> {
  const temporary = `${target}.tmp`;
  await rm(temporary, { recursive: true, force: true });
  await mkdir(temporary, { recursive: true });
  try {
    const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
      yauzl.open(zipFile, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (e, z) =>
        e ? reject(new UnpackError("Arşiv açılamadı.")) : resolve(z),
      ),
    );
    const names: string[] = [];
    let total = 0;
    await new Promise<void>((resolve, reject) => {
      const fail = (error: unknown) => {
        zip.close();
        const full = (error as NodeJS.ErrnoException).code === "ENOSPC";
        reject(error instanceof UnpackError || full ? error : new UnpackError("Arşiv açılamadı."));
      };
      zip.on("error", fail);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        (async () => {
          const name = entry.fileName;
          if (/^__MACOSX\/|(^|\/)(\.DS_Store|Thumbs\.db)$/.test(name) || name.endsWith("/")) return;
          if (names.length >= MAX_FILES) throw new UnpackError(`Arşivde en fazla ${MAX_FILES} dosya olabilir.`);
          const full = path.resolve(temporary, name);
          if (!full.startsWith(path.resolve(temporary) + path.sep) || name.includes("\\") || name.includes("\0"))
            throw new UnpackError("Arşivde geçersiz bir dosya yolu var.");
          if (((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000)
            throw new UnpackError("Arşivde sembolik bağlantı olamaz.");
          if (entry.generalPurposeBitFlag & 1) throw new UnpackError("Şifreli arşiv kabul edilmez.");
          if (!ALLOWED.test(name))
            throw new UnpackError(
              `Tarayıcıda oynanan oyunda bu dosyaya izin verilmez: ${path.basename(name).slice(0, 60)}`,
            );
          if (
            entry.compressedSize > 0 &&
            entry.uncompressedSize / entry.compressedSize > MAX_RATIO &&
            entry.uncompressedSize > 10 * 1024 * 1024
          )
            throw new UnpackError("Arşiv açılınca aşırı büyüyor.");
          await mkdir(path.dirname(full), { recursive: true });
          const source = await new Promise<NodeJS.ReadableStream>((ok, no) =>
            zip.openReadStream(entry, (e, s) => (e ? no(e) : ok(s))),
          );
          // Bildirilen boyuta güvenilmez; açılan gerçek bayt sayılır.
          const meter = new Transform({
            transform(chunk: Buffer, _, done) {
              total += chunk.length;
              done(total > MAX_TOTAL ? new UnpackError("Arşiv açılınca 400 MB sınırını aşıyor.") : null, chunk);
            },
          });
          await pipeline(source, meter, createWriteStream(full, { flags: "wx" }));
          names.push(name);
        })().then(() => zip.readEntry(), fail);
      });
      zip.readEntry();
    });
    const index = names
      .filter((n) => /(^|\/)index\.html$/i.test(n))
      .sort((a, b) => a.split("/").length - b.split("/").length)[0];
    if (!index || index.split("/").length > 2) throw new UnpackError("Arşivin kökünde index.html bulunamadı.");
    await rm(target, { recursive: true, force: true });
    await rename(temporary, target);
    return index;
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
}
