import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getActor } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { guard } from "@/server/http";
import { locate, readableFile } from "@/server/modules/files";

/** GET /dosya/{id}[?k=1] — görsel ve video satır içi, diğerleri indirme olarak gelir. Video için Range desteklenir. */
export const GET = (request: Request, { params }: { params: Promise<{ fileId: string }> }) =>
  guard(async () => {
    const { fileId } = await params;
    if (!/^[0-9a-f-]{36}$/.test(fileId)) throw new AppError("NOT_FOUND", "Dosya bulunamadı.");
    const { isTeamMember } = await import("@/server/modules/membership");
    const file = await readableFile(await getActor(), fileId, isTeamMember);
    const small = new URL(request.url).searchParams.has("k") && file.thumbKey;
    const path = locate(small ? file.thumbKey! : file.storageKey);
    const info = await stat(path).catch(() => {
      throw new AppError("NOT_FOUND", "Dosya bulunamadı.");
    });
    const inline = file.kind === "image" || file.kind === "video";
    const headers = new Headers({
      "Content-Type": file.mime,
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "Cache-Control": file.scope === "public" ? "public, max-age=86400" : "private, no-store",
      ETag: `"${file.sha256.slice(0, 16)}${small ? "k" : ""}"`,
    });
    if (file.scope === "public" && request.headers.get("if-none-match") === headers.get("etag"))
      return new Response(null, { status: 304, headers });
    const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
    let start = 0,
      end = info.size - 1,
      status = 200;
    if (range) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
      if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
      status = 206;
      headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
    }
    headers.set("Content-Length", String(end - start + 1));
    return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status, headers });
  });
