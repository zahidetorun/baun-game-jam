import "server-only";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { getActor } from "@/server/auth/session";
import { AppError } from "@/server/errors";

const STATUS = { UNAUTHENTICATED: 401, FORBIDDEN: 404, NOT_FOUND: 404, CONFLICT: 409, INVALID: 400, RATE_LIMITED: 429 };

/** Route handler'ların hata sınırı. Yetkisiz istek 404 alır; kaydın varlığı sızmaz. */
export async function guard(work: () => Promise<Response>, json = false) {
  const fail = (message: string, status: number) =>
    json ? Response.json({ error: message }, { status }) : new Response(message, { status });
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError)
      return json
        ? fail(error.message, error.code === "FORBIDDEN" ? 403 : STATUS[error.code])
        : fail(error.code === "FORBIDDEN" ? "Bulunamadı." : error.message, STATUS[error.code]);
    console.error("İstek tamamlanamadı:", error instanceof Error ? error.message.split("\nparams:")[0] : "hata");
    return fail("İstek tamamlanamadı.", 500);
  }
}
/** Özel dosyalar tarayıcıda açılmaz, indirilir; ara bellekte kalmaz. */
export const fileResponse = (body: BodyInit, type: string, name: string) =>
  new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
/** PDF ve tablo üretimi pahalıdır: kişi başına dakikada 30 indirme. */
export async function limitExports() {
  const actor = await getActor();
  if (!actor) throw new AppError("UNAUTHENTICATED", "Devam etmek için giriş yapın.");
  await hitRateLimit(`export:${actor.id}`, 30, 60);
}
