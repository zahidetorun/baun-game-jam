import { NextResponse, type NextRequest } from "next/server";

/** Oyun isteği oturum bilgisi taşımaz; taşısa da işleyiciye ulaşmaz. */
function withoutSession(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  return headers;
}

/** Her yanıta, o isteğe özel nonce ile İçerik Güvenliği Politikası ekler. */
export function proxy(request: NextRequest) {
  // PostgreSQL boş baytı (%00) kabul etmez; böyle bir istek sayfaya ulaşıp 500 üretmesin.
  if (/%00/i.test(request.url)) return new NextResponse("Geçersiz istek.", { status: 400 });
  const games = new URL(process.env.GAME_ORIGIN || "http://127.0.0.1:3001"),
    { pathname } = request.nextUrl;
  // Oyun adresi aynı dağıtıma bağlıysa (Vercel) yalnızca oyun dosyası verir; uygulamanın sayfaları orada açılmaz.
  if (request.headers.get("host") === games.host)
    return NextResponse.rewrite(new URL(`/oynat${pathname}`, request.url), {
      request: { headers: withoutSession(request) },
    });
  if (/^\/oynat(\/|$)/.test(pathname)) return new NextResponse("Bulunamadı.", { status: 404 });
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Etkinlik temaları yalnızca style="" içinde CSS değişkeni kullanır; <style> bloğu nonce ister.
    ...(dev
      ? ["style-src 'self' 'unsafe-inline'"]
      : [`style-src 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'"]),
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // Vercel'de büyük dosyalar tarayıcıdan doğrudan depoya gider.
    `connect-src 'self'${dev ? " ws:" : ""}${process.env.BLOB_READ_WRITE_TOKEN ? " https://vercel.com" : ""}`,
    `frame-src ${games.origin} https://www.youtube-nocookie.com`,
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "same-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (!dev) response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return response;
}
// Dosya uçları kendi başlıklarını ekler ve gövdeyi belleğe almadan akıtır.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/dosya|dosya/).*)"] };
