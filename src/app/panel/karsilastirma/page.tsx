import { BarList } from "@/components/charts";
import { DataTable, Empty, Page } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { orNotFound, requireActor } from "@/server/auth/session";
import { compareEvents } from "@/server/modules/reports";

export const metadata = { title: "Yıllar arası rapor" };
export default async function ComparePage() {
  const rows = await orNotFound(compareEvents(await requireActor())),
    name = (r: (typeof rows)[number]) => `${r.name} ${r.year}`;
  const charts = [
    ["Başvuru", "applications"],
    ["Katılımcı", "participants"],
    ["Oyun", "games"],
  ] as const;
  return (
    <Page
      title="Yıllar arası rapor"
      aside={
        rows.length > 0 && (
          <a className="btn btn-plain" href="/panel/karsilastirma/excel">
            Excel indir
          </a>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty>Karşılaştırılacak etkinlik yok.</Empty>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            {charts.map(([label, key]) => (
              <section key={key} className="sheet">
                <h2 className="mb-4">{label}</h2>
                <BarList data={rows.map((r) => ({ label: name(r), value: r[key] }))} />
              </section>
            ))}
          </div>
          <DataTable
            head={[
              "Etkinlik",
              "Başvuru",
              "Kabul oranı",
              "Tekrar başvuru",
              "Katılımcı",
              "Eğitim",
              "Takım",
              "Oyun",
              "Halk oyu",
              "Gider",
            ]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-medium whitespace-nowrap">{name(r)}</td>
                <td>{r.applications}</td>
                <td>{r.applications ? `%${Math.round((r.accepted / r.applications) * 100)}` : ""}</td>
                <td>{r.returning}</td>
                <td>{r.participants}</td>
                <td className="whitespace-nowrap">{r.hours} saat</td>
                <td>{r.teams}</td>
                <td>{r.games}</td>
                <td>{r.votes}</td>
                <td className="whitespace-nowrap">{formatMoney(r.expense)}</td>
              </tr>
            ))}
          </DataTable>
        </>
      )}
    </Page>
  );
}
