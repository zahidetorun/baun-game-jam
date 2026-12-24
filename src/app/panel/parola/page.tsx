import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { getActor } from "@/server/auth/session";
import { changePasswordAction } from "../actions";

export const metadata = { title: "Parola değiştir" };

export default async function PasswordPage() {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  return (
    <Page title="Parola değiştir">
      {actor.mustChangePassword && (
        <p className="font-semibold">Geçici parolayla giriş yaptınız. Devam etmek için kendi parolanızı belirleyin.</p>
      )}
      <ActionForm action={changePasswordAction} className="sheet max-w-md" resetOnSuccess>
        <div className="grid gap-4">
          <Field label="Şu anki parola" name="current" type="password" autoComplete="current-password" />
          <Field
            label="Yeni parola"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="En az 10 karakter."
          />
          <Field label="Yeni parola (yeniden)" name="passwordAgain" type="password" autoComplete="new-password" />
          <Submit>Parolayı değiştir</Submit>
        </div>
      </ActionForm>
      {!actor.mustChangePassword && (
        <p>
          <Link className="link" href="/panel">
            Panele dön
          </Link>
        </p>
      )}
    </Page>
  );
}
