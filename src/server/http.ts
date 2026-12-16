import "server-only";
import { AppError } from "@/server/errors";

const STATUS = { UNAUTHENTICATED: 401, FORBIDDEN: 404, NOT_FOUND: 404, CONFLICT: 409, INVALID: 400, RATE_LIMITED: 429 };

/** Route handler'ların hata sınırı. Yetkisiz istek 404 alır; kaydın varlığı sızmaz. */
export async function guard(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError) return new Response(error.code === "FORBIDDEN" ? "Bulunamadı." : error.message, { status: STATUS[error.code] });
    console.error("İstek tamamlanamadı:", error instanceof Error ? error.message.split("\nparams:")[0] : "hata");
    return new Response("İstek tamamlanamadı.", { status: 500 });
  }
}
/** Özel dosyalar tarayıcıda açılmaz, indirilir; ara bellekte kalmaz. */
export const fileResponse = (body: BodyInit, type: string, name: string) =>
  new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "private, no-store" } });
