import "server-only";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { getActor } from "@/server/auth/session";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

/** Yükleme uçlarının ortak kapısı: aynı site, açık oturum, rol ve istek sınırı. */
export async function uploader(request: Request) {
  // Sunucu eylemi olmadığı için Origin denetimi burada yapılır (CSRF).
  if (request.headers.get("origin") !== new URL(env().APP_URL).origin)
    throw new AppError("FORBIDDEN", "İstek bu siteden gelmedi.");
  const actor = await getActor();
  if (!actor || actor.mustChangePassword) throw new AppError("UNAUTHENTICATED", "Dosya yüklemek için giriş yapın.");
  if (!actor.roles.length) throw new AppError("FORBIDDEN", "Dosya yükleme yetkiniz yok.");
  await hitRateLimit(`upload:${actor.id}`, 60, 600);
  return actor;
}
