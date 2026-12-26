"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { FormState } from "@/lib/form-state";
import { runAction } from "@/server/action";
import {
  clearSessionCookie,
  clientInfo,
  getActor,
  setSessionCookie,
  setSignupCookie,
  signupToken,
} from "@/server/auth/session";
import { processOutbox } from "@/server/modules/mail";
import { resendCode, startSignup, verifySignup } from "@/server/modules/signup";
import { login, requestPasswordReset, revokeOwnSession, setPasswordWithToken } from "@/server/modules/auth";

export async function toggleThemeAction() {
  const jar = await cookies();
  jar.set("tema", jar.get("tema")?.value === "light" ? "dark" : "light", {
    path: "/",
    maxAge: 31_536_000,
    sameSite: "lax",
  });
}

export async function loginAction(_: FormState, data: FormData) {
  return runAction(async () => {
    const session = await login(Object.fromEntries(data), await clientInfo());
    await setSessionCookie(session.token, session.expiresAt);
    redirect("/panel");
  });
}

/** Kod beklenirken arka plan işçisinin sırası beklenmez. */
const deliverNow = () => after(() => processOutbox().catch(() => console.error("Kayıt e-postası gönderilemedi.")));

export async function signupAction(_: FormState, data: FormData) {
  return runAction(async () => {
    await setSignupCookie(await startSignup(Object.fromEntries(data), (await clientInfo()).ip));
    deliverNow();
    redirect("/kayit/dogrula");
  });
}

export async function resendCodeAction(_: FormState, _data: FormData) {
  return runAction(async () => {
    await resendCode(await signupToken());
    deliverNow();
    return "Yeni kod gönderdik. Önceki kod artık geçmez.";
  });
}

export async function verifySignupAction(_: FormState, data: FormData) {
  return runAction(async () => {
    await verifySignup(await signupToken(), Object.fromEntries(data));
    await setSignupCookie(null);
    redirect("/giris?durum=kayit-tamam");
  });
}

export async function logoutAction() {
  const actor = await getActor();
  if (actor) await revokeOwnSession(actor, actor.sessionId);
  await clearSessionCookie();
  redirect("/");
}

export async function requestResetAction(_: FormState, data: FormData) {
  const input = Object.fromEntries(data),
    { ip } = await clientInfo();
  // Yanıttan sonra çalışır: yanıt süresi hesabın var olup olmadığını ele vermez.
  after(() => requestPasswordReset(input, ip).catch((e) => console.error("Sıfırlama isteği:", e?.code ?? "hata")));
  return {
    ok: true,
    message: "Bu adresle bir hesap varsa bağlantıyı gönderdik. Gelen kutunuzu ve istenmeyen klasörünü kontrol edin.",
  };
}

export async function setPasswordAction(_: FormState, data: FormData) {
  return runAction(async () => {
    await setPasswordWithToken(Object.fromEntries(data));
    await clearSessionCookie();
    redirect("/giris?durum=parola-belirlendi");
  });
}
