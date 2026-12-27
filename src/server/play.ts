import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { env } from "@/server/env";
import { playRoot } from "@/server/storage";

/**
 * Yüklenen HTML5 oyunlarını uygulamadan ayrı bir kökende sunar. Oturuma erişmez, çerez okumaz ve yazmaz.
 * İki kat yalıtım: ayrı köken + CSP sandbox (allow-same-origin yok), yani oyun opak kökende çalışır.
 */
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "text/javascript",
  mjs: "text/javascript",
  css: "text/css",
  json: "application/json",
  wasm: "application/wasm",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml",
};

function policy() {
  const self = new URL(env().GAME_ORIGIN).origin,
    app = new URL(env().APP_URL).origin;
  return `sandbox allow-scripts allow-pointer-lock; default-src ${self} data: blob:; script-src ${self} 'unsafe-inline' 'unsafe-eval' blob:; style-src ${self} 'unsafe-inline'; connect-src ${self} data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors ${app}`;
}

/** prepare, oyunun klasörü yerinde yoksa hazırlar (Vercel); false dönerse oyun yok demektir. */
export async function servePlay(
  method: string,
  pathname: string,
  prepare: (versionId: string) => Promise<boolean> = async () => true,
) {
  const headers = new Headers({
    "Content-Security-Policy": policy(),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
  const end = (status: number) => new Response(null, { status, headers });
  try {
    if (method !== "GET" && method !== "HEAD") return end(405);
    const match = decodeURIComponent(pathname).match(
      /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(.+)$/,
    );
    if (!match) return end(404);
    const root = path.join(playRoot(), match[1]!),
      file = path.resolve(root, match[2]!);
    if (!file.startsWith(root + path.sep) || file.includes("\0")) return end(404);
    if (!(await prepare(match[1]!))) return end(404);
    const info = await stat(file);
    if (!info.isFile()) return end(404);
    // Unity'nin önceden sıkıştırılmış dosyaları: gerçek tür, uzantının solundadır.
    const encoding = file.endsWith(".br") ? "br" : file.endsWith(".gz") ? "gzip" : null;
    const extension = (encoding ? file.slice(0, file.lastIndexOf(".")) : file).split(".").at(-1)!.toLowerCase();
    if (encoding) headers.set("Content-Encoding", encoding);
    headers.set("Content-Type", TYPES[extension] ?? "application/octet-stream");
    headers.set("Content-Length", String(info.size));
    headers.set("Cache-Control", "public, max-age=3600");
    if (method === "HEAD") return end(200);
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers });
  } catch {
    return end(404);
  }
}
