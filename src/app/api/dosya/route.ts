import { Readable } from "node:stream";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { getActor } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { env } from "@/server/env";
import { guard } from "@/server/http";
import { LIMITS, receiveUpload } from "@/server/modules/files";

/** POST /api/dosya?tur=image&ad=kapak.png — gövde dosyanın kendisidir. */
export const POST = (request: Request) =>
  guard(async () => {
    // Sunucu eylemi olmadığı için Origin denetimi burada yapılır (CSRF).
    if (request.headers.get("origin") !== new URL(env().APP_URL).origin)
      throw new AppError("FORBIDDEN", "İstek bu siteden gelmedi.");
    const actor = await getActor();
    if (!actor || actor.mustChangePassword) throw new AppError("UNAUTHENTICATED", "Dosya yüklemek için giriş yapın.");
    if (!actor.roles.length) throw new AppError("FORBIDDEN", "Dosya yükleme yetkiniz yok.");
    await hitRateLimit(`upload:${actor.id}`, 60, 600);
    const query = new URL(request.url).searchParams,
      kind = query.get("tur") ?? "";
    if (!Object.hasOwn(LIMITS, kind) || !request.body) throw new AppError("INVALID", "Dosya türü geçersiz.");
    if (Number(request.headers.get("content-length") ?? 0) > LIMITS[kind as "image"].max)
      throw new AppError("INVALID", `Dosya çok büyük. ${LIMITS[kind as "image"].label}.`);
    const file = await receiveUpload(
      actor,
      kind as "image",
      query.get("ad") ?? "",
      Readable.fromWeb(request.body as never),
    );
    return Response.json({ id: file.id }, { status: 201 });
  }, true);
