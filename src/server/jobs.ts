import { sql } from "drizzle-orm";
import { purgeRateLimits } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { jobRuns } from "@/server/db/schema";
import { dispatchAnnouncements, sendReminders } from "@/server/modules/announcements";
import { purgeTranscripts } from "@/server/modules/applications";
import { warnAbsences } from "@/server/modules/attendance";
import { issueAutomatically } from "@/server/modules/certificates";
import { purgeIncoming, purgeUnattached } from "@/server/modules/files";
import { closeSubmissions, unpackPending } from "@/server/modules/games";
import { expireInvitations } from "@/server/modules/invitations";
import { announceThemes } from "@/server/modules/jam";
import { announceResults } from "@/server/modules/jury";
import { processOutbox } from "@/server/modules/mail";
import { purgeSignups } from "@/server/modules/signup";
import { eraseExpiredApplications } from "@/server/modules/privacy";

/** Arka plan işleri: ad, saniye cinsinden aralık, iş. Her iş tekrar çalışmaya dayanıklıdır; biri hata verse de diğerleri sürer. */
export const JOBS: [string, number, () => Promise<unknown>][] = [
  ["davet süresi", 5, expireInvitations],
  ["yarışma teması", 5, announceThemes],
  ["teslim kapanışı", 5, closeSubmissions],
  ["oyun arşivi", 5, unpackPending],
  ["duyurular", 5, dispatchAnnouncements],
  ["e-postalar", 5, processOutbox],
  ["sonuçlar", 15, announceResults],
  ["belgeler", 30, issueAutomatically],
  ["hatırlatmalar", 60, sendReminders],
  ["devamsızlık", 60, warnAbsences],
  ["transkript saklama", 600, purgeTranscripts],
  ["kişisel veri saklama", 600, eraseExpiredApplications],
  ["sahipsiz dosyalar", 600, purgeUnattached],
  // Depoyu listelemek Vercel Blob'da sayılı bir işlemdir; günde bir kez yeter.
  ["yarım kalan yüklemeler", 86_400, purgeIncoming],
  ["yarım kalan kayıtlar", 600, purgeSignups],
  ["hız sınırı kayıtları", 600, purgeRateLimits],
];

export async function runJob(name: string, job: () => Promise<unknown>) {
  try {
    const result = await job();
    if (typeof result === "number" && result > 0) console.log(`${name}: ${result}`);
  } catch (error) {
    console.error(`${name} tamamlanamadı:`, error instanceof Error ? error.message.split("\nparams:")[0] : "hata");
  }
}

/** Çalışan iş bu süre içinde bitmezse çökmüş sayılır ve yeniden alınabilir. Vercel işlevi en çok 5 dakika çalışır. */
const LEASE = 330;
/**
 * Sürekli çalışan işçinin olmadığı yerde (Vercel) zamanı gelen işleri bir kez çalıştırır. Sıra veritabanında
 * tutulur: aynı anda gelen istekler aynı işi iki kez almaz.
 */
export async function runDueJobs() {
  let done = 0;
  for (const [name, seconds, job] of JOBS) {
    const [mine] = await db()
      .insert(jobRuns)
      .values({ name, nextRunAt: sql`now() + make_interval(secs => ${LEASE})` })
      .onConflictDoUpdate({
        target: jobRuns.name,
        set: { nextRunAt: sql`excluded.next_run_at` },
        setWhere: sql`${jobRuns.nextRunAt} <= now()`,
      })
      .returning();
    if (!mine) continue;
    await runJob(name, job);
    await db()
      .insert(jobRuns)
      .values({ name, nextRunAt: sql`now() + make_interval(secs => ${seconds})` })
      .onConflictDoUpdate({ target: jobRuns.name, set: { nextRunAt: sql`excluded.next_run_at` } });
    done++;
  }
  return done;
}
