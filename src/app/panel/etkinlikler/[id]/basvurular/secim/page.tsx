import Link from "next/link";
import { ConfirmForm } from "@/components/form";
import { Page } from "@/components/ui";
import { CATEGORY_LABELS } from "@/lib/application";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getManagedEvent } from "@/server/modules/events";
import { previewSelection, type RankedRow } from "@/server/modules/selection";
import { applySelectionAction } from "../../../../actions";

export const metadata = { title: "Seçim ön izlemesi" };

export default async function SelectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ yedek?: string }>;
}) {
  const actor = await requireActor(),
    { id } = await params;
  const event = await orNotFound(getManagedEvent(actor, id));
  const p = await orNotFound(previewSelection(actor, id, (await searchParams).yedek ?? 5));
  const count = p.accept.length + p.waitlist.length + p.reject.length;
  const list = (title: string, rows: RankedRow[], note: string) => (
    <section className="sheet">
      <h2>
        {title}: {rows.length}
      </h2>
      <p className="text-muted mb-2">{note}</p>
      {(["programmer", "designer"] as const).map((c) => {
        const part = rows.filter((r) => r.category === c);
        return (
          part.length > 0 && (
            <div key={c} className="mt-3">
              <h3 className="pb-2">{CATEGORY_LABELS[c]}</h3>
              <ol>
                {part.map((r) => (
                  <li key={r.id} className="flex justify-between gap-4 border-t border-line py-2">
                    <Link className="link" href={`/panel/etkinlikler/${id}/basvurular/${r.id}`}>
                      {r.name}
                    </Link>
                    <span>
                      {r.total === null
                        ? "Puan yok"
                        : `${r.total.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} puan`}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )
        );
      })}
    </section>
  );
  return (
    <Page
      title={`${event.name}: seçim ön izlemesi`}
      back={{ href: `/panel/etkinlikler/${id}/basvurular`, label: "Başvurulara dön" }}
    >
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 font-semibold">
          Kategori başına yedek
          <input
            className="input font-normal max-w-40"
            type="number"
            name="yedek"
            min={0}
            max={200}
            defaultValue={p.waitlistSize}
          />
        </label>
        <button className="btn btn-plain">Yeniden hesapla</button>
      </form>
      <section className="sheet">
        {!p.closed ? (
          <p>Listeler, başvuru süresi bittikten sonra uygulanabilir.</p>
        ) : p.notReady.length ? (
          <p>{p.notReady.length} başvurunun öğrencilik kontrolü veya puanı eksik. Aşağıdan tamamlayın.</p>
        ) : count === 0 ? (
          <p>Karar bekleyen başvuru yok.</p>
        ) : (
          <>
            <p className="mb-4">
              {p.accept.length} aday davet edilecek, {p.waitlist.length} aday yedeğe alınacak, {p.reject.length} başvuru
              kabul edilmeyecek.
            </p>
            <ConfirmForm
              action={applySelectionAction}
              trigger="Listeleri uygula"
              title="Listeleri uygula"
              text={`${count} adaya sonucu e-postayla gönderilir. Toplu olarak geri alınamaz.`}
              confirm="Listeleri uygula"
            >
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="waitlistSize" value={p.waitlistSize} />
              <input type="hidden" name="fingerprint" value={p.fingerprint} />
            </ConfirmForm>
          </>
        )}
      </section>
      {p.notReady.length > 0 &&
        list("Eksik değerlendirme", p.notReady, "Öğrencilik durumu doğrulanmalı ve yeterli sayıda puan verilmeli.")}
      {list("Asil liste", p.accept, "Kontenjan içinde kalan en yüksek puanlı adaylar.")}
      {list("Yedek liste", p.waitlist, "Yer açıldıkça bu sırayla davet edilir.")}
      {list("Kabul edilmeyecekler", p.reject, "Sıralama dışında kalan veya öğrenciliği doğrulanamayan adaylar.")}
    </Page>
  );
}
