import { NextResponse, type NextRequest } from "next/server";

/** Her yanıta, o isteğe özel nonce ile İçerik Güvenliği Politikası ekler. */
export function proxy(request: NextRequest) {
  // PostgreSQL boş baytı (%00) kabul etmez; böyle bir istek sayfaya ulaşıp 500 üretmesin.
  if (/%00/i.test(request.url)) return new NextResponse("Geçersiz istek.", { status: 400 });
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
    `connect-src 'self'${dev ? " ws:" : ""}`,
    `frame-src ${new URL(process.env.GAME_ORIGIN || "http://127.0.0.1:3001").origin} https://www.youtube-nocookie.com`,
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
