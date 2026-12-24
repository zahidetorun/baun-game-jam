import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { setPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Parola belirle", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-5">Yeni parola belirle</h1>
      {typeof token !== "string" ? (
        <p>
          Bağlantı eksik.{" "}
          <Link className="link" href="/parolami-unuttum">
            Yeni bağlantı isteyin
          </Link>
          .
        </p>
      ) : (
        <ActionForm action={setPasswordAction}>
          <input type="hidden" name="token" value={token} />
          <div className="grid gap-4">
            <Field
              label="Yeni parola"
              name="password"
              type="password"
              autoComplete="new-password"
              hint="En az 10 karakter. Birkaç kelimelik bir cümle iyi bir seçimdir."
            />
            <Field label="Yeni parola (yeniden)" name="passwordAgain" type="password" autoComplete="new-password" />
            <Submit>Parolayı kaydet</Submit>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
