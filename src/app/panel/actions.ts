"use server";
import { redirect } from "next/navigation";
import { nest, rows } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";
import { saveSettings } from "@/server/modules/application-settings";
import * as auth from "@/server/modules/auth";
import * as catalog from "@/server/modules/catalog";
import * as events from "@/server/modules/events";
import { refreshGithub } from "@/server/modules/github";
import { respond } from "@/server/modules/invitations";
import { retryMail } from "@/server/modules/mail";
import * as selection from "@/server/modules/selection";
import { markRead } from "@/server/modules/notifications";
import { saveTemplate } from "@/server/modules/templates";
import * as users from "@/server/modules/users";
import { act, text } from "./act";

export const createEventAction = async (_: FormState, d: FormData) =>
  act(async (a) => redirect(`/panel/etkinlikler/${await events.createEvent(a, Object.fromEntries(d))}`));
export const updateEventAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.updateEvent(a, text(d, "id"), Number(text(d, "version")), Object.fromEntries(d));
    return "Etkinlik bilgileri kaydedildi.";
  });
export const updateThemeAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.updateTheme(a, text(d, "id"), Number(text(d, "version")), {
      ...Object.fromEntries(d),
      showCountdown: d.has("showCountdown"),
      showQuotas: d.has("showQuotas"),
    });
    return "Tema kaydedildi.";
  });
export const setStatusAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.setEventStatus(a, text(d, "id"), text(d, "status") as "draft");
    return "Durum değiştirildi.";
  });
export const assignStaffAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.assignStaff(a, text(d, "id"), Object.fromEntries(d));
    return "Kişi ekibe eklendi.";
  });
export const removeStaffAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await events.removeStaff(a, text(d, "id"), text(d, "assignmentId"));
  });

export const createUserAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await users.createUser(a, Object.fromEntries(d));
    return "Hesap açıldı; etkinleştirme bağlantısı e-posta kuyruğuna eklendi.";
  });
export const setActiveAction = async (_: FormState, d: FormData) =>
  act((a) => users.setUserActive(a, text(d, "id"), text(d, "active") === "1"));
export const setAdminAction = async (_: FormState, d: FormData) =>
  act((a) => users.setAdmin(a, text(d, "id"), text(d, "admin") === "1"));
export const retryMailAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await retryMail(a, text(d, "id"));
    return "Yeniden sıraya alındı.";
  });

export const updateProfileAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await users.updateProfile(a, Object.fromEntries(d));
    return "Profiliniz kaydedildi.";
  });
export const revokeSessionAction = async (_: FormState, d: FormData) =>
  act((a) => auth.revokeOwnSession(a, text(d, "id")));
export const changePasswordAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await auth.changePassword(a, Object.fromEntries(d));
    return "Parolanız değişti; diğer cihazlardaki oturumlar kapatıldı.";
  }, true);

export const addFacultyAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await catalog.addFaculty(a, Object.fromEntries(d));
    return "Birim eklendi.";
  });
export const addDepartmentAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await catalog.addDepartment(a, Object.fromEntries(d));
    return "Bölüm eklendi.";
  });
export const setDepartmentAction = async (_: FormState, d: FormData) =>
  act((a) => catalog.setDepartmentActive(a, text(d, "id"), text(d, "active") === "1"));

export const saveSettingsAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const v = nest(d);
    await saveSettings(a, text(d, "id"), {
      ...v,
      emailDomains: text(d, "emailDomains")
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean),
      studentNoFromEmail: d.has("studentNoFromEmail"),
      autoInvite: d.has("autoInvite"),
      priorityYears: d.getAll("priorityYears").map(Number),
      criteria: rows(v.criteria).filter((c) => c.name || c.weight),
      questions: rows(v.questions)
        .filter((q) => q.label)
        .map((q) => ({
          id: q.id || crypto.randomUUID().slice(0, 8),
          label: q.label,
          long: q.type === "long",
          required: q.mode === "required",
        })),
    });
    return "Başvuru ayarları kaydedildi.";
  });
export const reviewAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await selection.saveReview(a, text(d, "id"), nest(d));
    return "Puanınız kaydedildi.";
  });
export const studentCheckAction = async (_: FormState, d: FormData) =>
  act((a) => selection.setStudentCheck(a, text(d, "id"), text(d, "check")));
export const decideAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await selection.decideManually(a, text(d, "id"), Object.fromEntries(d));
    return "Karar kaydedildi; adaya e-posta gönderiliyor.";
  });
export const githubAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await refreshGithub(a, text(d, "id"));
    return "GitHub özeti güncellendi.";
  });
export const applySelectionAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await selection.applySelection(a, text(d, "id"), Object.fromEntries(d));
    redirect(`/panel/etkinlikler/${encodeURIComponent(text(d, "id"))}/basvurular`);
  });
export const inviteWaitlistAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const n = await selection.inviteFromWaitlist(a, text(d, "id"));
    return n ? `${n} yedek aday davet edildi.` : "Boş kontenjan veya bekleyen yedek yok.";
  });
export const respondAction = async (_: FormState, d: FormData) =>
  act((a) => respond(a, text(d, "id"), text(d, "attend") === "1"));

export const readNotificationsAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await markRead(a, text(d, "id") || undefined);
  });
export const saveTemplateAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await saveTemplate(a, text(d, "eventId") || null, Object.fromEntries(d));
    return "Şablon kaydedildi.";
  });
