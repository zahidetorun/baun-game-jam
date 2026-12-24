"use server";
import { redirect } from "next/navigation";
import { isoFromLocal } from "@/lib/dates";
import { nest, rows } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";
import * as attendance from "@/server/modules/attendance";
import { saveCreative } from "@/server/modules/creative";
import * as pay from "@/server/modules/pay";
import { saveSection } from "@/server/modules/settings";
import * as trainings from "@/server/modules/trainings";
import { act, list, text } from "../../act";

const base = (d: FormData) => `/panel/etkinlikler/${encodeURIComponent(text(d, "eventId"))}`;

export const saveTrainingAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const id = await trainings.saveTraining(a, text(d, "eventId"), text(d, "id") || null, {
      ...Object.fromEntries(d),
      countsAttendance: d.has("countsAttendance"),
      staff: list(d, "staff"),
    });
    redirect(`${base(d)}/egitimler/${id}`);
  });
export const cancelTrainingAction = async (_: FormState, d: FormData) =>
  act((a) => trainings.cancelTraining(a, text(d, "id"), Object.fromEntries(d)));
export const addMaterialAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await trainings.addMaterial(a, text(d, "id"), Object.fromEntries(d));
    return "Materyal eklendi.";
  });
export const removeMaterialAction = async (_: FormState, d: FormData) =>
  act((a) => trainings.removeMaterial(a, text(d, "id")));
export const askAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await trainings.askQuestion(a, text(d, "id"), Object.fromEntries(d));
    return "Sorunuz eğitmene iletildi.";
  });
export const answerAction = async (_: FormState, d: FormData) =>
  act((a) => trainings.answerQuestion(a, text(d, "id"), Object.fromEntries(d)));
export const feedbackAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await trainings.giveFeedback(a, text(d, "id"), Object.fromEntries(d));
    return "Değerlendirmeniz kaydedildi.";
  });

export const setRateAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await pay.setRate(a, text(d, "eventId"), Object.fromEntries(d));
    return "Tarife kaydedildi.";
  });
export const deleteRateAction = async (_: FormState, d: FormData) =>
  act((a) => pay.deleteRate(a, text(d, "eventId"), text(d, "id")));
export const recordMinutesAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await pay.recordMinutes(a, text(d, "id"), Object.fromEntries(d));
    return "Süre kaydedildi.";
  });
export const approvePayAction = async (_: FormState, d: FormData) => act((a) => pay.approveEntry(a, text(d, "id")));
export const markPaidAction = async (_: FormState, d: FormData) =>
  act((a) => pay.markPaid(a, text(d, "id"), Object.fromEntries(d)));
export const correctPayAction = async (_: FormState, d: FormData) =>
  act((a) => pay.correctEntry(a, text(d, "id"), Object.fromEntries(d)));

export const openQrAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await attendance.openQr(a, text(d, "id"));
    redirect(`${base(d)}/egitimler/${encodeURIComponent(text(d, "id"))}/qr`);
  });
export const closeQrAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await attendance.closeQr(a, text(d, "id"));
    redirect(`${base(d)}/egitimler/${encodeURIComponent(text(d, "id"))}/yoklama`);
  });
export const setAttendanceAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const entries = Object.entries(nest(d).status ?? {}).flatMap(([userId, status]) =>
      status ? [{ userId, status }] : [],
    );
    const n = await attendance.setAttendance(a, text(d, "id"), { entries, reason: text(d, "reason") });
    return n ? `${n} kayıt güncellendi.` : "Değişiklik yok.";
  });
export const saveCreativeAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await saveCreative(a, text(d, "eventId"), nest(d).values ?? {});
    return "Girdileriniz kaydedildi.";
  });

export const saveRulesAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const section = text(d, "section") as "attendance",
      v = nest(d),
      flag = (k: string) => d.has(k);
    const input: Record<string, unknown> = { ...v };
    if (text(d, "section") === "creative")
      Object.assign(input, {
        deadline: isoFromLocal(text(d, "deadline")),
        items: rows(v.items)
          .filter((i) => i.label)
          .map((i) => ({ ...i, id: i.id || crypto.randomUUID().slice(0, 8) })),
      });
    if (text(d, "section") === "voting")
      Object.assign(input, {
        enabled: flag("enabled"),
        start: isoFromLocal(text(d, "start")),
        end: isoFromLocal(text(d, "end")),
        emailDomains: text(d, "emailDomains")
          .toLowerCase()
          .split(/[\s,]+/)
          .filter(Boolean),
      });
    if (text(d, "section") === "certificates")
      Object.assign(input, { requireAttendance: flag("requireAttendance"), requireGame: flag("requireGame") });
    if (text(d, "section") === "media")
      Object.assign(input, { premoderation: flag("premoderation"), allowPublic: flag("allowPublic") });
    if (text(d, "section") === "archive") Object.assign(input, { showParticipants: flag("showParticipants") });
    if (text(d, "section") === "budget")
      Object.assign(input, {
        categories: [
          ...new Set(
            text(d, "categories")
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean),
          ),
        ],
      });
    await saveSection(a, text(d, "eventId"), section, input);
    return "Kurallar kaydedildi.";
  });
