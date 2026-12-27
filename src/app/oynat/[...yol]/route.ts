import { ensureUnpacked } from "@/server/modules/games";
import { servePlay } from "@/server/play";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Oyun adresine (GAME_ORIGIN) gelen istekler; proxy.ts buraya yönlendirir, uygulamanın adresinden açılamaz. */
const handle = async (request: Request, { params }: { params: Promise<{ yol: string[] }> }) =>
  servePlay(request.method, `/${(await params).yol.join("/")}`, ensureUnpacked);
export { handle as GET, handle as HEAD };
