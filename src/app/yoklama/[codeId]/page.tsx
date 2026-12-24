import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import { getActor } from "@/server/auth/session";
import { checkInAction } from "./actions";

export const metadata = { title: "Yoklama", robots: { index: false } };
export default async function CheckInPage({
  params,
  searchParams,
}: {
  params: Promise<{ codeId: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const { codeId } = await params,
    { k } = await searchParams,
    actor = await getActor();
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto text-center">
      <h1 className="mb-3">Yoklama</h1>
      {!actor ? (
        <>
          <p className="mb-5">Önce giriş yapın, ardından ekrandaki kodu yeniden okutun.</p>
          <Link className="btn btn-primary" href="/giris">
            Giriş yap
          </Link>
        </>
      ) : (
        <>
          <p className="mb-5">{actor.name} olarak katılımınız kaydedilecek.</p>
          <ActionForm action={checkInAction}>
            <input type="hidden" name="codeId" value={codeId} />
            <input type="hidden" name="k" value={typeof k === "string" ? k : ""} />
            <Submit className="btn btn-primary w-full">Buradayım</Submit>
          </ActionForm>
        </>
      )}
    </div>
  );
}
