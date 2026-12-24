import "server-only";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { runAction } from "@/server/action";
import type { Actor } from "@/server/auth/permissions";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { getActor } from "@/server/auth/session";
import { clearCache } from "@/server/cache";
import { AppError } from "@/server/errors";

/** Oturumu ve istek sınırını denetler, işi servise bırakır. Yetki kararı servislerdedir. */
export async function act(work: (actor: Actor) => Promise<string | void>, allowTemporary = false): Promise<FormState> {
  return runAction(async () => {
    const actor = await getActor();
    if (!actor) throw new AppError("UNAUTHENTICATED", "Oturumunuz sona erdi. Yeniden giriş yapın.");
    if (actor.mustChangePassword && !allowTemporary) throw new AppError("FORBIDDEN", "Önce parolanızı değiştirin.");
    await hitRateLimit(`act:${actor.id}`, 240, 60);
    const message = await work(actor);
    clearCache();
    revalidatePath("/", "layout");
    return message;
  });
}
export const text = (d: FormData, k: string) => {
  const v = d.get(k);
  return typeof v === "string" ? v : "";
};
export const list = (d: FormData, k: string) =>
  d.getAll(k).filter((v): v is string => typeof v === "string" && v !== "");
