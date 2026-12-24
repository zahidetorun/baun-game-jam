import { ActionForm, Field, Submit } from "@/components/form";
import { Badge, DataTable, Empty, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { creativeTracking, myCreative } from "@/server/modules/creative";
import { saveCreativeAction } from "../actions";

export const metadata = { title: "Yaratıcı girdiler" };
export default async function CreativePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  const { creative, values, lock } = await orNotFound(myCreative(actor, id));
  const isParticipant = actor.roles.some((r) => r.role === "participant" && r.eventId === id);
  const tracking = can(actor, "creative.track", id) ? await creativeTracking(actor, id) : null;
  return (
    <Page title="Yaratıcı girdiler">
      {isParticipant && (
        <section className="sheet">
          <p className="mb-4">
            Yazdıklarınızı takımlar açıklanana kadar kimse göremez; sonrasında yalnızca takım arkadaşlarınız görür.
            {creative.deadline && ` Son tarih ${formatDateTime(new Date(creative.deadline))}.`}
          </p>
          {lock ? (
            <>
              <p className="font-semibold mb-3">{lock}</p>
              {values ? (
                <ul className="grid gap-2">
                  {creative.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2">
                      <span className="text-muted">{i.label}:</span>
                      {i.type === "color" ? (
                        <>
                          <span className="size-6 rounded border border-line" style={{ background: values[i.id] }} />
                          {values[i.id]}
                        </>
                      ) : (
                        values[i.id]
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">Girdi vermediniz.</p>
              )}
            </>
          ) : (
            <ActionForm action={saveCreativeAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="eventId" value={id} />
              {creative.items.map((i) => (
                <Field
                  key={i.id}
                  className={i.type === "sentence" ? "sm:col-span-2" : ""}
                  label={i.label}
                  name={`values.${i.id}`}
                  type={i.type === "color" ? "color" : "text"}
                  rows={i.type === "sentence" ? 2 : undefined}
                  defaultValue={values?.[i.id] ?? (i.type === "color" ? "#2A7F9E" : "")}
                />
              ))}
              <div className="sm:col-span-2">
                <Submit>Girdileri kaydet</Submit>
              </div>
            </ActionForm>
          )}
        </section>
      )}
      {tracking && (
        <>
          <p className="text-muted">
            {tracking.filter((t) => t.updatedAt).length}/{tracking.length} katılımcı girdilerini verdi. İçerikler burada
            gösterilmez.
          </p>
          {tracking.length === 0 ? (
            <Empty>Katılımını onaylamış kimse yok.</Empty>
          ) : (
            <DataTable head={["Katılımcı", "Durum"]}>
              {tracking.map((t) => (
                <tr key={t.userId}>
                  <td>{t.name}</td>
                  <td>{t.updatedAt ? <Badge tone="ok">Tamam</Badge> : <Badge tone="warn">Eksik</Badge>}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </>
      )}
    </Page>
  );
}
