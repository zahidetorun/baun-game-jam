"use server";
import { act, text } from "@/app/panel/act";
import type { FormState } from "@/lib/form-state";
import { checkIn } from "@/server/modules/attendance";

export const checkInAction = async (_: FormState, d: FormData) =>
  act(async (a) => {
    const { status, training } = await checkIn(a, text(d, "codeId"), text(d, "k"));
    return status === "late" ? `${training}: geç katıldınız olarak kaydedildi.` : `${training}: yoklamanız alındı.`;
  });
