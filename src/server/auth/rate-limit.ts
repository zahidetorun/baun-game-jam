import { eq, lt, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { rateLimits } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/** Sabit pencereli sayaç. Veritabanında tutulur; birden fazla sunucuda da geçerlidir. */
export async function hitRateLimit(key: string, limit: number, windowSeconds: number) {
  const reset = sql`now() + make_interval(secs => ${windowSeconds})`;
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: reset })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} <= now() then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} <= now() then ${reset} else ${rateLimits.resetAt} end`,
      },
    })
    .returning();
  if (row!.count > limit) {
    const minutes = Math.max(1, Math.ceil((row!.resetAt.getTime() - Date.now()) / 60_000));
    throw new AppError("RATE_LIMITED", `Çok fazla deneme yapıldı. ${minutes} dakika sonra yeniden deneyin.`);
  }
}

export const clearRateLimit = (key: string) => db().delete(rateLimits).where(eq(rateLimits.key, key));
export const purgeRateLimits = () => db().delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
