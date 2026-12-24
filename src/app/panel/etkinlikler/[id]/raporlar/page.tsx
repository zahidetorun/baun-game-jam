import Link from "next/link";
import { BarList } from "@/components/charts";
import { DataTable, Empty, Page } from "@/components/ui";
import { pick, type SearchParams } from "@/lib/query";
import { orNotFound, requireActor } from "@/server/auth/session";
import { makeReport, REPORTS } from "@/server/modules/reports";

export const metadata = { title: "Raporlar" };
export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requireActor(),
    { id } = await params,
    q = await pick(searchParams, "tur", "ara"),
    type = q.tur ?? "durum",
    report = await orNotFound(makeReport(actor, id, type));
  const fold = (v: unknown) => String(v ?? "").toLocaleLowerCase("tr"),
    rows = q.ara ? report.rows.filter((r) => r.some((c) => fold(c).includes(fold(q.ara)))) : report.rows;
  const file = (format: string) => `/panel/etkinlikler/${id}/rapor?tur=${type}&bicim=${format}`;
  return (
    <Page
      title="Raporlar"
      aside={
        <span className="flex gap-2">
          {[
            ["xlsx", "Excel"],
            ["csv", "CSV"],
            ["pdf", "PDF"],
          ].map(([f, label]) => (
            <a key={f} className="btn btn-plain" href={file(f!)}>
              {label}
            </a>
          ))}
        </span>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] items-start">
        <nav aria-label="Raporlar" className="flex lg:grid gap-px overflow-x-auto">
          {Object.entries(REPORTS).map(([k, r]) => (
            <Link key={k} href={`?tur=${k}`} className="side-link" aria-current={k === type ? "page" : undefined}>
              {r.label}
            </Link>
          ))}
        </nav>
        <div className="grid gap-5 min-w-0">
          <section className="sheet">
            <h2 className="mb-4">{report.title}</h2>
            {report.chart?.some((c) => c.value > 0) ? (
              <>
                <p className="text-sm text-muted mb-3">{report.chartTitle}</p>
                <BarList data={report.chart} />
              </>
            ) : (
              <p className="text-muted">
                {report.rows.length ? "Ayrıntılar aşağıdaki tabloda." : "Bu rapor için henüz veri yok."}
              </p>
            )}
          </section>
          {report.rows.length > 0 && (
            <>
              <form className="flex flex-wrap gap-3" role="search">
                <input type="hidden" name="tur" value={type} />
                <input
                  className="input flex-1 min-w-48"
                  type="search"
                  name="ara"
                  defaultValue={q.ara}
                  aria-label="Tabloda ara"
                  placeholder="Tabloda ara"
                />
                <button className="btn btn-plain">Filtrele</button>
              </form>
              {rows.length === 0 ? (
                <Empty>Aramanızla eşleşen satır yok.</Empty>
              ) : (
                <DataTable head={report.columns}>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((c, k) => (
                        <td key={k} className={typeof c === "number" ? "tabular-nums whitespace-nowrap" : ""}>
                          {typeof c === "number" ? c.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </DataTable>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
