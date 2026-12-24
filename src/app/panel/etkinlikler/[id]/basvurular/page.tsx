import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import { ApplicationBadge, Empty, Page, pageNumber, Pager } from "@/components/ui";
import { APPLICATION_STATUS, CATEGORY_LABELS, CHECK_LABELS } from "@/lib/application";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listActiveDepartments } from "@/server/modules/catalog";
import { getManagedEvent } from "@/server/modules/events";
import { applicationStats, listApplications, type ApplicationFilters } from "@/server/modules/selection";
import { inviteWaitlistAction } from "../../../actions";

export const metadata = { title: "Başvurular" };
const KEYS = ["q", "category", "status", "check", "year", "department", "reapplicant", "sort"] as const;
const points = (n: number | null) => (n === null ? "" : n.toLocaleString("tr-TR", { maximumFractionDigits: 1 }));

export default async function ApplicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireActor(),
    { id } = await params,
    raw = await searchParams;
  const event = await orNotFound(getManagedEvent(actor, id));
  const query = Object.fromEntries(
    KEYS.flatMap((k) => (typeof raw[k] === "string" && raw[k] ? [[k, raw[k]]] : [])),
  ) as Record<string, string>;
  const page = pageNumber(raw.sayfa);
  const [{ rows, total, pageSize }, stats, faculties] = await orNotFound(
    Promise.all([
      listApplications(actor, id, { ...query, page } as ApplicationFilters),
      applicationStats(actor, id),
      listActiveDepartments(),
    ]),
  );
  const filter = (name: string, label: string, options: Record<string, string>) => (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      <select name={name} defaultValue={query[name] ?? ""} className="input font-normal text-base">
        <option value="">Hepsi</option>
        {Object.entries(options).map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  const quota = { programmer: event.programmerQuota, designer: event.designerQuota };
  return (
    <Page
      title={`${event.name}: başvurular`}
      aside={
        <div className="flex flex-wrap gap-3">
          <a className="btn btn-plain" href={`/panel/etkinlikler/${id}/basvurular/disa-aktar`}>
            CSV indir
          </a>
          {event.status === "published" && (
            <Link className="btn btn-primary" href={`/panel/etkinlikler/${id}/basvurular/secim`}>
              Seçimi hazırla
            </Link>
          )}
        </div>
      }
    >
      <section className="sheet grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {(["programmer", "designer"] as const).map((c) => {
          const s = stats.find((x) => x.category === c);
          return (
            <div key={c}>
              <p className="font-semibold text-lg">
                {CATEGORY_LABELS[c]}: {s?.seated ?? 0}/{quota[c]} dolu
              </p>
              <div aria-hidden="true" className="my-2 h-2 rounded-full bg-tint overflow-hidden">
                <div
                  className="h-full bg-brand"
                  style={{ width: `${Math.min(100, ((s?.seated ?? 0) / Math.max(1, quota[c])) * 100)}%` }}
                />
              </div>
              <p className="text-sm text-muted">
                {s?.total ?? 0} başvuru, {s?.waitlisted ?? 0} yedek, {s?.pending_check ?? 0} öğrencilik kontrolü
                bekliyor
              </p>
            </div>
          );
        })}
        {stats.some((s) => s.waitlisted > 0 && s.seated < quota[s.category]) && (
          <ActionForm action={inviteWaitlistAction}>
            <input type="hidden" name="id" value={id} />
            <Submit className="btn btn-plain">Boş yerlere yedek davet et</Submit>
          </ActionForm>
        )}
      </section>
      <form role="search" className="sheet grid gap-3 grid-cols-2 lg:grid-cols-4 items-end">
        <label className="grid gap-1 text-sm font-semibold col-span-2">
          Ara
          <input
            className="input font-normal text-base"
            type="search"
            name="q"
            defaultValue={query.q}
            placeholder="Ad, e-posta veya öğrenci numarası"
          />
        </label>
        {filter("category", "Kategori", CATEGORY_LABELS)}
        {filter("status", "Durum", APPLICATION_STATUS)}
        {filter("check", "Öğrencilik", CHECK_LABELS)}
        {filter("year", "Sınıf", Object.fromEntries([1, 2, 3, 4, 5, 6].map((y) => [y, `${y}. sınıf`])))}
        {filter(
          "department",
          "Bölüm",
          Object.fromEntries(faculties.flatMap((f) => f.departments.map((d) => [d.id, d.name]))),
        )}
        {filter("reapplicant", "Geçmiş", { 1: "Önceki yıllarda reddedilen" })}
        <label className="grid gap-1 text-sm font-semibold">
          Sırala
          <select name="sort" defaultValue={query.sort ?? "rank"} className="input font-normal text-base">
            <option value="rank">Puan</option>
            <option value="gpa">Not ortalaması</option>
            <option value="name">Ad</option>
            <option value="date">Başvuru tarihi</option>
          </select>
        </label>
        <button className="btn btn-primary">Uygula</button>
      </form>
      {rows.length === 0 ? (
        <Empty>{Object.keys(query).length ? "Bu süzgeçlerle eşleşen başvuru yok." : "Henüz başvuru yok."}</Empty>
      ) : (
        <div className="sheet sheet-flush" tabIndex={0} role="region" aria-label="Tablo">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Aday</th>
                <th scope="col">Bölüm</th>
                <th scope="col">GNO</th>
                <th scope="col">Puan</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link className="link" href={`/panel/etkinlikler/${id}/basvurular/${r.id}`}>
                      {r.name}
                    </Link>
                    <span className="block text-sm text-muted">
                      {CATEGORY_LABELS[r.category]}
                      {r.reapplicant && ", yeniden başvuruyor"}
                    </span>
                  </td>
                  <td>
                    {r.department}
                    <span className="block text-sm text-muted">{r.class_year}. sınıf</span>
                  </td>
                  <td>{r.gpa.toFixed(2).replace(".", ",")}</td>
                  <td>
                    {r.total === null ? (
                      <span className="text-sm text-muted">{r.reviews ? "Önce siz puanlayın" : "Puanlanmadı"}</span>
                    ) : (
                      <>
                        <strong>{points(r.total)}</strong>
                        <span className="block text-sm text-muted">
                          {r.rank}. sıra, {r.reviews} değerlendirme
                        </span>
                      </>
                    )}
                  </td>
                  <td>
                    <ApplicationBadge status={r.status} />
                    {r.waitlist_rank && ` ${r.waitlist_rank}. sıra`}
                    {r.status === "submitted" && (
                      <span className="block mt-1 text-sm text-muted">
                        Öğrencilik: {CHECK_LABELS[r.student_check].toLocaleLowerCase("tr")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} pageSize={pageSize} query={query} />
    </Page>
  );
}
