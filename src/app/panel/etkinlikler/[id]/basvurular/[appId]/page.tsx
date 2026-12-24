import { notFound } from "next/navigation";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { ApplicationBadge, Page } from "@/components/ui";
import { APPLICATION_STATUS, CATEGORY_LABELS, CHECK_LABELS } from "@/lib/application";
import { formatDate, formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { cachedGithub } from "@/server/modules/github";
import { getApplication } from "@/server/modules/selection";
import { decideAction, githubAction, reviewAction, studentCheckAction } from "../../../../actions";

export const metadata = { title: "Başvuru" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string; appId: string }> }) {
  const actor = await requireActor(),
    { id, appId } = await params;
  const data = await orNotFound(getApplication(actor, appId));
  const { app, criteria, config, own } = data;
  if (app.eventId !== id) notFound();
  const github = await cachedGithub(app.githubUrl);
  const pending = app.status === "submitted";
  const hidden = <input type="hidden" name="id" value={app.id} />;
  const external = (href: string) => (
    <a className="link break-all" href={href} target="_blank" rel="noopener noreferrer nofollow">
      {href}
    </a>
  );
  const info: [string, React.ReactNode][] = [
    ...(app.anonymizedAt
      ? []
      : ([
          ["Öğrenci numarası", app.studentNo],
          ["E-posta", app.email],
          ["Telefon", app.phone],
        ] as [string, React.ReactNode][])),
    ["Bölüm", `${data.department}, ${data.faculty}`],
    ["Sınıf", `${app.classYear}. sınıf${config.priorityYears.includes(app.classYear) ? " (öncelikli)" : ""}`],
    ["Not ortalaması", app.gpa.replace(".", ",")],
    ["Başvuru", formatDateTime(app.createdAt)],
    ["Son değişiklik", formatDateTime(app.updatedAt)],
  ];
  const texts: [string, string | null][] = [
    ["Oyun geliştirme deneyimi", app.experience],
    ["Teknoloji ve araçlar", app.tools],
    ["Motivasyon", app.motivation],
    ...config.questions.map((q) => [q.label, app.answers[q.id] ?? null] as [string, string | null]),
  ];
  const decision = (value: string, label: string, text: string, danger = false) => (
    <ConfirmForm action={decideAction} trigger={label} title={label} text={text} confirm={label} danger={danger}>
      {hidden}
      <input type="hidden" name="decision" value={value} />
      <Field
        className="mb-4"
        label="Gerekçe"
        name="reason"
        rows={3}
        hint="İşlem geçmişine kaydedilir, adaya gönderilmez."
      />
    </ConfirmForm>
  );
  return (
    <Page
      title={app.name}
      back={{ href: `/panel/etkinlikler/${id}/basvurular`, label: "Başvurulara dön" }}
      aside={<ApplicationBadge status={app.status} />}
    >
      <section className="sheet">
        <h2>{CATEGORY_LABELS[app.category]} adayı</h2>
        {app.decisionReason && <p className="mt-2">Gerekçe: {app.decisionReason}</p>}
        {data.history.length > 0 && (
          <p className="mt-2 font-semibold">
            Önceki başvurular:{" "}
            {data.history
              .map((h) => `${h.event} ${h.year} (${APPLICATION_STATUS[h.status].toLocaleLowerCase("tr")})`)
              .join("; ")}
          </p>
        )}
        {app.anonymizedAt && (
          <p className="mt-2">
            Saklama süresi dolduğu için kişisel bilgiler {formatDate(app.anonymizedAt)} tarihinde silindi.
          </p>
        )}
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {info.map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="sheet">
        <h2 className="mb-2">Öğrencilik kontrolü: {CHECK_LABELS[app.studentCheck].toLocaleLowerCase("tr")}</h2>
        <p className="mb-4">
          Transkriptteki ad, numara, bölüm ve ortalamayı yukarıdaki bilgilerle karşılaştırın. OBS bağlantısı olmadığı
          için bu kontrol elle yapılır.
        </p>
        <div className="flex flex-wrap gap-3">
          {data.transcriptSize !== null ? (
            <a className="btn btn-plain" href={`/panel/etkinlikler/${id}/basvurular/${app.id}/transkript`}>
              Transkripti indir ({Math.max(1, Math.round(data.transcriptSize / 1024))} KB)
            </a>
          ) : (
            <p>Transkript saklama süresi dolduğu için silindi.</p>
          )}
          {pending &&
            (["verified", "rejected"] as const)
              .filter((c) => c !== app.studentCheck)
              .map((c) => (
                <ActionForm key={c} action={studentCheckAction}>
                  {hidden}
                  <input type="hidden" name="check" value={c} />
                  <Submit className={`btn ${c === "verified" ? "btn-primary" : "btn-danger"}`}>
                    {c === "verified" ? "Doğrulandı olarak işaretle" : "Doğrulanamadı olarak işaretle"}
                  </Submit>
                </ActionForm>
              ))}
        </div>
      </section>
      <section className="sheet">
        <h2 className="mb-3">Deneyim ve bağlantılar</h2>
        <div className="grid gap-4">
          {texts
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <h3>{k}</h3>
                <p className="whitespace-pre-line break-words">{v}</p>
              </div>
            ))}
          {app.portfolioUrl && (
            <div>
              <h3>Portfolyo</h3>
              {external(app.portfolioUrl)}
            </div>
          )}
          {app.githubUrl && (
            <div>
              <h3>GitHub</h3>
              {external(app.githubUrl)}
              {github && (
                <>
                  <p className="mt-2">
                    {github.data.publicRepos} açık depo, {github.data.followers} takipçi, üyelik{" "}
                    {formatDate(new Date(github.data.createdAt))}
                  </p>
                  <ul className="my-2">
                    {github.data.repos.map((r) => (
                      <li key={r.name}>
                        <a className="link" href={r.url} target="_blank" rel="noopener noreferrer nofollow">
                          {r.name}
                        </a>
                        {r.language && `, ${r.language}`}, {r.stars} yıldız
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted">{formatDateTime(github.fetchedAt)} tarihli özet</p>
                </>
              )}
              <ActionForm action={githubAction} className="mt-2">
                {hidden}
                <Submit className="btn btn-plain">{github ? "Özeti yenile" : "GitHub özetini getir"}</Submit>
              </ActionForm>
            </div>
          )}
        </div>
      </section>
      <section className="sheet">
        <h2 className="mb-3">Puanınız</h2>
        {own && app.updatedAt > own.updatedAt && (
          <p className="mb-3 font-semibold text-danger">Aday, siz puanladıktan sonra başvurusunu değiştirdi.</p>
        )}
        {pending ? (
          <ActionForm action={reviewAction}>
            {hidden}
            <div className="grid gap-4 md:grid-cols-3">
              {criteria.map((c) => (
                <Field
                  key={c.id}
                  label={`${c.name} (0–${c.maxScore})`}
                  name={`scores.${c.id}`}
                  type="number"
                  min={0}
                  max={c.maxScore}
                  defaultValue={own?.scores[c.id] ?? ""}
                  hint={`Ağırlık: %${c.weight}`}
                />
              ))}
            </div>
            <Field
              className="my-4"
              label="Özel notunuz"
              name="note"
              rows={3}
              defaultValue={own?.note ?? ""}
              hint="Yalnızca siz görürsünüz."
            />
            <Submit>Puanı kaydet</Submit>
          </ActionForm>
        ) : own ? (
          <p>{criteria.map((c) => `${c.name}: ${own.scores[c.id]}/${c.maxScore}`).join(", ")}</p>
        ) : (
          <p>Bu adayı puanlamadınız.</p>
        )}
        {data.hiddenReviews > 0 && (
          <p className="mt-4 text-muted">
            {data.hiddenReviews} organizatör puan verdi. Kendi puanınızı kaydedince görünür.
          </p>
        )}
        {data.others.length > 0 && (
          <div className="mt-5">
            <h3 className="pb-2">Diğer değerlendirmeler</h3>
            <ul>
              {data.others.map((r) => (
                <li key={r.reviewer} className="border-t border-line py-2">
                  <strong>{r.reviewer}</strong>:{" "}
                  {criteria.map((c) => `${c.name} ${r.scores[c.id]}/${c.maxScore}`).join(", ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {["submitted", "waitlisted", "rejected", "expired"].includes(app.status) && (
        <section className="sheet">
          <h2 className="mb-2">Sıralama dışı karar</h2>
          <p className="mb-4">Başvuru süresi bittikten sonra, gerekçesiyle birlikte verilir.</p>
          <div className="flex flex-wrap gap-3">
            {decision("accept", "Kabul et", `${app.name} hemen davet edilir.`)}
            {["submitted", "rejected"].includes(app.status) &&
              decision("waitlist", "Yedeğe al", "Yedek listenin sonuna eklenir.")}
            {["submitted", "waitlisted"].includes(app.status) &&
              decision("reject", "Kabul etme", "Adaya sonucu e-postayla gönderilir.", true)}
          </div>
        </section>
      )}
    </Page>
  );
}
