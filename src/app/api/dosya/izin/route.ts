import { z } from "zod";
import { AppError } from "@/server/errors";
import { guard } from "@/server/http";
import { directUploadTicket } from "@/server/modules/files";
import { uploader } from "@/server/upload-guard";

const schema = z.object({
  kind: z.enum(["image", "video", "document", "game"]),
  name: z.string().max(300),
  size: z.number().int().positive(),
});
/** POST /api/dosya/izin — tarayıcının tek bir dosyayı doğrudan Vercel Blob'a yüklemesi için kısa süreli izin verir. */
export const POST = (request: Request) =>
  guard(async () => {
    const actor = await uploader(request),
      input = schema.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new AppError("INVALID", "İstek geçersiz.");
    return Response.json(await directUploadTicket(actor, input.data.kind, input.data.name, input.data.size));
  }, true);
