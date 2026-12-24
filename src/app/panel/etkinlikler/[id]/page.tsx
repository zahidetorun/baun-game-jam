import Link from "next/link";
import { ActionForm, ConfirmForm, Field, Submit } from "@/components/form";
import { EventBadge, Page } from "@/components/ui";
import { toLocalInput } from "@/lib/dates";
import { ROLE_LABELS, STAFF_ROLES } from "@/lib/roles";
import { FONTS, LAYOUTS } from "@/lib/theme";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getManagedEvent, listStaff } from "@/server/modules/events";
import {
  assignStaffAction,
  removeStaffAction,
  setStatusAction,
  updateEventAction,
  updateThemeAction,
} from "../../actions";

export const metadata = { title: "Etkinliği düzenle" };
const DATES = {
  applicationStart: "Başvuru başlangıcı",
  applicationEnd: "Başvuru bitişi",
  trainingStart: "Eğitim başlangıcı",
  trainingEnd: "Eğitim bitişi",
  jamStart: "Game Jam başlangıcı",
  jamEnd: "Game Jam bitişi",
  resultsAt: "Sonuçların açıklanması",
} as const;

export default async function EventEditPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const event = await orNotFound(getManagedEvent(actor, id));
  const staff = await listStaff(actor, id);
  const open = event.status !== "archived";
  const editable = open && can(actor, "event.update", id),
    staffable = open && can(actor, "event.assignStaff", id);
  const canOrganizer = can(actor, "event.assignOrganizer", id);
  const ids = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={event.version} />
    </>
  );
  const status = (to: string, trigger: string, text: string) => (
    <ConfirmForm
      action={setStatusAction}
      trigger={trigger}
      title={trigger}
      text={text}
      confirm={trigger}
      danger={to === "archived"}
    >
      {ids}
      <input type="hidden" name="status" value={to} />
    </ConfirmForm>
  );
  return (
    <Page
      title={`${event.name} ${event.year}`}
      aside={
        <Link className="btn btn-plain" href={`/panel/etkinlikler/${id}/onizleme`}>
          Ön izle
        </Link>
      }
    >
      <section className="sheet flex flex-wrap items-center gap-3">
        <p className="mr-auto">
          <EventBadge status={event.status} />
          {event.status !== "draft" && (
            <>
              {" "}
              <Link className="link ml-3" href={`/etkinlik/${event.slug}`}>
                Sayfayı aç
              </Link>
            </>
          )}
        </p>
        {editable && event.status === "draft" && status("published", "Yayınla", "Etkinlik sayfası herkese açılır.")}
        {editable && event.status === "published" && (
          <>
            {status("draft", "Yayından kaldır", "Sayfa ziyaretçilere kapanır ve yeniden taslak olur.")}
            {status(
              "archived",
              "Arşivle",
              "Etkinlik kalıcı arşive taşınır. Bilgileri, teması ve ekibi bir daha değiştirilemez.",
            )}
          </>
        )}
        {!open && <p className="text-muted">Arşivlenen etkinlik değiştirilemez.</p>}
      </section>

      {editable && (
        <>
          <ActionForm action={updateEventAction} className="sheet">
            {ids}
            <h2 className="mb-4">Bilgiler</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Etkinlik adı" name="name" defaultValue={event.name} />
              <Field label="Yıl" name="year" type="number" defaultValue={event.year} />
              <Field label="Sayfa adresi" name="slug" defaultValue={event.slug} />
              <Field label="Konum" name="location" defaultValue={event.location} />
              <Field label="İletişim e-postası" name="contactEmail" type="email" defaultValue={event.contactEmail} />
              <Field label="Kısa tanıtım" name="summary" defaultValue={event.summary} />
              <Field
                className="md:col-span-2"
                label="Açıklama"
                name="description"
                rows={5}
                defaultValue={event.description}
              />
              <Field className="md:col-span-2" label="Kurallar" name="rules" rows={5} defaultValue={event.rules} />
            </div>
            <h3 className="mt-6 mb-3">Takvim (Türkiye saati)</h3>
            <div className="grid gap-4 md:grid-cols-2">
              {(Object.keys(DATES) as (keyof typeof DATES)[]).map((k) => (
                <Field key={k} label={DATES[k]} name={k} type="datetime-local" defaultValue={toLocalInput(event[k])} />
              ))}
            </div>
            <h3 className="mt-6 mb-3">Kontenjan</h3>
            <div className="grid gap-4 grid-cols-2">
              <Field
                label="Programcı"
                name="programmerQuota"
                type="number"
                min={0}
                defaultValue={event.programmerQuota}
              />
              <Field label="Tasarımcı" name="designerQuota" type="number" min={0} defaultValue={event.designerQuota} />
            </div>
            <div className="mt-5">
              <Submit>Bilgileri kaydet</Submit>
            </div>
          </ActionForm>

          <ActionForm action={updateThemeAction} className="sheet">
            {ids}
            <h2 className="mb-4">Görsel tema</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Arka plan" name="background" type="color" defaultValue={event.theme.background} />
              <Field label="Yazı" name="ink" type="color" defaultValue={event.theme.ink} />
              <Field label="Vurgu" name="accent" type="color" defaultValue={event.theme.accent} />
              <Field
                label="Başlık yazı tipi"
                name="font"
                defaultValue={event.theme.font}
                options={Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, f.label]))}
              />
              <Field label="Sayfa düzeni" name="layout" defaultValue={event.theme.layout} options={LAYOUTS} />
            </div>
            <div className="my-4 flex flex-wrap gap-6">
              <label className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  className="size-5"
                  name="showCountdown"
                  defaultChecked={event.theme.showCountdown}
                />
                Geri sayımı göster
              </label>
              <label className="flex items-center gap-2 py-2">
                <input type="checkbox" className="size-5" name="showQuotas" defaultChecked={event.theme.showQuotas} />
                Kontenjanı göster
              </label>
            </div>
            <Submit>Temayı kaydet</Submit>
          </ActionForm>
        </>
      )}

      <section className="sheet">
        <h2 className="mb-3">Ekip</h2>
        {staff.length === 0 && <p className="text-muted">Henüz kimse atanmadı.</p>}
        <ul>
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3">
              <span>
                <strong>{s.name}</strong>, {ROLE_LABELS[s.role]}
                {staffable && <span className="block text-sm text-muted break-all">{s.email}</span>}
              </span>
              {staffable && (s.role !== "organizer" || canOrganizer) && (
                <ConfirmForm
                  danger
                  action={removeStaffAction}
                  trigger="Görevden al"
                  title="Görevden al"
                  text={`${s.name} bu etkinlikteki yetkisini hemen kaybeder.`}
                  confirm="Görevden al"
                >
                  {ids}
                  <input type="hidden" name="assignmentId" value={s.id} />
                </ConfirmForm>
              )}
            </li>
          ))}
        </ul>
        {staffable && (
          <ActionForm action={assignStaffAction} className="mt-4" resetOnSuccess>
            {ids}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Kişinin e-postası" name="email" type="email" />
              <Field
                label="Görev"
                name="role"
                defaultValue="instructor"
                options={Object.fromEntries(
                  STAFF_ROLES.filter((r) => r !== "organizer" || canOrganizer).map((r) => [r, ROLE_LABELS[r]]),
                )}
              />
            </div>
            <div className="mt-4">
              <Submit>Ekibe ekle</Submit>
            </div>
          </ActionForm>
        )}
      </section>
    </Page>
  );
}
