import { confirmVoteAction } from "@/app/oyun/[slug]/actions";
import { ActionForm, Submit } from "@/components/form";

export const metadata = { title: "Oyunuzu onaylayın", robots: { index: false } };
export default async function VotePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="sheet w-[min(100%-2rem,26rem)] m-auto my-12 md:my-auto">
      <h1 className="mb-3">Oyunuzu onaylayın</h1>
      <p className="mb-5">Onayladıktan sonra oyunuzu değiştiremezsiniz.</p>
      <ActionForm action={confirmVoteAction}>
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        <Submit>Oyumu onayla</Submit>
      </ActionForm>
    </div>
  );
}
