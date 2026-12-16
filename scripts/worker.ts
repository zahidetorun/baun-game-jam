import { purgeRateLimits } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { purgeTranscripts } from "@/server/modules/applications";
import { warnAbsences } from "@/server/modules/attendance";
import { purgeUnattached } from "@/server/modules/files";
import { closeSubmissions, unpackPending } from "@/server/modules/games";
import { announceThemes } from "@/server/modules/jam";
import { announceResults } from "@/server/modules/jury";
import { expireInvitations } from "@/server/modules/invitations";
import { processOutbox } from "@/server/modules/mail";

// Web sunucusundan ayrı süreç: yavaş veya kapalı SMTP, kullanıcı isteklerini bekletmez.
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { running = false; });
console.log("Arka plan işçisi başladı.");
while (running) {
  try {
    const expired = await expireInvitations();
    if (expired) console.log(`${expired} davetin süresi doldu.`);
    await purgeTranscripts();
    await purgeUnattached();
    await warnAbsences();
    await announceThemes();
    await closeSubmissions();
    await unpackPending();
    await announceResults();
    const result = await processOutbox();
    if (result.claimed) console.log(`${result.claimed} e-posta işlendi, ${result.sent} gönderildi.`);
    await purgeRateLimits();
  } catch (error) {
    console.error("Arka plan işi tamamlanamadı:", error instanceof Error ? error.message : error);
  }
  await new Promise((r) => setTimeout(r, 5000));
}
await db().$client.end();
