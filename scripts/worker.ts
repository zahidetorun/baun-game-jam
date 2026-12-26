import { purgeRateLimits } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { dispatchAnnouncements, sendReminders } from "@/server/modules/announcements";
import { purgeTranscripts } from "@/server/modules/applications";
import { warnAbsences } from "@/server/modules/attendance";
import { issueAutomatically } from "@/server/modules/certificates";
import { purgeUnattached } from "@/server/modules/files";
import { closeSubmissions, unpackPending } from "@/server/modules/games";
import { expireInvitations } from "@/server/modules/invitations";
import { announceThemes } from "@/server/modules/jam";
import { announceResults } from "@/server/modules/jury";
import { processOutbox } from "@/server/modules/mail";
import { purgeSignups } from "@/server/modules/signup";
import { eraseExpiredApplications } from "@/server/modules/privacy";

/** Web sunucusundan ayrı süreç: yavaş işler istekleri bekletmez. Her iş tekrar çalışmaya dayanıklıdır; biri hata verse de diğerleri sürer. */
const JOBS: [string, number, () => Promise<unknown>][] = [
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
  ["yarım kalan kayıtlar", 600, purgeSignups],
  ["hız sınırı kayıtları", 600, purgeRateLimits],
];
const once = process.argv.includes("--once"),
  next = new Map<string, number>();
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    running = false;
  });
console.log("Arka plan işçisi başladı.");
do {
  for (const [name, seconds, job] of JOBS) {
    if (!running || (next.get(name) ?? 0) > Date.now()) continue;
    next.set(name, Date.now() + seconds * 1000);
    try {
      const result = await job();
      if (typeof result === "number" && result > 0) console.log(`${name}: ${result}`);
    } catch (error) {
      console.error(`${name} tamamlanamadı:`, error instanceof Error ? error.message.split("\nparams:")[0] : "hata");
    }
  }
  if (running && !once) await new Promise((r) => setTimeout(r, 1000));
} while (running && !once);
await db().$client.end();
