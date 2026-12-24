"use server";
import { act, text } from "@/app/panel/act";
import type { FormState } from "@/lib/form-state";
import { runAction } from "@/server/action";
import { clientInfo } from "@/server/auth/session";
import { castVote, confirmVote, requestVote } from "@/server/modules/jury";

export const voteAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    await castVote(a, text(d, "id"));
    return "Oyunuz kaydedildi. Teşekkürler!";
  });
export const requestVoteAction = async (_: FormState, d: FormData) =>
  runAction(async () => {
    await requestVote(text(d, "id"), { email: text(d, "email") }, (await clientInfo()).ip);
    return "Onay bağlantısını e-postanıza gönderdik. Oyunuz, bağlantıyı açıp onaylayınca sayılır.";
  });
export const confirmVoteAction = async (_: FormState, d: FormData) =>
  runAction(async () => `${await confirmVote(text(d, "token"))} için oyunuz kaydedildi. Teşekkürler!`);
