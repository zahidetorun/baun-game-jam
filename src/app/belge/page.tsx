import { redirect } from "next/navigation";
import { pick, type SearchParams } from "@/lib/query";

export const metadata = { title: "Belge doğrulama" };
export default async function VerifyForm({ searchParams }: { searchParams: SearchParams }) {
  const { no } = await pick(searchParams, "no");
  if (no) redirect(`/belge/${encodeURIComponent(no.trim())}`);
  return (
    <div className="wrap py-12 md:py-20 max-w-2xl! grid gap-6">
      <h1 className="headline text-3xl md:text-4xl">Belge doğrulama</h1>
      <form className="sheet grid gap-4">
        <label className="font-semibold">
          Belge numarası
          <input className="input mt-1 font-normal" name="no" required placeholder="BAUN-2026-…" autoComplete="off" />
        </label>
        <div>
          <button className="btn btn-primary">Doğrula</button>
        </div>
      </form>
    </div>
  );
}
