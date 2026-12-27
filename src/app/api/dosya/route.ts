import { Readable } from "node:stream";
import { AppError } from "@/server/errors";
import { guard } from "@/server/http";
import { LIMITS, receiveUpload } from "@/server/modules/files";
import { uploader } from "@/server/upload-guard";

/** POST /api/dosya?tur=image&ad=kapak.png — gövde dosyanın kendisidir. */
export const POST = (request: Request) =>
  guard(async () => {
    const actor = await uploader(request);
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
