import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, type Executor } from "@/server/db";
import { files } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

export const MAX_TRANSCRIPT = 10 * 1024 * 1024;
export type Upload = { name: string; bytes: Buffer };

const invalid = (message: string) => new AppError("INVALID", message, { transcript: message });
const locate = (key: string) => path.join(path.resolve(env().STORAGE_DIR), key);

/** Uzantıya ya da tarayıcının bildirdiği türe güvenilmez; içeriğe bakılır. */
export function assertSafePdf({ bytes }: Upload) {
  if (!bytes.length) throw invalid("Transkript dosyası boş.");
  if (bytes.length > MAX_TRANSCRIPT) throw invalid("Transkript en fazla 10 MB olabilir.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-" || !bytes.subarray(-2048).includes("%%EOF"))
    throw invalid("Transkript geçerli bir PDF dosyası olmalı.");
  // PDF adlarında #4A gibi kaçışlar kullanılabilir; aramadan önce çözülür.
  const text = bytes.toString("latin1").replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia)\b/.test(text))
    throw invalid("Bu PDF çalıştırılabilir içerik barındırıyor. OBS'den indirdiğiniz dosyayı değiştirmeden yükleyin.");
}

/** clamd INSTREAM protokolü. */
export function scan(bytes: Buffer, address: string): Promise<boolean> {
  const [host, port] = address.split(":");
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port ?? 3310), host);
    let reply = "";
    socket.setTimeout(15_000, () => socket.destroy(new Error("ClamAV zaman aşımı")));
    socket.on("error", reject);
    socket.on("data", (d) => { reply += d; });
    socket.on("close", () => (reply.includes("FOUND") ? resolve(false) : /stream: OK/.test(reply) ? resolve(true) : reject(new Error("ClamAV yanıtı anlaşılamadı"))));
    socket.on("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write("zINSTREAM\0");
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
  });
}

/** Önce diske yazar, sonra kaydı döndürür. Çağıran taraf transaction geri alınırsa discard() çağırır. */
export async function storePdf(upload: Upload) {
  assertSafePdf(upload);
  const { CLAMAV_HOST } = env();
  if (CLAMAV_HOST) {
    const clean = await scan(upload.bytes, CLAMAV_HOST).catch(() => { throw invalid("Dosya şu anda taranamıyor. Birkaç dakika sonra yeniden deneyin."); });
    if (!clean) throw invalid("Dosya zararlı içerik nedeniyle reddedildi.");
  }
  const storageKey = `${randomUUID()}.pdf`;
  await mkdir(locate(""), { recursive: true, mode: 0o700 });
  await writeFile(locate(storageKey), upload.bytes, { mode: 0o600, flag: "wx" });
  return {
    record: {
      storageKey, mime: "application/pdf", size: upload.bytes.length, sha256: createHash("sha256").update(upload.bytes).digest("hex"),
      originalName: upload.name.replace(/[^\p{L}\p{N}. _-]/gu, "_").slice(0, 120) || "transkript.pdf",
    },
    discard: () => rm(locate(storageKey), { force: true }),
  };
}

export async function readStored(fileId: string) {
  const [file] = await db().select().from(files).where(eq(files.id, fileId));
  if (!file) throw new AppError("NOT_FOUND", "Dosya bulunamadı.");
  try {
    return { file, bytes: await readFile(locate(file.storageKey)) };
  } catch {
    throw new AppError("NOT_FOUND", "Dosya bulunamadı.");
  }
}

/** Kaydı siler; diskteki dosya, transaction tamamlandıktan sonra dönen işlevle silinir. */
export async function deleteRecord(tx: Executor, fileId: string) {
  const [file] = await tx.delete(files).where(eq(files.id, fileId)).returning();
  return () => (file ? rm(locate(file.storageKey), { force: true }) : Promise.resolve());
}
