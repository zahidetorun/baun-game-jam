import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, DataTable, Empty, Meter, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { getManagedEvent } from "@/server/modules/events";
import { juryBoard, previewResults, readResults } from "@/server/modules/jury";
import {
  addAwardAction,
  deleteAwardAction,
  finalizeResultsAction,
  reopenReviewAction,
  saveJuryCriteriaAction,
} from "../jam-actions";

export const metadata = { title: "Jüri ve sonuçlar" };
const KIND = {
  rank: "Sıralama",
  criterion: "Kriter birincisi",
  votes: "Halkın favorisi",
  manual: "Organizatör seçimi",
};
const score = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });

export default async function JuryPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    event = await orNotFound(getManagedEvent(actor, id)),
    b = await orNotFound(juryBoard(actor, id));
  const isJury = actor.roles.some((r) => r.role === "jury" && r.eventId === id),
    hidden = <input type="hidden" name="eventId" value={id} />;
  const review = (gameId: string, juryId: string) => b.reviews.find((r) => r.gameId === gameId && r.juryId === juryId);
  const done = b.reviews.filter((r) => r.submittedAt).length,
    all = b.jury.length * b.games.length;
  const preview = b.manage && !b.finalized ? await previewResults(actor, id) : null,
    final = b.finalized ? await readResults(db(), id, b.manage) : null;
  return (
    <Page title="Jüri ve sonuçlar">
      {isJury && (
        <section className="sheet">
          <h2 className="mb-2">Değerlendireceğiniz oyunlar</h2>
          {b.games.length === 0 ? (
            <p className="text-muted">Henüz oyun yok.</p>
          ) : (
            <ul>
              {b.games.map((g) => {
                const r = review(g.id, actor.id);
                return (
                  <li
                    key={g.id}
                    className="border-t border-line py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <span>
                      <strong>{g.title}</strong> <span className="text-muted">{g.team}</span>{" "}
                      {r?.submittedAt ? (
                        <Badge tone="ok">Onayladınız</Badge>
                      ) : r ? (
                        <Badge tone="warn">Taslak</Badge>
                      ) : (
                        <Badge tone="quiet">Bekliyor</Badge>
                      )}
                    </span>
                    {g.finalVersionId && (
                      <Link className="btn btn-plain" href={`/panel/etkinlikler/${id}/juri/${g.id}`}>
                        {r?.submittedAt ? "Görüntüle" : "Değerlendir"}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {final && (
        <>
          <h2>Kesinleşen sonuçlar</h2>
          <p className="text-muted">
            {event.resultsAt &&
              (event.resultsAt > new Date()
                ? `Katılımcılar ${formatDateTime(event.resultsAt)} tarihinde görecek.`
                : "Sonuçlar yayında.")}
          </p>
          <DataTable head={["Sıra", "Oyun", "Puan", "Halk oyu"]}>
            {final.ranking.map((r) => (
              <tr key={r.gameId}>
                <td>{r.rank}</td>
                <td>
                  {r.title}
                  <span className="block text-sm text-muted">{r.team}</span>
                </td>
                <td>{score(r.score)}</td>
                <td>{r.votes}</td>
              </tr>
            ))}
          </DataTable>
          {final.awards.length > 0 && (
            <section className="sheet">
              <h2 className="mb-2">Ödüller</h2>
              <ul>
                {final.awards.map((a, i) => (
                  <li key={i} className="border-t border-line py-2">
                    <strong>{a.name}</strong>: {a.title} ({a.team}){a.prize && `, ${a.prize}`}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {b.manage && (
        <section className="sheet">
          <h2 className="mb-2">
            İlerleme: {done}/{all}
          </h2>
          <Meter value={done} max={all || 1} />
          {b.jury.length === 0 ? (
            <p className="mt-3 text-muted">Jüri üyelerini Etkinlik sayfasındaki ekip bölümünden ekleyin.</p>
          ) : (
            <ul className="mt-4">
              {b.games.map((g) => (
                <li key={g.id} className="border-t border-line py-3">
                  <p className="font-semibold">{g.title}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                    {b.jury.map((j) => {
                      const r = review(g.id, j.id);
                      return (
                        <li key={j.id} className="flex items-center gap-2">
                          {j.name}{" "}
                          <Badge tone={r?.submittedAt ? "ok" : r ? "warn" : "quiet"}>
                            {r?.submittedAt ? "Onayladı" : r ? "Taslak" : "Eksik"}
                          </Badge>
                          {r?.submittedAt && !b.finalized && (
                            <ConfirmForm
                              action={reopenReviewAction}
                              trigger="Yeniden aç"
                              title="Değerlendirmeyi yeniden aç"
                              text={`${j.name} puanlarını değiştirip yeniden onaylayabilir. Puanları siz değiştiremezsiniz.`}
                              confirm="Yeniden aç"
                            >
                              <input type="hidden" name="id" value={r.id} />
                              <Field className="mb-4" label="Gerekçe" name="reason" />
                            </ConfirmForm>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {preview && preview.ranked.length > 0 && (
        <section className="sheet">
          <h2 className="mb-1">Geçici sıralama</h2>
          <p className="mb-3 text-muted">
            {preview.missing.length
              ? `Değerlendirmesi eksik: ${preview.missing.join(", ")}.`
              : "Bütün oyunlar değerlendirildi."}
          </p>
          <ol>
            {preview.ranked.map((r) => (
              <li key={r.gameId} className="border-t border-line py-2 flex justify-between gap-3">
                <span>
                  {r.rank}. {r.title}
                </span>
                <span className="tabular-nums">
                  {score(r.score)} puan, {r.votes} oy
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-4">
            <ConfirmForm
              action={finalizeResultsAction}
              trigger="Sonuçları kesinleştir"
              title="Sonuçları kesinleştir"
              text={`Puanlar ve ödüller kilitlenir. ${event.resultsAt ? `Herkes ${formatDateTime(event.resultsAt)} tarihinde görür.` : ""} Geri alınamaz.`}
              confirm="Sonuçları kesinleştir"
            >
              {hidden}
            </ConfirmForm>
          </div>
        </section>
      )}
      {b.manage && !b.finalized && (
        <>
          <ActionForm action={saveJuryCriteriaAction} className="sheet">
            {hidden}
            <h2 className="mb-1">Jüri kriterleri</h2>
            <p className="mb-4 text-muted">Ağırlıkların toplamı 100 olmalı. İlk değerlendirmeden sonra kilitlenir.</p>
            <div className="grid gap-4">
              {Array.from({ length: Math.max(5, b.criteria.length + 1) }, (_, i) => b.criteria[i]).map((c, i) => (
                <div key={i} className="grid gap-3 grid-cols-3 md:grid-cols-[1fr_7rem_7rem_7rem]">
                  <Field
                    className="col-span-3 md:col-span-1"
                    label={`Kriter ${i + 1}`}
                    name={`criteria.${i}.name`}
                    defaultValue={c?.name ?? ""}
                  />
                  <Field label="En az" name={`criteria.${i}.minScore`} type="number" defaultValue={c?.minScore ?? 0} />
                  <Field
                    label="En çok"
                    name={`criteria.${i}.maxScore`}
                    type="number"
                    defaultValue={c?.maxScore ?? 10}
                  />
                  <Field label="Ağırlık" name={`criteria.${i}.weight`} type="number" defaultValue={c?.weight ?? ""} />
                </div>
              ))}
            </div>
            <div className="mt-4">
              <Submit>Kriterleri kaydet</Submit>
            </div>
          </ActionForm>
          <section className="sheet">
            <h2 className="mb-3">Ödül kategorileri</h2>
            {b.awards.length === 0 ? (
              <Empty>Henüz ödül tanımlanmadı.</Empty>
            ) : (
              <ul className="mb-5">
                {b.awards.map((a) => (
                  <li key={a.id} className="border-t border-line py-2 flex items-center justify-between gap-3">
                    <span>
                      <strong>{a.name}</strong>{" "}
                      <span className="text-muted">
                        {KIND[a.kind]}
                        {a.rank && `, ${a.rank}. sıra`}
                        {a.criterionId && `, ${b.criteria.find((c) => c.id === a.criterionId)?.name}`}
                        {a.gameId && `, ${b.games.find((g) => g.id === a.gameId)?.title}`}
                        {a.prize && `. ${a.prize}`}
                      </span>
                    </span>
                    <ConfirmForm
                      danger
                      action={deleteAwardAction}
                      trigger="Sil"
                      title="Ödülü sil"
                      text={a.name}
                      confirm="Ödülü sil"
                    >
                      {hidden}
                      <input type="hidden" name="id" value={a.id} />
                    </ConfirmForm>
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={addAwardAction} resetOnSuccess>
              {hidden}
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Ödülün adı" name="name" placeholder="Birincilik ödülü" />
                <Field label="Ödül (isteğe bağlı)" name="prize" />
                <Field label="Nasıl belirlenir" name="kind" options={KIND} />
                <Field label="Sıra (sıralama için)" name="rank" type="number" min={1} />
                <Field
                  label="Kriter (kriter birincisi için)"
                  name="criterionId"
                  options={{ "": "Seçin", ...Object.fromEntries(b.criteria.map((c) => [c.id, c.name])) }}
                />
                <Field
                  label="Oyun (organizatör seçimi için)"
                  name="gameId"
                  options={{ "": "Seçin", ...Object.fromEntries(b.games.map((g) => [g.id, g.title])) }}
                />
              </div>
              <div className="mt-4">
                <Submit>Ödül ekle</Submit>
              </div>
            </ActionForm>
          </section>
        </>
      )}
    </Page>
  );
}
