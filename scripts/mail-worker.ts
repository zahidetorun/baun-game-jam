import { purgeRateLimits } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { processOutbox } from "@/server/modules/mail";

// Web sunucusundan ayrı süreç: yavaş veya kapalı SMTP, kullanıcı isteklerini bekletmez.
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { running = false; });
console.log("E-posta işçisi başladı.");
while (running) {
  try {
    const result = await processOutbox();
    if (result.claimed) console.log(`${result.claimed} e-posta işlendi, ${result.sent} gönderildi.`);
    await purgeRateLimits();
  } catch (error) {
    console.error("Kuyruk işlenemedi:", error instanceof Error ? error.message : error);
  }
  await new Promise((r) => setTimeout(r, 5000));
}
await db().$client.end();
