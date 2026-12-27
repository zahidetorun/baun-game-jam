import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BlobNotFoundError, del, get, list, put } from "@vercel/blob";
import { env } from "@/server/env";

/**
 * Yüklenen dosyaların deposu. Sunucuda ve geliştirmede STORAGE_DIR klasörüdür. Vercel'de kalıcı disk olmadığı
 * için, BLOB_READ_WRITE_TOKEN tanımlıysa özel (private) Vercel Blob kullanılır; dosyalar yine yalnızca uygulamadan okunur.
 */
export const usesBlob = () => !!env().BLOB_READ_WRITE_TOKEN;
const access = () => ({ access: "private" as const, token: env().BLOB_READ_WRITE_TOKEN });

export const locate = (key: string) => path.join(path.resolve(env().STORAGE_DIR), key);

/** İşlenirken kullanılan geçici dosya yolu. Diskte, taşıma tek adımda bitsin diye depoyla aynı klasördedir. */
export async function temporaryPath() {
  const folder = usesBlob() ? path.join(tmpdir(), "baun-gecici") : locate("");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return path.join(folder, `${randomUUID()}.tmp`);
}

/** Baytları ya da geçici bir dosyayı depoya koyar. Var olan anahtarın üzerine yazmaz. */
export async function saveObject(key: string, source: Buffer | string, mime: string) {
  if (usesBlob()) {
    const body = typeof source === "string" ? createReadStream(source) : source;
    await put(key, body, { ...access(), contentType: mime, addRandomSuffix: false, allowOverwrite: false });
  } else if (typeof source === "string") await rename(source, locate(key));
  else {
    await mkdir(path.dirname(locate(key)), { recursive: true, mode: 0o700 });
    await writeFile(locate(key), source, { mode: 0o600, flag: "wx" });
  }
}

/** Akışın start ile end (dahil) arasındaki baytları. */
function slice(stream: ReadableStream<Uint8Array>, start: number, end: number) {
  let at = 0;
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const part = chunk.subarray(Math.max(0, start - at), Math.max(0, end + 1 - at));
        at += chunk.length;
        if (part.length) controller.enqueue(part);
        if (at > end) controller.terminate();
      },
    }),
  );
}

type Opened = { stream: ReadableStream<Uint8Array>; size: number; start: number; end: number; partial: boolean };
/** Dosyayı akış olarak açar; yoksa null döner. Aralık dosyanın dışındaysa "range" döner. */
export async function openObject(
  key: string,
  range?: { start: number; end?: number },
): Promise<Opened | "range" | null> {
  if (!usesBlob()) {
    const handle = await open(locate(key)).catch(() => null);
    if (!handle) return null;
    const { size } = await handle.stat();
    await handle.close();
    const start = range?.start ?? 0,
      end = Math.min(range?.end ?? size - 1, size - 1);
    if (range && start > end) return "range";
    const stream = Readable.toWeb(createReadStream(locate(key), { start, end })) as ReadableStream;
    return { stream, size, start, end, partial: !!range };
  }
  const headers: Record<string, string> = { "accept-encoding": "identity" };
  if (range) headers.range = `bytes=${range.start}-${range.end ?? ""}`;
  const found = await get(key, { ...access(), headers }).catch((error: Error) => {
    if (error instanceof BlobNotFoundError) return null;
    if (range && error.message.includes("416")) return "range" as const;
    throw error;
  });
  if (!found || found === "range") return found;
  if (found.statusCode !== 200) return null;
  const part = found.headers.get("content-range")?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
  if (!part && range) {
    // Depo aralığı uygulamadıysa istenen bölüm burada kesilir; video ileri sarma buna dayanır.
    const size = found.blob.size,
      end = Math.min(range.end ?? size - 1, size - 1);
    if (range.start > end) {
      await found.stream.cancel();
      return "range";
    }
    return { stream: slice(found.stream, range.start, end), start: range.start, end, size, partial: true };
  }
  return part
    ? { stream: found.stream, start: Number(part[1]), end: Number(part[2]), size: Number(part[3]), partial: true }
    : { stream: found.stream, start: 0, end: found.blob.size - 1, size: found.blob.size, partial: false };
}

export async function readObject(key: string): Promise<Buffer | null> {
  if (!usesBlob()) return readFile(locate(key)).catch(() => null);
  const found = await openObject(key);
  return found && found !== "range" ? Buffer.from(await new Response(found.stream).arrayBuffer()) : null;
}

/** Depodaki dosyanın diskteki yolu. Blob kullanılıyorsa geçici klasöre indirilir ve release() ile silinir. */
export async function borrowObject(key: string) {
  if (!usesBlob()) return { file: locate(key), release: async () => {} };
  const found = await openObject(key);
  if (!found || found === "range") throw new Error("Depoda dosya bulunamadı.");
  const file = await temporaryPath(),
    release = () => rm(file, { force: true });
  try {
    await pipeline(Readable.fromWeb(found.stream as never), createWriteStream(file, { mode: 0o600 }));
  } catch (error) {
    await release();
    throw error;
  }
  return { file, release };
}

export async function removeObject(key: string) {
  if (usesBlob()) await del(key, { token: env().BLOB_READ_WRITE_TOKEN });
  else await rm(locate(key), { force: true });
}

/** Tarayıcıdan doğrudan depoya giden yüklemelerin klasörü (yalnızca Blob). */
export const INCOMING = "gelen/";
/** Bir günden eski, tamamlanmamış doğrudan yüklemelerin anahtarları. */
export async function staleIncoming() {
  if (!usesBlob()) return [];
  const { blobs } = await list({ prefix: INCOMING, limit: 1000, token: env().BLOB_READ_WRITE_TOKEN });
  return blobs.filter((b) => b.uploadedAt.getTime() < Date.now() - 86_400_000).map((b) => b.pathname);
}

/** Açılmış oyunların klasörü. Blob kullanılırken /tmp içinde bir önbellektir: silinirse arşivden yeniden açılır. */
export const playRoot = () => (usesBlob() ? path.join(tmpdir(), "baun-oyun") : locate("play"));
export async function clearPlayCache(except: string) {
  for (const name of await readdir(playRoot()).catch(() => []))
    if (!name.startsWith(except)) await rm(path.join(playRoot(), name), { recursive: true, force: true });
}
