import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { env } from "@/server/env";
import { locate } from "@/server/modules/files";

/**
 * Yüklenen HTML5 oyunlarını uygulamadan ayrı bir kökende sunar. Veritabanına ve oturuma erişmez, çerez okumaz.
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
const { GAME_PORT, GAME_ORIGIN, APP_URL } = env(),
  self = new URL(GAME_ORIGIN).origin,
  app = new URL(APP_URL).origin;
const CSP = `sandbox allow-scripts allow-pointer-lock; default-src ${self} data: blob:; script-src ${self} 'unsafe-inline' 'unsafe-eval' blob:; style-src ${self} 'unsafe-inline'; connect-src ${self} data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors ${app}`;

createServer(async (req, res) => {
  const headers: Record<string, string> = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
  const end = (status: number) => {
    res.writeHead(status, headers);
    res.end();
  };
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return end(405);
    const match = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname).match(
      /^\/([0-9a-f]{8}-[0-9a-f-]{27})\/(.+)$/,
    );
    if (!match) return end(404);
    const root = locate(`play/${match[1]}`),
      file = path.resolve(root, match[2]!);
    if (!file.startsWith(root + path.sep) || file.includes("\0")) return end(404);
    const info = await stat(file);
    if (!info.isFile()) return end(404);
    // Unity'nin önceden sıkıştırılmış dosyaları: gerçek tür, uzantının solundadır.
    const encoding = file.endsWith(".br") ? "br" : file.endsWith(".gz") ? "gzip" : null;
    const extension = (encoding ? file.slice(0, file.lastIndexOf(".")) : file).split(".").at(-1)!.toLowerCase();
    if (encoding) headers["Content-Encoding"] = encoding;
    headers["Content-Type"] = TYPES[extension] ?? "application/octet-stream";
    headers["Content-Length"] = String(info.size);
    headers["Cache-Control"] = "public, max-age=3600";
    res.writeHead(200, headers);
    if (req.method === "HEAD") res.end();
    else
      createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
  } catch {
    end(404);
  }
}).listen(GAME_PORT, () => console.log(`Oyun sunucusu ${GAME_PORT} numaralı bağlantı noktasında.`));
