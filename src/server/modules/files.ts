import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import sharp from "sharp";
import { can, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { files } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

const MB = 1024 * 1024;
export const MAX_TRANSCRIPT = 10 * MB;
export type Upload = { name: string; bytes: Buffer };
export type FileRow = typeof files.$inferSelect;
type Kind = "image" | "video" | "document" | "game";
export const LIMITS: Record<Kind, { max: number; label: string; extensions: readonly string[] }> = {
  image: { max: 10 * MB, label: "PNG, JPEG veya WebP, en fazla 10 MB", extensions: ["png", "jpg", "jpeg", "webp"] },
  video: { max: 100 * MB, label: "MP4 veya WebM, en fazla 100 MB", extensions: ["mp4", "webm"] },
  document: {
    max: 25 * MB,
    label: "PDF, PPTX, DOCX, XLSX, ZIP, TXT veya MD, en fazla 25 MB",
    extensions: ["pdf", "pptx", "docx", "xlsx", "zip", "txt", "md"],
  },
  game: { max: 100 * MB, label: "ZIP, en fazla 100 MB", extensions: ["zip"] },
};
const MIME: Record<string, string> = {
  pdf: "application/pdf",
  zip: "application/zip",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  mp4: "video/mp4",
  webm: "video/webm",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const locate = (key: string) => path.join(path.resolve(env().STORAGE_DIR), key);
const cleanName = (name: string, fallback: string) =>
  name.replace(/[^\p{L}\p{N}. _-]/gu, "_").slice(0, 120) || fallback;
const ensureStorage = () => mkdir(locate(""), { recursive: true, mode: 0o700 });

/** Uzantıya ya da tarayıcının bildirdiği türe güvenilmez; içeriğe bakılır. */
export function assertSafePdf(
  { bytes }: Upload,
  invalid = (message: string) => new AppError("INVALID", message, { transcript: message }),
) {
  if (!bytes.length) throw invalid("Dosya boş.");
  if (bytes.length > 25 * MB) throw invalid("Dosya çok büyük.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-" || !bytes.subarray(-2048).includes("%%EOF"))
    throw invalid("Transkript geçerli bir PDF dosyası olmalı.");
  // PDF adlarında #4A gibi kaçışlar kullanılabilir; aramadan önce çözülür.
  const text = bytes
    .toString("latin1")
    .replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia)\b/.test(text))
    throw invalid("Bu PDF çalıştırılabilir içerik barındırıyor. Dosyayı değiştirmeden, indirdiğiniz hâliyle yükleyin.");
}

/** clamd INSTREAM protokolü; dosyayı belleğe almadan akıtır. */
export function scan(source: Buffer | string, address: string): Promise<boolean> {
  const [host, port] = address.split(":");
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port ?? 3310), host);
    let reply = "";
    socket.setTimeout(60_000, () => socket.destroy(new Error("ClamAV zaman aşımı")));
    socket.on("error", reject);
    socket.on("data", (d) => {
      reply += d;
    });
    socket.on("close", () =>
      reply.includes("FOUND")
        ? resolve(false)
        : /stream: OK/.test(reply)
          ? resolve(true)
          : reject(new Error("ClamAV yanıtı anlaşılamadı")),
    );
    socket.on("connect", async () => {
      const send = (chunk: Buffer) => {
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        return socket.write(chunk);
      };
      try {
        socket.write("zINSTREAM\0");
        if (typeof source === "string") {
          for await (const chunk of createReadStream(source))
            if (!send(chunk as Buffer)) await new Promise((r) => socket.once("drain", r));
        } else send(source);
        socket.write(Buffer.alloc(4));
      } catch (error) {
        socket.destroy(error as Error);
      }
    });
  });
}
async function assertClean(source: Buffer | string, invalid: (m: string) => AppError) {
  const { CLAMAV_HOST } = env();
  if (!CLAMAV_HOST) return;
  const clean = await scan(source, CLAMAV_HOST).catch(() => {
    throw invalid("Dosya şu anda taranamıyor. Birkaç dakika sonra yeniden deneyin.");
  });
  if (!clean) throw invalid("Dosya zararlı içerik nedeniyle reddedildi.");
}

