import { Badge, DataTable, Empty, Facts, Meter, Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { attendanceReport } from "@/server/modules/attendance";

export const metadata = { title: "Devam durumu" };
const percent = (n: number | null) =>
  n === null ? "Henüz yok" : `%${n.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;

export default async function AttendanceReportPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params;
  const { rows, threshold, all } = await orNotFound(attendanceReport(actor, id));
  const me = rows[0];
  if (!all)
    return (
      <Page title="Devam durumum">
        {!me ? (
          <Empty>Bu etkinlikte katılımcı değilsiniz.</Empty>
        ) : (
          <section className="sheet grid gap-5">
            <div>
              <p className="text-3xl font-semibold">{percent(me.ratio)}</p>
              <p className="text-muted mb-2">Devam koşulu en az %{threshold}</p>
              <Meter value={me.ratio ?? 0} tone={me.ratio !== null && me.ratio < threshold ? "danger" : undefined} />
            </div>
            {me.ratio !== null && me.ratio < threshold && (
              <p className="font-semibold text-danger">
                Devam koşulunun altındasınız. Mazeretiniz varsa organizatöre bildirin.
              </p>
            )}
            <Facts
              items={[
                ["Biten eğitim", me.held],
                ["Katıldığınız", me.present],
                ["Geç katıldığınız", me.late],
                ["Mazeretli", me.excused],
                ["Mazeretsiz", me.absent],
              ]}
            />
          </section>
        )}
      </Page>
    );
  const low = rows.filter((r) => r.ratio !== null && r.ratio < threshold).length;
  return (
    <Page title="Devam durumu">
      <p className="text-muted">
        Koşul en az %{threshold}. {low ? `${low} kişi koşulu karşılamıyor.` : "Herkes koşulu karşılıyor."}
      </p>
      {rows.length === 0 ? (
        <Empty>Katılımını onaylamış kimse yok.</Empty>
      ) : (
        <DataTable head={["Katılımcı", "Devam", "Katıldı", "Geç", "Mazeretli", "Mazeretsiz"]}>
          {rows.map((r) => (
            <tr key={r.user_id}>
              <td>{r.name}</td>
              <td>
                {r.ratio !== null && r.ratio < threshold ? (
                  <Badge tone="danger">{percent(r.ratio)}</Badge>
                ) : (
                  percent(r.ratio)
                )}
              </td>
              <td>{r.present}</td>
              <td>{r.late}</td>
              <td>{r.excused}</td>
              <td>{r.absent}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Page>
  );
}
