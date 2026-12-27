import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Testler için yerel Vercel Blob: gerçek SDK çalışır, yalnızca ağ isteği BLOB_TAKLIT_DIR klasörüne yönelir.
 * `node --import ./tests/blob-taklidi.mjs` ile yüklenince fetch'i değiştirir.
 */
const folder = () => process.env.BLOB_TAKLIT_DIR;
const TOKEN = "vercel_blob_rw_testdeposu_gizli";
const place = (key) => path.join(folder(), encodeURIComponent(key));
const json = (status, body) => new Response(JSON.stringify(body), { status });
const refuse = (status, code, message = code) => json(status, { error: { code, message } });
const describe = (key) => ({
  url: `https://testdeposu.private.blob.vercel-storage.com/${key}`,
  downloadUrl: "",
  pathname: key,
  contentType: "application/octet-stream",
  contentDisposition: "attachment",
  etag: '"1"',
});

/** @param {string} method @param {URL} url @param {Headers} headers @param {Buffer} body */
export function blobReply(method, url, headers, body) {
  mkdirSync(folder(), { recursive: true });
  const token = headers.get("authorization")?.replace("Bearer ", "") ?? "";
  if (url.hostname === "vercel.com") {
    const key = url.searchParams.get("pathname");
    if (method === "PUT") {
      if (token.startsWith("vercel_blob_client_")) {
        const [, payload] = Buffer.from(token.split("_")[4], "base64").toString().split(".");
        const grant = JSON.parse(Buffer.from(payload, "base64").toString());
        if (grant.pathname !== key || grant.validUntil < Date.now() || body.length > grant.maximumSizeInBytes)
          return refuse(403, "forbidden");
      } else if (token !== TOKEN) return refuse(403, "forbidden");
      if (headers.get("x-vercel-blob-access") !== "private") return refuse(400, "bad_request");
      try {
        writeFileSync(place(key), body, { flag: "wx" });
      } catch {
        return refuse(400, "bad_request", "This blob already exists");
      }
      return json(200, describe(key));
    }
    if (token !== TOKEN) return refuse(403, "forbidden");
    if (url.pathname.endsWith("/delete")) {
      for (const target of JSON.parse(body.toString()).urls) rmSync(place(target), { force: true });
      return json(200, null);
    }
    const blobs = readdirSync(folder())
      .map((name) => ({ key: decodeURIComponent(name), info: statSync(path.join(folder(), name)) }))
      .filter(({ key: k }) => k.startsWith(url.searchParams.get("prefix") ?? ""))
      .map(({ key: k, info }) => ({ ...describe(k), size: info.size, uploadedAt: info.mtime.toISOString() }));
    return json(200, { blobs, hasMore: false });
  }
  if (token !== TOKEN) return new Response("Forbidden", { status: 403 });
  let bytes;
  try {
    bytes = readFileSync(place(decodeURIComponent(url.pathname.slice(1))));
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const range = process.env.BLOB_TAKLIT_ARALIKSIZ ? null : headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  if (!range) return new Response(bytes, { headers: { "content-length": String(bytes.length) } });
  const start = Number(range[1]),
    end = Math.min(range[2] ? Number(range[2]) : Infinity, bytes.length - 1);
  if (start > end) return new Response("", { status: 416 });
  return new Response(bytes.subarray(start, end + 1), {
    status: 206,
    headers: { "content-range": `bytes ${start}-${end}/${bytes.length}`, "content-length": String(end - start + 1) },
  });
}

if (folder()) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "vercel.com" && !url.hostname.endsWith(".blob.vercel-storage.com")) return real(input, init);
    const request = new Request(input, init?.body ? { ...init, duplex: "half" } : init);
    return blobReply(request.method, url, request.headers, Buffer.from(await request.arrayBuffer()));
  };
}
