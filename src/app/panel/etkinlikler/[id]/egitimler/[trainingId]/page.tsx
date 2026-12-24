import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { DocumentUpload, VideoUpload } from "@/components/upload";
import { Badge, Facts, Page } from "@/components/ui";
import { formatDateTime, formatDay, formatTime } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getTraining } from "@/server/modules/trainings";
import { addMaterialAction, answerAction, askAction, feedbackAction, removeMaterialAction } from "../../actions";

export const metadata = { title: "Eğitim" };
const STATUS = { present: "Katıldınız", late: "Geç katıldınız", excused: "Mazeretli", absent: "Yok yazıldınız" };
const RATING = { "": "Seçin", 5: "5, çok iyi", 4: "4, iyi", 3: "3, orta", 2: "2, zayıf", 1: "1, çok zayıf" };

export default async function TrainingPage({ params }: { params: Promise<{ id: string; trainingId: string }> }) {
  const actor = await requireActor(),
    { id, trainingId } = await params,
    base = `/panel/etkinlikler/${id}/egitimler`;
  const {
    training: t,
    staff,
    materials,
    questions,
    teach,
    isParticipant,
    myStatus,
    feedback,
    myFeedback,
  } = await orNotFound(getTraining(actor, trainingId));
  const hidden = <input type="hidden" name="id" value={t.id} />,
    ended = t.endsAt <= new Date();
  return (
    <Page
      title={t.title}
      back={{ href: base, label: "Programa dön" }}
      aside={
        <div className="flex flex-wrap gap-3">
          {teach && !t.cancelledAt && (
            <Link className="btn btn-primary" href={`${base}/${t.id}/yoklama`}>
              Yoklama al
            </Link>
          )}
          {can(actor, "training.manage", id) && !t.cancelledAt && (
            <Link className="btn btn-plain" href={`${base}/${t.id}/duzenle`}>
              Düzenle
            </Link>
          )}
        </div>
      }
    >
      {t.cancelledAt && (
        <p className="sheet border-danger!">
          <Badge tone="danger">İptal edildi</Badge> <span className="ml-2">{t.cancelReason}</span>
        </p>
      )}
      <section className="sheet grid gap-4">
        <Facts
          items={[
            ["Gün", formatDay(t.startsAt)],
            ["Saat", `${formatTime(t.startsAt)} – ${formatTime(t.endsAt)}`],
            ["Konum", t.location],
            [
              "Eğitmenler",
              staff.length
                ? staff.map((s) => `${s.name} (${ROLE_LABELS[s.role].toLocaleLowerCase("tr")})`).join(", ")
                : "Atanmadı",
            ],
            ...(isParticipant && myStatus ? [["Yoklamanız", STATUS[myStatus]] as [string, string]] : []),
          ]}
        />
        {t.description && <p className="whitespace-pre-line max-w-[70ch]">{t.description}</p>}
      </section>
      <section className="sheet">
        <h2 className="mb-3">Materyaller</h2>
        {materials.length === 0 && <p className="text-muted">Henüz materyal paylaşılmadı.</p>}
        <ul>
          {materials.map((m) => (
            <li
              key={m.id}
              className="border-t border-line first:border-0 py-3 flex flex-wrap items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{m.title}</p>
                {m.kind === "note" && <p className="whitespace-pre-line max-w-[70ch]">{m.body}</p>}
                {m.kind === "link" && (
                  <a className="link break-all" href={m.url!} target="_blank" rel="noopener noreferrer">
                    {m.url}
                  </a>
                )}
                {m.kind === "file" &&
                  m.fileId &&
                  (m.fileKind === "video" ? (
                    <video
                      controls
                      preload="metadata"
                      className="mt-2 max-h-80 rounded-lg"
                      src={`/dosya/${m.fileId}`}
                    />
                  ) : (
                    <a className="link" href={`/dosya/${m.fileId}`}>
                      {m.fileName} ({Math.max(1, Math.round((m.size ?? 0) / 1024))} KB)
                    </a>
                  ))}
                <p className="text-sm text-muted">{m.author}</p>
              </div>
              {(m.authorId === actor.id || can(actor, "training.manage", id)) && (
                <ConfirmForm
                  danger
                  action={removeMaterialAction}
                  trigger="Sil"
                  title="Materyali sil"
                  text={`${m.title} kalıcı olarak silinir.`}
                  confirm="Materyali sil"
                >
                  <input type="hidden" name="id" value={m.id} />
                </ConfirmForm>
              )}
            </li>
          ))}
        </ul>
        {teach && (
          <details className="mt-4 border-t border-line pt-4">
            <summary className="font-semibold">Materyal ekle</summary>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              <ActionForm action={addMaterialAction} resetOnSuccess className="grid gap-3 content-start">
                <h3>Not</h3>
                {hidden}
                <input type="hidden" name="kind" value="note" />
                <Field label="Başlık" name="title" />
                <Field label="Metin" name="body" rows={4} />
                <div>
                  <Submit>Notu ekle</Submit>
                </div>
              </ActionForm>
              <ActionForm action={addMaterialAction} resetOnSuccess className="grid gap-3 content-start">
                <h3>Bağlantı veya kaynak kodu deposu</h3>
                {hidden}
                <input type="hidden" name="kind" value="link" />
                <Field label="Başlık" name="title" />
                <Field label="Adres" name="url" type="url" placeholder="https://" />
                <div>
                  <Submit>Bağlantıyı ekle</Submit>
                </div>
              </ActionForm>
              <ActionForm action={addMaterialAction} className="grid gap-3 content-start">
                <h3>Sunum, PDF veya kod arşivi</h3>
                {hidden}
                <input type="hidden" name="kind" value="file" />
                <input type="hidden" name="fileKind" value="document" />
                <Field label="Başlık" name="title" />
                <DocumentUpload label="Dosya" name="fileId" />
                <div>
                  <Submit>Dosyayı ekle</Submit>
                </div>
              </ActionForm>
              <ActionForm action={addMaterialAction} className="grid gap-3 content-start">
                <h3>Video</h3>
                {hidden}
                <input type="hidden" name="kind" value="file" />
                <input type="hidden" name="fileKind" value="video" />
                <Field label="Başlık" name="title" />
                <VideoUpload label="Video" name="fileId" />
                <div>
                  <Submit>Videoyu ekle</Submit>
                </div>
              </ActionForm>
            </div>
          </details>
        )}
      </section>
      <section className="sheet">
        <h2 className="mb-3">Sorular</h2>
        <ActionForm action={askAction} resetOnSuccess className="grid gap-3">
          {hidden}
          <Field label="Eğitmene sorun" name="body" rows={2} />
          <div>
            <Submit className="btn btn-plain">Soruyu gönder</Submit>
          </div>
        </ActionForm>
        <ul className="mt-4">
          {questions.map((q) => (
            <li key={q.id} className="border-t border-line py-4">
              <p className="whitespace-pre-line">{q.body}</p>
              <p className="text-sm text-muted">
                {q.author}, {formatDateTime(q.createdAt)}
              </p>
              {q.answers.map((x, i) => (
                <div key={i} className="mt-3 ml-4 pl-4 border-l-2 border-brand">
                  <p className="whitespace-pre-line">{x.body}</p>
                  <p className="text-sm text-muted">
                    {x.author}, {formatDateTime(x.createdAt)}
                  </p>
                </div>
              ))}
              {teach && (
                <details className="mt-2">
                  <summary className="link inline-block py-1">Yanıtla</summary>
                  <ActionForm action={answerAction} resetOnSuccess className="grid gap-3 mt-2">
                    <input type="hidden" name="id" value={q.id} />
                    <Field label="Yanıt" name="body" rows={3} />
                    <div>
                      <Submit>Yanıtı gönder</Submit>
                    </div>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
      {isParticipant && ended && !t.cancelledAt && (
        <section className="sheet">
          <h2 className="mb-1">Eğitimi değerlendirin</h2>
          <p className="mb-4 text-muted">Eğitmen puanınızı ve yorumunuzu adınız olmadan görür.</p>
          <ActionForm action={feedbackAction} className="grid gap-3 max-w-xl">
            {hidden}
            <Field label="Puan" name="rating" options={RATING} defaultValue={myFeedback?.rating ?? ""} />
            <Field label="Yorum (isteğe bağlı)" name="comment" rows={3} defaultValue={myFeedback?.comment ?? ""} />
            <div>
              <Submit>Değerlendirmeyi kaydet</Submit>
            </div>
          </ActionForm>
        </section>
      )}
      {feedback && (
        <section className="sheet">
          <h2 className="mb-2">Katılımcı değerlendirmeleri</h2>
          {feedback.count === 0 ? (
            <p className="text-muted">Henüz değerlendirme yok.</p>
          ) : (
            <>
              <p className="font-semibold">
                {feedback.average!.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} / 5, {feedback.count}{" "}
                değerlendirme
              </p>
              <ul>
                {feedback.comments.map((c, i) => (
                  <li key={i} className="border-t border-line py-2 mt-2">
                    {c.comment} <span className="text-sm text-muted">({c.rating}/5)</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </Page>
  );
}
