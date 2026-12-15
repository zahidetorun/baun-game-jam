"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { runAction } from "@/server/action";
import type { Actor } from "@/server/auth/permissions";
import { getActor } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import * as auth from "@/server/modules/auth";
import * as events from "@/server/modules/events";
import { retryMail } from "@/server/modules/mail";
import * as users from "@/server/modules/users";

/** Oturumu doğrular, işi servise bırakır. Yetki kararı servislerdedir; eylemler doğrudan çağrılsa da geçerlidir. */
async function act(work: (actor: Actor) => Promise<string | void>, allowTemporary = false): Promise<FormState> {
  return runAction(async () => {
    const actor = await getActor();
    if (!actor) throw new AppError("UNAUTHENTICATED", "Oturumunuz sona erdi. Yeniden giriş yapın.");
    if (actor.mustChangePassword && !allowTemporary) throw new AppError("FORBIDDEN", "Önce parolanızı değiştirin.");
    const message = await work(actor);
    revalidatePath("/", "layout");
    return message;
  });
}
const text = (d: FormData, k: string) => { const v = d.get(k); return typeof v === "string" ? v : ""; };

export const createEventAction = async (_: FormState, d: FormData) => act(async (a) => redirect(`/panel/etkinlikler/${await events.createEvent(a, Object.fromEntries(d))}`));
export const updateEventAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await events.updateEvent(a, text(d, "id"), Number(text(d, "version")), Object.fromEntries(d)); return "Etkinlik bilgileri kaydedildi."; });
export const updateThemeAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.updateTheme(a, text(d, "id"), Number(text(d, "version")),
      { ...Object.fromEntries(d), showCountdown: d.has("showCountdown"), showQuotas: d.has("showQuotas") });
    return "Tema kaydedildi.";
  });
export const setStatusAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await events.setEventStatus(a, text(d, "id"), text(d, "status") as "draft"); return "Durum değiştirildi."; });
export const assignStaffAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await events.assignStaff(a, text(d, "id"), Object.fromEntries(d)); return "Kişi ekibe eklendi."; });
export const removeStaffAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await events.removeStaff(a, text(d, "id"), text(d, "assignmentId")); });

export const createUserAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await users.createUser(a, Object.fromEntries(d)); return "Hesap açıldı; etkinleştirme bağlantısı e-posta kuyruğuna eklendi."; });
export const setActiveAction = async (_: FormState, d: FormData) => act((a) => users.setUserActive(a, text(d, "id"), text(d, "active") === "1"));
export const setAdminAction = async (_: FormState, d: FormData) => act((a) => users.setAdmin(a, text(d, "id"), text(d, "admin") === "1"));
export const retryMailAction = async (_: FormState, d: FormData) => act(async (a) => { await retryMail(a, text(d, "id")); return "Yeniden sıraya alındı."; });

export const updateProfileAction = async (_: FormState, d: FormData) => act(async (a) => { await users.updateProfile(a, Object.fromEntries(d)); return "Profiliniz kaydedildi."; });
export const revokeSessionAction = async (_: FormState, d: FormData) => act((a) => auth.revokeOwnSession(a, text(d, "id")));
export const changePasswordAction = async (_: FormState, d: FormData) =>
  act(async (a) => { await auth.changePassword(a, Object.fromEntries(d)); return "Parolanız değişti; diğer cihazlardaki oturumlar kapatıldı."; }, true);
