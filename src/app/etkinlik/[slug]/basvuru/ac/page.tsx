import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import { openLinkAction } from "../actions";

export const metadata = { title: "Başvuruyu aç", robots: { index: false } };

// Bağlantı düğmeyle tüketilir: e-posta güvenlik tarayıcıları adresi açsa bile bağlantı yanmaz.
export default async function OpenPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug } = await params,
    { token } = await searchParams;
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-4">Başvuru formu</h1>
      <p className="mb-5">E-postanız doğrulandı. Formu bu cihazda 3 saat boyunca açık tutabilirsiniz.</p>
      <ActionForm action={openLinkAction}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        <Submit>Formu aç</Submit>
      </ActionForm>
      <p className="mt-5">
        <Link className="link" href={`/etkinlik/${slug}/basvuru`}>
          Yeni bağlantı iste
        </Link>
      </p>
    </div>
  );
}
