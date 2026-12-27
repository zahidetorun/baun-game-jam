import "server-only";
import { after } from "next/server";
import { onVercel } from "@/server/env";

let last = 0;
/**
 * Vercel sürekli çalışan süreç barındırmaz. Zamanı gelen işler, yanıt gönderildikten sonra ziyaretlerle başlar;
 * hiç ziyaret olmazsa günlük zamanlanmış istek (/api/isler) çalıştırır. Başka kurulumlarda işçi süreci vardır.
 * changed: istek veri değiştirdi; kuyruğa giren e-posta sırasını beklemeden gönderilir.
 */
export function kickJobs(changed = false) {
  if (!onVercel || (!changed && Date.now() - last < 5000)) return;
  last = Date.now();
  after(async () => {
    try {
      if (changed) await (await import("@/server/modules/mail")).processOutbox();
      await (await import("@/server/jobs")).runDueJobs();
    } catch (error) {
      console.error(
        "Arka plan işleri başlatılamadı:",
        error instanceof Error ? error.message.split("\nparams:")[0] : "hata",
      );
    }
  });
}
