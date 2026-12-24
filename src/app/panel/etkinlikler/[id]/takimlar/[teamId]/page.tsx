import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { FileImage } from "@/components/game";
import { SupportList } from "@/components/support";
import { ImageUpload } from "@/components/upload";
import { Page } from "@/components/ui";
import { CATEGORY_LABELS } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getTeam } from "@/server/modules/teams";
import {
  addDevlogAction,
  deleteTaskAction,
  openSupportAction,
  saveTaskAction,
  setDutyAction,
  updateTeamAction,
} from "../../jam-actions";

export const metadata = { title: "Takım" };
const COLUMNS = { todo: "Yapılacak", doing: "Yapılıyor", done: "Bitti" } as const;

export default async function TeamPage({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const actor = await requireActor(),
    { id, teamId } = await params;
  const d = await orNotFound(getTeam(actor, teamId)),
    { team, member } = d;
  const hidden = <input type="hidden" name="teamId" value={teamId} />,
    mates = { "": "Kimse", ...Object.fromEntries(d.members.map((m) => [m.userId, m.name])) };
  return (
    <Page
      title={team.name}
      back={{ href: `/panel/etkinlikler/${id}/takimlar`, label: "Takımlara dön" }}
      aside={
        <Link className="btn btn-primary" href={`/panel/etkinlikler/${id}/takimlar/${teamId}/oyun`}>
          {member ? "Oyun ve teslim" : "Oyunu gör"}
        </Link>
      }
    >
      <section className="sheet flex flex-wrap gap-6">
        {team.logoId && (
          <FileImage
            id={team.logoId}
            small
            alt={`${team.name} logosu`}
            className="size-24 object-cover rounded-xl border border-line"
          />
        )}
        <div className="flex-1 min-w-60 grid gap-3">
          {team.bio && <p className="whitespace-pre-line">{team.bio}</p>}
          {team.repoUrl && (
            <a className="link break-all" href={team.repoUrl} target="_blank" rel="noopener noreferrer">
              {team.repoUrl}
            </a>
          )}
          <ul>
            {d.members.map((m) => (
              <li key={m.userId} className="border-t border-line py-2">
                <strong>{m.name}</strong>
                <span className="text-muted">, {m.duty || CATEGORY_LABELS[m.category].toLocaleLowerCase("tr")}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {member && (
        <details className="sheet">
          <summary className="font-semibold">Profili ve görevimi düzenle</summary>
          <div className="mt-4 grid gap-8 md:grid-cols-2">
            <ActionForm action={updateTeamAction} className="grid gap-4">
              {hidden}
              <Field label="Takım adı" name="name" defaultValue={team.name} />
              <Field label="Tanıtım" name="bio" rows={3} defaultValue={team.bio} />
              <Field
                label="GitHub deposu"
                name="repoUrl"
                type="url"
                defaultValue={team.repoUrl ?? ""}
                placeholder="https://github.com/kullanici/depo"
              />
              <ImageUpload label="Logo" name="logoId" />
              <div>
                <Submit>Profili kaydet</Submit>
              </div>
            </ActionForm>
            <ActionForm action={setDutyAction} className="grid gap-4 content-start">
              {hidden}
              <Field
                label="Takımdaki göreviniz"
                name="duty"
                defaultValue={d.members.find((m) => m.userId === actor.id)?.duty}
                placeholder="Oynanış programlama"
                hint="Oyun sayfasında adınızın yanında görünür."
              />
              <div>
                <Submit>Görevimi kaydet</Submit>
              </div>
            </ActionForm>
          </div>
        </details>
      )}
      {member && (
        <section className="sheet">
          <h2 className="mb-1">Yaratıcı girdileriniz</h2>
          <p className="mb-4 text-muted">Bunları yalnızca takımınız görür.</p>
          {d.inputs.length === 0 ? (
            <p>Takımda girdi veren olmadı.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-3">
              {d.inputs.map((x) => (
                <li key={x.userId}>
                  <h3 className="mb-1">{d.members.find((m) => m.userId === x.userId)?.name}</h3>
                  {d.creativeItems.map(
                    (i) =>
                      x.values[i.id] &&
                      (i.type === "color" ? (
                        <span key={i.id} className="inline-flex items-center gap-1.5 mr-3">
                          <span className="size-5 rounded border border-line" style={{ background: x.values[i.id] }} />
                          {x.values[i.id]}
                        </span>
                      ) : (
                        <p key={i.id}>{x.values[i.id]}</p>
                      )),
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className="sheet">
        <h2 className="mb-4">Görevler</h2>
        <div className="grid gap-5 md:grid-cols-3">
          {(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((s) => {
            const list = d.tasks.filter((t) => t.status === s);
            return (
              <div key={s}>
                <h3 className="mb-2">
                  {COLUMNS[s]} ({list.length})
                </h3>
                <ul className="grid gap-2">
                  {list.map((t) => (
                    <li key={t.id} className="rounded-lg border border-line p-3">
                      <p className="break-words">{t.title}</p>
                      <p className="text-sm text-muted">{t.assignee ?? "Atanmadı"}</p>
                      {member && (
                        <details>
                          <summary className="link text-sm py-1">Değiştir</summary>
                          <ActionForm action={saveTaskAction} className="grid gap-2 mt-2">
                            {hidden}
                            <input type="hidden" name="id" value={t.id} />
                            <Field label="Görev" name="title" defaultValue={t.title} />
                            <Field
                              label="Sorumlu"
                              name="assigneeId"
                              options={mates}
                              defaultValue={t.assigneeId ?? ""}
                            />
                            <Field label="Durum" name="status" options={COLUMNS} defaultValue={t.status} />
                            <Submit>Kaydet</Submit>
                          </ActionForm>
                          <div className="mt-2">
                            <ConfirmForm
                              danger
                              action={deleteTaskAction}
                              trigger="Sil"
                              title="Görevi sil"
                              text={t.title}
                              confirm="Görevi sil"
                            >
                              {hidden}
                              <input type="hidden" name="id" value={t.id} />
                            </ConfirmForm>
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        {member && (
          <ActionForm
            action={saveTaskAction}
            resetOnSuccess
            className="mt-5 pt-5 border-t border-line grid gap-3 md:grid-cols-[1fr_14rem_auto] items-end"
          >
            {hidden}
            <Field label="Yeni görev" name="title" />
            <Field label="Sorumlu" name="assigneeId" options={mates} />
            <Submit>Görev ekle</Submit>
          </ActionForm>
        )}
      </section>
      <section className="sheet">
        <h2 className="mb-4">Geliştirme günlüğü</h2>
        {member && (
          <ActionForm action={addDevlogAction} resetOnSuccess className="grid gap-3 mb-5">
            {hidden}
            <Field label="Bugün ne yaptınız?" name="body" rows={3} />
            <ImageUpload label="Görsel (isteğe bağlı)" name="imageId" />
            <div>
              <Submit>Günlüğe ekle</Submit>
            </div>
          </ActionForm>
        )}
        {d.logs.length === 0 ? (
          <p className="text-muted">Henüz kayıt yok.</p>
        ) : (
          <ul>
            {d.logs.map((l) => (
              <li key={l.id} className="border-t border-line py-4">
                <p className="whitespace-pre-line break-words">{l.body}</p>
                {l.imageId && (
                  <FileImage
                    id={l.imageId}
                    small
                    alt=""
                    className="mt-3 max-w-sm w-full h-auto rounded-lg border border-line"
                  />
                )}
                <p className="mt-1 text-sm text-muted">
                  {l.author}, {formatDateTime(l.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="sheet">
        <h2 className="mb-4">Destek talepleri</h2>
        {member && (
          <ActionForm action={openSupportAction} resetOnSuccess className="grid gap-3 mb-5">
            {hidden}
            <Field label="Konu" name="title" />
            <Field label="Sorununuz" name="body" rows={3} />
            <div>
              <Submit className="btn btn-plain">Eğitmenden destek iste</Submit>
            </div>
          </ActionForm>
        )}
        {d.support.length === 0 ? (
          <p className="text-muted">Talep yok.</p>
        ) : (
          <SupportList items={d.support} canClaim={d.canAnswer} />
        )}
      </section>
    </Page>
  );
}
