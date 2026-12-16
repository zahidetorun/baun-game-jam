import { getActor } from "@/server/auth/session";
import { fileResponse, guard } from "@/server/http";
import { readTranscript } from "@/server/modules/selection";

export const GET = (_: Request, { params }: { params: Promise<{ appId: string }> }) =>
  guard(async () => {
    const { file, bytes } = await readTranscript(await getActor(), (await params).appId);
    return fileResponse(new Uint8Array(bytes), file.mime, file.originalName);
  });