/** Transkript: önce diske yazar, sonra kaydı döndürür. Çağıran taraf transaction geri alınırsa discard() çağırır. */
export async function storePdf(upload: Upload) {
  const invalid = (message: string) => new AppError("INVALID", message, { transcript: message });
  if (upload.bytes.length > MAX_TRANSCRIPT) throw invalid("Transkript en fazla 10 MB olabilir.");
  assertSafePdf(upload, invalid);
  await assertClean(upload.bytes, invalid);
  const storageKey = `${randomUUID()}.pdf`;
  await ensureStorage();
  await writeFile(locate(storageKey), upload.bytes, { mode: 0o600, flag: "wx" });
  return {
    record: {
      storageKey,
      mime: "application/pdf",
      size: upload.bytes.length,
      sha256: createHash("sha256").update(upload.bytes).digest("hex"),
      originalName: cleanName(upload.name, "transkript.pdf"),
    },
    discard: () => rm(locate(storageKey), { force: true }),
  };
}

const bad = (message: string) => new AppError("INVALID", message);

async function head(file: string, length: number) {
  const handle = await open(file);
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
async function inspect(kind: Kind, extension: string, file: string) {
  const start = await head(file, 4096);
  const zip = start.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]));
  if (kind === "video") {
    const ok =
      extension === "mp4"
        ? start.subarray(4, 8).toString("latin1") === "ftyp"
        : start.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if (!ok) throw bad("Video dosyasının içeriği uzantısıyla uyuşmuyor.");
  } else if (extension === "pdf") assertSafePdf({ name: "", bytes: await readFile(file) }, bad);
  else if (extension === "txt" || extension === "md") {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(await readFile(file));
    } catch {
      throw bad("Metin dosyası UTF-8 olmalı.");
    }
    if (start.includes(0)) throw bad("Metin dosyası beklenirken ikili içerik bulundu.");
  } else if (!zip) throw bad("Dosyanın içeriği uzantısıyla uyuşmuyor.");
}

