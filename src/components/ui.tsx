import Link from "next/link";

export const Page = ({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) => (
  <div className="grid gap-6 content-start">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1>{title}</h1>{aside}</div>
    {children}
  </div>
);

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="sheet text-muted">{children}</p>;

export function Pager({ page, total, pageSize, query }: { page: number; total: number; pageSize: number; query?: Record<string, string> }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => ({ query: { ...query, sayfa: p } });
  return (
    <nav aria-label="Sayfalar" className="flex items-center gap-4">
      {page > 1 && <Link className="link py-2" href={href(page - 1)}>Önceki</Link>}
      <span>{total} kayıt, sayfa {page}/{last}</span>
      {page < last && <Link className="link py-2" href={href(page + 1)}>Sonraki</Link>}
    </nav>
  );
}
export const pageNumber = (v: unknown) => Math.min(100_000, Math.max(1, Math.floor(Number(v)) || 1));

export function EventTabs({ id, show }: { id: string; show: { review: boolean; configure: boolean } }) {
  const base = `/panel/etkinlikler/${id}`;
  const tabs = [[base, "Etkinlik"], ...(show.review ? [[`${base}/basvurular`, "Başvurular"]] : []), ...(show.configure ? [[`${base}/basvuru-ayarlari`, "Başvuru ayarları"]] : [])] as [string, string][];
  return tabs.length < 2 ? null : <nav aria-label="Etkinlik bölümleri" className="flex flex-wrap gap-x-6">{tabs.map(([href, label]) => <Link key={href} href={href} className="link py-2">{label}</Link>)}</nav>;
}
