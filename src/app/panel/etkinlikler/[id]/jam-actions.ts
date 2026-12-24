"use server";
import { redirect } from "next/navigation";
import { nest, rows } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";
import * as games from "@/server/modules/games";
import * as jam from "@/server/modules/jam";
import * as jury from "@/server/modules/jury";
import * as teams from "@/server/modules/teams";
import { act, list, text } from "../../act";

const base = (d: FormData) => `/panel/etkinlikler/${encodeURIComponent(text(d, "eventId"))}`;
const entries = (d: FormData) => Object.fromEntries(d);

export const generateTeamsAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.generateTeams(a, text(d, "eventId"));
  });
export const applyTeamsAction = async (_: FormState, d: FormData) =>
  act((a) => teams.applyTeams(a, text(d, "eventId"), text(d, "runId")));
export const moveMemberAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.moveMember(a, text(d, "eventId"), entries(d));
    return "Takımlar güncellendi.";
  });
export const leaveEventAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.leaveEvent(a, text(d, "eventId"), text(d, "userId"), entries(d));
    if (text(d, "userId") === a.id) redirect("/panel");
    return "Katılımcı etkinlikten çıkarıldı.";
  });
export const updateTeamAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.updateTeam(a, text(d, "teamId"), entries(d));
    return "Takım profili kaydedildi.";
  });
export const setDutyAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.setDuty(a, text(d, "teamId"), entries(d));
    return "Göreviniz kaydedildi.";
  });
export const saveTaskAction = async (_: FormState, d: FormData) =>
  act((a) => teams.saveTask(a, text(d, "teamId"), text(d, "id") || null, entries(d)));
export const deleteTaskAction = async (_: FormState, d: FormData) =>
  act((a) => teams.deleteTask(a, text(d, "teamId"), text(d, "id")));
export const addDevlogAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.addDevlog(a, text(d, "teamId"), entries(d));
  });
export const openSupportAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await teams.openSupport(a, text(d, "teamId"), entries(d));
    return "Talebiniz eğitmenlere iletildi.";
  });
export const replySupportAction = async (_: FormState, d: FormData) =>
  act((a) => teams.replySupport(a, text(d, "id"), entries(d)));

export const setThemeAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await jam.setTheme(a, text(d, "eventId"), entries(d));
    return "Tema zamanlandı.";
  });
export const extendJamAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await jam.extendJam(a, text(d, "eventId"), entries(d));
    return "Süre uzatıldı, takımlara haber verildi.";
  });

export const saveGameAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await games.saveGame(a, text(d, "teamId"), { ...entries(d), shots: list(d, "shots") });
    return "Oyun bilgileri kaydedildi.";
  });
export const removeShotAction = async (_: FormState, d: FormData) =>
  act((a) => games.removeShot(a, text(d, "teamId"), text(d, "id")));
export const submitVersionAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const v = await games.submitVersion(a, text(d, "teamId"), { ...entries(d), playable: d.has("playable") });
    return `${v.number}. sürüm teslim edildi.`;
  });
export const finalizeVersionAction = async (_: FormState, d: FormData) =>
  act((a) => games.finalizeVersion(a, text(d, "teamId"), text(d, "id") || null));
export const publishGameAction = async (_: FormState, d: FormData) =>
  act((a) => games.publishGame(a, text(d, "id"), text(d, "publish") === "1"));

export const saveJuryCriteriaAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await jury.saveCriteria(a, text(d, "eventId"), {
      criteria: rows(nest(d).criteria).filter((c) => c.name || c.weight),
    });
    return "Kriterler kaydedildi.";
  });
export const saveJuryReviewAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const submit = text(d, "submit") === "1";
    await jury.saveReview(a, text(d, "id"), { scores: nest(d).scores ?? {}, feedback: text(d, "feedback"), submit });
    if (submit) redirect(`${base(d)}/juri`);
    return "Taslak kaydedildi. Onaylayana kadar değiştirebilirsiniz.";
  });
export const reopenReviewAction = async (_: FormState, d: FormData) =>
  act((a) => jury.reopenReview(a, text(d, "id"), entries(d)));
export const addAwardAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await jury.addAward(a, text(d, "eventId"), entries(d));
    return "Ödül eklendi.";
  });
export const deleteAwardAction = async (_: FormState, d: FormData) =>
  act((a) => jury.deleteAward(a, text(d, "eventId"), text(d, "id")));
export const finalizeResultsAction = async (_: FormState, d: FormData) =>
  act((a) => jury.finalizeResults(a, text(d, "eventId")));
