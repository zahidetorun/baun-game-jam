import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { runDueJobs } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const digest = (s: string) => createHash("sha256").update(s).digest();

/** GET /api/isler — zamanı gelen arka plan işlerini çalıştırır. Vercel günde bir kez CRON_SECRET ile çağırır. */
export async function GET(request: Request) {
  const { CRON_SECRET } = env();
  if (
    !CRON_SECRET ||
    !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${CRON_SECRET}`))
  )
    return new Response("Bulunamadı.", { status: 404 });
  return Response.json({ calisan: await runDueJobs() });
}
