import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import type { FormState } from "@/lib/form-state";
import { AppError } from "@/server/errors";
import { kickJobs } from "@/server/kick";

/** Bütün sunucu işlemlerinin ortak hata sınırı: beklenmeyen hatanın ayrıntısı istemciye gitmez. */
export async function runAction(work: () => Promise<string | void>): Promise<FormState> {
  kickJobs(true);
  try {
    return { ok: true, message: (await work()) ?? "" };
  } catch (error) {
    unstable_rethrow(error); // redirect() ve notFound() birer hata olarak fırlatılır
    if (error instanceof ZodError) {
      const fields: Record<string, string> = {};
      // İç içe alanlar formda "criteria.0.weight" biçiminde adlandırılır.
      for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
      const general = error.issues.find((i) => i.path.length === 0 || i.path.join(".") === "criteria");
      return { ok: false, message: general?.message ?? "İşaretli alanları düzeltin.", fields };
    }
    if (error instanceof AppError) return { ok: false, message: error.message, fields: error.fields };
    const ref = crypto.randomUUID().slice(0, 8);
    console.error(`[${ref}]`, error instanceof Error ? error.message.split("\nparams:")[0] : "Bilinmeyen hata");
    return { ok: false, message: `İşlem tamamlanamadı. Yeniden deneyin; sürerse yöneticinize ${ref} kodunu iletin.` };
  }
}
