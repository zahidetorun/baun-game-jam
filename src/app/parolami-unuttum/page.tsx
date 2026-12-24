import type { Metadata } from "next";
import { ActionForm, Field, Submit } from "@/components/form";
import { requestResetAction } from "../actions";

export const metadata: Metadata = { title: "Parolamı unuttum" };

export default function Page() {
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-2">Parolamı unuttum</h1>
      <p className="mb-5 text-muted">
        Hesabınızın e-postasını yazın; yeni parola belirlemeniz için bir bağlantı gönderelim.
      </p>
      <ActionForm action={requestResetAction}>
        <div className="grid gap-4">
          <Field label="E-posta" name="email" type="email" autoComplete="username" />
          <Submit>Bağlantı gönder</Submit>
        </div>
      </ActionForm>
    </div>
  );
}
