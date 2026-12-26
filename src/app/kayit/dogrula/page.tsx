import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { signupToken } from "@/server/auth/session";
import { resendCodeAction, verifySignupAction } from "../../actions";

export const metadata: Metadata = { title: "E-postanı doğrula", robots: { index: false } };

export default async function Page() {
  if (!(await signupToken())) redirect("/kayit");
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-2">E-postanızı doğrulayın</h1>
      <p className="mb-5 text-muted">
        Okul e-postanıza 6 haneli bir kod gönderdik. Outlook&apos;ta gelen kutunuza, bulamazsanız Önemsiz klasörüne
        bakın. Kod 15 dakika geçerlidir.
      </p>
      <ActionForm action={verifySignupAction}>
        <div className="grid gap-4">
          <Field label="Doğrulama kodu" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={9} />
          <Submit>Doğrula</Submit>
        </div>
      </ActionForm>
      <ActionForm action={resendCodeAction} className="mt-5">
        <Submit className="btn btn-plain">Yeni kod gönder</Submit>
      </ActionForm>
      <p className="mt-5">
        <Link className="link" href="/kayit">
          Bilgileri değiştir
        </Link>
      </p>
    </div>
  );
}
