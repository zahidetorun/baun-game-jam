"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { nest } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";
import { runAction } from "@/server/action";
import { clientInfo } from "@/server/auth/session";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import {
  openAccess,
  prepareAccess,
  resolveAccess,
  sendAccessLink,
  submitApplication,
  withdrawApplication,
} from "@/server/modules/applications";

const text = (d: FormData, k: string) => {
  const v = d.get(k);
  return typeof v === "string" ? v : "";
};
const pathOf = (slug: string) => `/etkinlik/${encodeURIComponent(slug)}`;

export async function requestLinkAction(_: FormState, data: FormData) {
  return runAction(async () => {
    const target = await prepareAccess(text(data, "slug"), { email: text(data, "email") }, (await clientInfo()).ip);
    // Yanıttan sonra çalışır; başvurunun var olup olmadığı süreden anlaşılmaz.
    after(() => sendAccessLink(target).catch((e) => console.error("Başvuru bağlantısı:", e?.code ?? "hata")));
    return "Bağlantıyı e-postanıza gönderdik. Gelmezse istenmeyen klasörüne bakın.";
  });
}
export async function openLinkAction(_: FormState, data: FormData) {
  return runAction(async () => {
    const slug = text(data, "slug"),
      { session, expiresAt } = await openAccess(text(data, "token"));
    (await cookies()).set("basvuru", session, {
      httpOnly: true,
      secure: env().NODE_ENV === "production",
      sameSite: "lax",
      path: pathOf(slug),
      expires: expiresAt,
    });
    redirect(`${pathOf(slug)}/basvuru`);
  });
}
async function access(slug: string) {
  const found = await resolveAccess((await cookies()).get("basvuru")?.value, slug);
  if (!found)
    throw new AppError("UNAUTHENTICATED", "Başvuru oturumunuz sona erdi. Sayfayı yenileyip yeni bir bağlantı isteyin.");
  return found;
}
export async function submitAction(_: FormState, data: FormData) {
  return runAction(async () => {
    const slug = text(data, "slug"),
      file = data.get("transcript"),
      own = await access(slug);
    const upload =
      file instanceof File && file.size > 0 ? { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) } : null;
    const input = nest(data);
    await submitApplication(own, { ...input, answers: input.answers ?? {} }, upload);
    revalidatePath(`${pathOf(slug)}/basvuru`);
    return "Başvurunuz kaydedildi. Onay e-postası gönderiliyor.";
  });
}
export async function withdrawAction(_: FormState, data: FormData) {
  return runAction(async () => {
    const slug = text(data, "slug");
    await withdrawApplication(await access(slug));
    redirect(pathOf(slug));
  });
}
