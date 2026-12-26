import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { getActor } from "@/server/auth/session";
import { env } from "@/server/env";
import { signupAction } from "../actions";

export const metadata: Metadata = { title: "Kayıt ol" };

export default async function Page() {
  if (await getActor()) redirect("/panel");
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] mx-auto my-12">
      <h1 className="mb-2">Kayıt ol</h1>
      <p className="mb-5 text-muted">Okul e-postanıza 6 haneli bir kod göndereceğiz.</p>
      <ActionForm action={signupAction}>
        <div className="grid gap-4">
          <Field label="Ad soyad" name="name" autoComplete="name" />
          <Field
            label="Okul e-postası"
            name="email"
            type="email"
            autoComplete="username"
            placeholder={`numara@${env().SIGNUP_DOMAINS[0]}`}
          />
          <Field
            label="Parola"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="En az 10 karakter. Okul e-postanızın parolasını kullanmayın."
          />
          <Field label="Parola (yeniden)" name="passwordAgain" type="password" autoComplete="new-password" />
          <Submit>Kod gönder</Submit>
        </div>
      </ActionForm>
      <p className="mt-5">
        Hesabınız var mı?{" "}
        <Link className="link" href="/giris">
          Giriş yapın
        </Link>
      </p>
    </div>
  );
}
