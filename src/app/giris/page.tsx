import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { getActor } from "@/server/auth/session";
import { loginAction } from "../actions";

export const metadata: Metadata = { title: "Giriş yap" };

export default async function Page({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  if (await getActor()) redirect("/panel");
  const { durum } = await searchParams;
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-5">Giriş yap</h1>
      {durum === "parola-belirlendi" && (
        <p role="status" className="mb-4 font-semibold text-brand">
          Parolanız belirlendi. Şimdi giriş yapabilirsiniz.
        </p>
      )}
      {durum === "kayit-tamam" && (
        <p role="status" className="mb-4 font-semibold text-brand">
          E-postanız doğrulandı, kaydınız tamamlandı. Şimdi giriş yapabilirsiniz.
        </p>
      )}
      <ActionForm action={loginAction}>
        <div className="grid gap-4">
          <Field label="E-posta" name="email" type="email" autoComplete="username" />
          <Field label="Parola" name="password" type="password" autoComplete="current-password" />
          <Submit>Giriş yap</Submit>
        </div>
      </ActionForm>
      <p className="mt-5">
        Hesabınız yok mu?{" "}
        <Link className="link" href="/kayit">
          Okul e-postanızla kayıt olun
        </Link>
      </p>
      <p className="mt-2">
        <Link className="link" href="/parolami-unuttum">
          Parolamı unuttum
        </Link>
      </p>
    </div>
  );
}
