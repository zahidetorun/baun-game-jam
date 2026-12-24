import { ActionForm, Field, Submit } from "@/components/form";
import { Empty, Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { attendanceSheet } from "@/server/modules/attendance";
import { openQrAction, setAttendanceAction } from "../../../actions";

export const metadata = { title: "Yoklama" };
const LABELS = { present: "Katıldı", late: "Geç katıldı", excused: "Mazeretli", absent: "Mazeretsiz yok" };

export default async function AttendancePage({ params }: { params: Promise<{ id: string; trainingId: string }> }) {
  const actor = await requireActor(),
    { id, trainingId } = await params;
  const { training, rows, history } = await orNotFound(attendanceSheet(actor, trainingId));
  const hidden = (
    <>
      <input type="hidden" name="eventId" value={id} />
      <input type="hidden" name="id" value={trainingId} />
    </>
  );
  return (
    <Page
      title={`Yoklama: ${training.title}`}
      back={{ href: `/panel/etkinlikler/${id}/egitimler/${trainingId}`, label: "Eğitime dön" }}
      aside={
        <ActionForm action={openQrAction}>
          {hidden}
          <Submit>QR yoklamayı aç</Submit>
        </ActionForm>
      }
    >
      {rows.length === 0 ? (
        <Empty>Katılımını onaylamış kimse yok.</Empty>
      ) : (
        <ActionForm action={setAttendanceAction} className="sheet">
          {hidden}
          <p className="mb-4 text-muted">
            {rows.filter((r) => r.status).length}/{rows.length} kişinin yoklaması alındı.
          </p>
          <ul>
            {rows.map((r) => (
              <li key={r.userId} className="grid sm:grid-cols-[1fr_14rem] gap-2 items-center border-t border-line py-2">
                <span className="font-medium">
                  {r.name}
                  {r.viaQr && <span className="text-sm text-muted"> (QR)</span>}
                </span>
                <select
                  name={`status.${r.userId}`}
                  defaultValue={r.status ?? ""}
                  aria-label={`${r.name} yoklama durumu`}
                  className="input"
                >
                  <option value="">Alınmadı</option>
                  {Object.entries(LABELS).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          <Field
            className="my-4"
            label="Gerekçe"
            name="reason"
            hint="Alınmış bir yoklamayı değiştiriyorsanız zorunlu."
          />
          <Submit>Yoklamayı kaydet</Submit>
        </ActionForm>
      )}
      {history.length > 0 && (
        <section className="sheet">
          <h2 className="mb-2">Değişiklik geçmişi</h2>
          <ul className="text-sm">
            {history.map((h, i) => (
              <li key={i} className="border-t border-line py-2">
                <strong>{h.person}</strong>: {h.from_status ? `${LABELS[h.from_status]} yerine ` : ""}
                {LABELS[h.to_status]}
                <span className="text-muted">
                  , {h.actor}, {h.at}
                  {h.reason && `, ${h.reason}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
