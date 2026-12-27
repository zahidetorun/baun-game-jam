import { z } from "zod";
import { AppError } from "@/server/errors";
import { guard } from "@/server/http";
import { finishDirectUpload } from "@/server/modules/files";
import { uploader } from "@/server/upload-guard";

export const maxDuration = 300;
const schema = z.object({
  kind: z.enum(["image", "video", "document", "game"]),
  name: z.string().max(300),
  key: z.string().max(200),
});
/** POST /api/dosya/tamam — doğrudan yüklenen dosyayı denetler ve kaydeder; geçersizse depodan siler. */
export const POST = (request: Request) =>
  guard(async () => {
    const actor = await uploader(request),
      input = schema.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new AppError("INVALID", "İstek geçersiz.");
    const file = await finishDirectUpload(actor, input.data.kind, input.data.name, input.data.key);
    return Response.json({ id: file.id }, { status: 201 });
  }, true);
