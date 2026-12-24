import { ActionForm, Field } from "@/components/form";
import { GameView } from "@/components/game";
import { Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { reviewableGame } from "@/server/modules/games";
import { myReview } from "@/server/modules/jury";
import { saveJuryReviewAction } from "../../jam-actions";

export const metadata = { title: "Oyunu değerlendir" };
export default async function ReviewPage({ params }: { params: Promise<{ id: string; gameId: string }> }) {
  const actor = await requireActor(),
    { id, gameId } = await params;
  const mine = await orNotFound(myReview(actor, gameId)),
    d = await orNotFound(reviewableGame(actor, gameId)),
    locked = mine.review?.submittedAt;
  return (
    <Page title={d.game.title} back={{ href: `/panel/etkinlikler/${id}/juri`, label: "Oyun listesine dön" }}>
      <GameView d={d} />
      <section className="sheet">
        <h2 className="mb-1">Değerlendirmeniz</h2>
        {locked ? (
          <>
            <p className="mb-3 text-muted">{formatDateTime(locked)} tarihinde onayladınız; artık değişmez.</p>
            <ul className="mb-3">
              {mine.criteria.map((c) => (
                <li key={c.id} className="border-t border-line py-2">
                  {c.name}: <strong>{mine.scores[c.id]}</strong>/{c.maxScore}
                </li>
              ))}
            </ul>
            <p className="whitespace-pre-line">{mine.review!.feedback}</p>
          </>
        ) : mine.criteria.length === 0 ? (
          <p>Organizatör henüz kriterleri tanımlamadı.</p>
        ) : (
          <ActionForm action={saveJuryReviewAction}>
            <input type="hidden" name="eventId" value={id} />
            <input type="hidden" name="id" value={gameId} />
            <p className="mb-4 text-muted">Diğer jüri üyelerinin puanlarını görmezsiniz, onlar da sizinkini görmez.</p>
            <div className="grid gap-4 md:grid-cols-3">
              {mine.criteria.map((c) => (
                <Field
                  key={c.id}
                  label={`${c.name} (${c.minScore}–${c.maxScore})`}
                  name={`scores.${c.id}`}
                  type="number"
                  min={c.minScore}
                  max={c.maxScore}
                  defaultValue={mine.scores[c.id] ?? ""}
                  hint={`Ağırlık: %${c.weight}`}
                />
              ))}
            </div>
            <Field
              className="my-4"
              label="Takıma geri bildirim"
              name="feedback"
              rows={5}
              defaultValue={mine.review?.feedback}
              hint="Sonuçlar açıklanınca takım adınız olmadan okur."
            />
            <div className="flex flex-wrap gap-3">
              <button className="btn btn-plain" name="submit" value="0">
                Taslağı kaydet
              </button>
              <button className="btn btn-primary" name="submit" value="1">
                Değerlendirmeyi onayla
              </button>
            </div>
            <p className="mt-2 text-sm text-muted">Onayladıktan sonra değiştiremezsiniz.</p>
          </ActionForm>
        )}
      </section>
    </Page>
  );
}
