import { ActionForm, Check, ConfirmForm, Field, Submit } from "@/components/form";
import { Badge, Empty, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listAnnouncements } from "@/server/modules/announcements";
import { announceAction, cancelAnnouncementAction } from "../community-actions";

export const metadata = { title: "Duyurular" };
const GROUPS = {
  participant: "Katılımcılar",
  instructor: "Eğitmenler",
  assistant: "Yardımcı eğitmenler",
  jury: "Jüri",
  organizer: "Organizatörler",
};

export default async function AnnouncementsPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    rows = await orNotFound(listAnnouncements(actor, id)),
    manage = can(actor, "announcement.manage", id);
  return (
    <Page title="Duyurular">
      {manage && (
        <ActionForm action={announceAction} resetOnSuccess className="sheet">
          <input type="hidden" name="eventId" value={id} />
          <h2 className="mb-4">Yeni duyuru</h2>
          <div className="grid gap-4">
            <Field label="Başlık" name="title" />
            <Field label="Metin" name="body" rows={4} />
            <fieldset>
              <legend className="font-semibold">Kimler görsün</legend>
              <div className="flex flex-wrap gap-x-6">
                {Object.entries(GROUPS).map(([role, label]) => (
                  <Check key={role} name="roles" value={role} label={label} defaultChecked={role === "participant"} />
                ))}
              </div>
            </fieldset>
            <Field
              className="md:max-w-sm"
              label="Yayın zamanı"
              name="publishAt"
              type="datetime-local"
              hint="Boş bırakırsanız hemen yayımlanır."
            />
            <Check name="sendEmail" label="E-posta da gönder" />
          </div>
          <div className="mt-3">
            <Submit>Duyuruyu kaydet</Submit>
          </div>
        </ActionForm>
      )}
      {rows.length === 0 ? (
        <Empty>Henüz duyuru yok.</Empty>
      ) : (
        <ul className="grid gap-4">
          {rows.map((a) => (
            <li key={a.id} className="sheet">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2>{a.title}</h2>
                {!a.publishedAt && <Badge tone="warn">Zamanlandı</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted">
                {a.author}, {formatDateTime(a.publishAt)}
              </p>
              <p className="mt-3 whitespace-pre-line break-words max-w-[68ch]">{a.body}</p>
              {manage && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted">
                    {a.roles.map((r) => ROLE_LABELS[r]).join(", ")}
                    {a.sendEmail && ", e-posta ile"}
                  </p>
                  {!a.publishedAt && (
                    <ConfirmForm
                      danger
                      action={cancelAnnouncementAction}
                      trigger="İptal et"
                      title="Duyuruyu iptal et"
                      text="Zamanlanan duyuru silinir ve kimseye gitmez."
                      confirm="Duyuruyu iptal et"
                    >
                      <input type="hidden" name="eventId" value={id} />
                      <input type="hidden" name="id" value={a.id} />
                    </ConfirmForm>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
