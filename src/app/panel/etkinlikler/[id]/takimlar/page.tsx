import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, Empty, Page } from "@/components/ui";
import { CATEGORY_LABELS } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { myTeamId } from "@/server/modules/membership";
import { listTeams, teamAdmin } from "@/server/modules/teams";
import { applyTeamsAction, generateTeamsAction, leaveEventAction, moveMemberAction } from "../jam-actions";

export const metadata = { title: "Takımlar" };
const KIND = { draft: "Taslak", applied: "Takımlar kuruldu", manual: "Elle değişiklik" };

export default async function TeamsPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    base = `/panel/etkinlikler/${id}/takimlar`;
  const teams = await orNotFound(listTeams(actor, id)),
    mine = await myTeamId(actor, id),
    monitor = can(actor, "jam.monitor", id);
  const admin = can(actor, "team.manage", id) ? await teamAdmin(actor, id) : null;
  const hidden = <input type="hidden" name="eventId" value={id} />;
  const people = admin
    ? Object.fromEntries(
        admin.people.map((p) => [
          p.id,
          `${p.name} (${p.category ? CATEGORY_LABELS[p.category].toLocaleLowerCase("tr") : "kategori yok"})`,
        ]),
      )
    : {};
  return (
    <Page
      title="Takımlar"
      aside={
        mine ? (
          <Link className="btn btn-primary" href={`${base}/${mine}`}>
            Takımımın alanı
          </Link>
        ) : (
          admin && (
            <ActionForm action={generateTeamsAction}>
              {hidden}
              <Submit>{admin.draft || teams.length ? "Yeniden oluştur" : "Takımları oluştur"}</Submit>
            </ActionForm>
          )
        )
      }
    >
      {admin && (
        <p className="text-muted">
          Kural: {admin.rules.teamCount} takım, her birinde {admin.rules.programmersPerTeam} programcı ve{" "}
          {admin.rules.designersPerTeam} tasarımcı. Şu an{" "}
          {admin.people.filter((p) => p.category === "programmer").length} programcı,{" "}
          {admin.people.filter((p) => p.category === "designer").length} tasarımcı var.{" "}
          <Link className="link" href={`/panel/etkinlikler/${id}/kurallar`}>
            Kuralı değiştir
          </Link>
        </p>
      )}
      {admin?.draft && (
        <section className="sheet border-brand!">
          <h2 className="mb-1">Ön izleme</h2>
          <p className="mb-4 text-muted">
            Henüz uygulanmadı. Beğenmezseniz yeniden oluşturun. Tohum: {admin.draft.seed}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-5">
            {admin.draft.result.map((t) => (
              <li key={t.name}>
                <h3>{t.name}</h3>
                <ul>
                  {t.members.map((m) => (
                    <li key={m.userId}>
                      {m.name}{" "}
                      <span className="text-sm text-muted">{CATEGORY_LABELS[m.category].toLocaleLowerCase("tr")}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <ConfirmForm
            action={applyTeamsAction}
            trigger="Bu takımları uygula"
            title="Takımları uygula"
            text={
              teams.length
                ? "Var olan takımlar, görevleri ve günlükleriyle birlikte silinip yenileri kurulur. Üyelere e-posta gider."
                : "Takımlar açıklanır ve üyelere e-posta gider."
            }
            confirm="Takımları uygula"
            danger={teams.length > 0}
          >
            {hidden}
            <input type="hidden" name="runId" value={admin.draft.id} />
          </ConfirmForm>
        </section>
      )}
      {teams.length === 0 ? (
        !admin?.draft && <Empty>Takımlar henüz açıklanmadı.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => (
            <li key={t.id} className="sheet">
              <h2 className="mb-2">
                {monitor || t.id === mine ? (
                  <Link className="hover:underline" href={`${base}/${t.id}`}>
                    {t.name}
                  </Link>
                ) : (
                  t.name
                )}{" "}
                {t.id === mine && <Badge tone="ok">Sizin takımınız</Badge>}
              </h2>
              <ul>
                {t.members.map((m) => (
                  <li key={m.userId}>
                    {m.name}{" "}
                    <span className="text-sm text-muted">
                      {m.duty || CATEGORY_LABELS[m.category].toLocaleLowerCase("tr")}
                    </span>
                  </li>
                ))}
                {t.members.length === 0 && <li className="text-muted">Üye kalmadı</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {admin && admin.unplaced.length > 0 && (
        <p className="sheet">
          <strong>Takımı olmayanlar:</strong> {admin.unplaced.map((p) => p.name).join(", ")}
        </p>
      )}
      {admin && teams.length > 0 && (
        <section className="sheet">
          <h2 className="mb-4">Elle değişiklik</h2>
          <ActionForm action={moveMemberAction} resetOnSuccess>
            {hidden}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Katılımcı" name="userId" options={{ "": "Seçin", ...people }} />
              <Field
                label="Nereye"
                name="target"
                options={{ "": "Seçin" }}
                groups={[
                  { label: "Takıma taşı", options: Object.fromEntries(teams.map((t) => [`team:${t.id}`, t.name])) },
                  {
                    label: "Biriyle yer değiştir",
                    options: Object.fromEntries(
                      teams.flatMap((t) => t.members.map((m) => [`user:${m.userId}`, `${m.name}, ${t.name}`])),
                    ),
                  },
                ]}
              />
              <Field
                className="md:col-span-2"
                label="Gerekçe"
                name="reason"
                hint="Oluşturma geçmişine yazılır ve kişiye bildirilir."
              />
            </div>
            <div className="mt-4">
              <Submit>Değişikliği yap</Submit>
            </div>
          </ActionForm>
        </section>
      )}
      {admin && admin.people.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Etkinlikten çıkar</h2>
          <p className="mb-4 text-muted">Kişinin takım, materyal ve oyun erişimi hemen kapanır.</p>
          <ActionForm action={leaveEventAction} resetOnSuccess>
            {hidden}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Katılımcı" name="userId" options={{ "": "Seçin", ...people }} />
              <Field label="Gerekçe" name="reason" />
            </div>
            <div className="mt-4">
              <Submit className="btn btn-danger">Etkinlikten çıkar</Submit>
            </div>
          </ActionForm>
        </section>
      )}
      {!admin && actor.roles.some((r) => r.role === "participant" && r.eventId === id) && (
        <div>
          <ConfirmForm
            danger
            action={leaveEventAction}
            trigger="Etkinlikten ayrıl"
            title="Etkinlikten ayrıl"
            text="Takımınızdan çıkarsınız ve etkinliğe erişiminiz hemen kapanır. Geri alınamaz."
            confirm="Etkinlikten ayrıl"
          >
            {hidden}
            <input type="hidden" name="userId" value={actor.id} />
            <Field className="mb-4" label="Ayrılma nedeni" name="reason" rows={2} />
          </ConfirmForm>
        </div>
      )}
      {admin && admin.runs.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Oluşturma geçmişi</h2>
          <ul className="text-sm">
            {admin.runs.map((r) => (
              <li key={r.id} className="border-t border-line py-2">
                <strong>{KIND[r.kind]}</strong>
                {r.seed && `, tohum ${r.seed}`}
                {r.note && `: ${r.note}`}
                <span className="text-muted">
                  {" "}
                  ({r.actor}, {formatDateTime(r.createdAt)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