/** Genel yükleme: gövde diske akar, denetlenir ve "owner" kapsamında, henüz bağlanmamış olarak kaydedilir. */
export async function receiveUpload(
  actor: Actor,
  kind: Kind,
  name: string,
  body: ReadableStream<Uint8Array> | Readable,
) {
  const limit = LIMITS[kind];
  const extension = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  if (!limit.extensions.includes(extension)) throw bad(`İzin verilen türler: ${limit.label}.`);
  const { USER_QUOTA_MB, STORAGE_QUOTA_MB } = env();
  const [usage] = await db()
    .select({
      own: sql<number>`coalesce(sum(${files.size}) filter (where ${files.ownerId} = ${actor.id}), 0)::float8`,
      all: sql<number>`coalesce(sum(${files.size}), 0)::float8`,
    })
    .from(files);
  if (usage!.own >= USER_QUOTA_MB * MB) throw bad(`Yükleme kotanız (${USER_QUOTA_MB} MB) doldu.`);
  if (usage!.all >= STORAGE_QUOTA_MB * MB) throw bad("Depolama alanı doldu. Yöneticinize haber verin.");

  await ensureStorage();
  const base = randomUUID(),
    temporary = locate(`${base}.tmp`),
    hash = createHash("sha256");
  let size = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length;
      if (size > limit.max) return done(bad(`Dosya çok büyük. ${limit.label}.`));
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      body instanceof Readable ? body : Readable.fromWeb(body as never),
      meter,
      createWriteStream(temporary, { mode: 0o600, flags: "wx" }),
    );
    if (!size) throw bad("Dosya boş.");
    await assertClean(temporary, bad);
    let storageKey = `${base}.${extension}`,
      thumbKey: string | null = null,
      mime = MIME[extension] ?? "application/octet-stream";
    if (kind === "image") {
      // Yeniden kodlama: gizli yük ve konum bilgisi (EXIF) kalmaz, dosya küçülür.
      storageKey = `${base}.webp`;
      thumbKey = `${base}-k.webp`;
      mime = "image/webp";
      try {
        const image = () => sharp(temporary, { limitInputPixels: 50_000_000 }).rotate();
        const meta = await sharp(temporary).metadata();
        if (!["png", "jpeg", "webp"].includes(meta.format ?? "")) throw new Error("biçim");
        await image()
          .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toFile(locate(storageKey));
        await image()
          .resize(640, 640, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 76 })
          .toFile(locate(thumbKey));
      } catch {
        await rm(locate(storageKey), { force: true });
        throw bad("Görsel açılamadı. PNG, JPEG veya WebP yükleyin.");
      }
      size = (await stat(locate(storageKey))).size;
    } else {
      await inspect(kind, extension, temporary);
      await rename(temporary, locate(storageKey));
    }
    const [row] = await db()
      .insert(files)
      .values({
        storageKey,
        thumbKey,
        mime,
        size,
        sha256: hash.digest("hex"),
        originalName: cleanName(name, `dosya.${extension}`),
        kind,
        scope: "owner",
        ownerId: actor.id,
      })
      .returning();
    return row!;
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Yüklenen dosyayı bir kayda bağlar. Yalnızca yükleyen, yalnızca bir kez bağlayabilir. */
export async function attachFile(
  tx: Executor,
  actor: Actor,
  fileId: string,
  kind: Kind,
  place: { scope: "team" | "event" | "public"; eventId: string; teamId?: string },
) {
  const [row] = await tx
    .update(files)
    .set(place)
    .where(
      and(
        eq(files.id, fileId),
        eq(files.ownerId, actor.id),
        eq(files.scope, "owner"),
        isNull(files.eventId),
        eq(files.kind, kind),
      ),
    )
    .returning();
  if (!row) throw bad("Yüklenen dosya bulunamadı. Yeniden yükleyin.");
  return row;
}

/** scope = team için takım üyeliği, isTeamMember ile dışarıdan verilir (döngüsel bağımlılık olmasın). */
export async function readableFile(
  actor: Actor | null,
  id: string,
  isTeamMember: (actor: Actor, teamId: string) => Promise<boolean>,
) {
  const [file] = await db().select().from(files).where(eq(files.id, id));
  const allowed =
    !!file &&
    (file.scope === "public" ||
      (file.scope === "owner" &&
        !!actor &&
        (file.ownerId === actor.id || (!!file.eventId && can(actor, "media.moderate", file.eventId)))) ||
      (file.scope === "event" && !!file.eventId && can(actor, "event.member", file.eventId)) ||
      (file.scope === "team" &&
        !!actor &&
        !!file.eventId &&
        !!file.teamId &&
        (can(actor, "jam.monitor", file.eventId) || (await isTeamMember(actor, file.teamId)))));
  if (!allowed) throw new AppError("NOT_FOUND", "Dosya bulunamadı.");
  return file;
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
  return async () => {
    if (file) for (const key of [file.storageKey, file.thumbKey]) if (key) await rm(locate(key), { force: true });
  };
}
/** Bir gün içinde hiçbir kayda bağlanmayan yüklemeleri temizler. */
export async function purgeUnattached() {
  const rows = await db()
    .select({ id: files.id })
    .from(files)
    .where(and(eq(files.scope, "owner"), isNull(files.eventId), lt(files.createdAt, new Date(Date.now() - 86_400_000))))
    .limit(200);
  for (const { id } of rows) await (await deleteRecord(db(), id))();
  return rows.length;
}
