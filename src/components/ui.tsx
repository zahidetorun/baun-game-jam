import Link from "next/link";
import { APPLICATION_STATUS, type ApplicationStatus } from "@/lib/application";
import { STATUS_LABELS } from "@/lib/roles";

export const Page = ({
  title,
  children,
  aside,
  back,
}: {
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
  back?: { href: string; label: string };
}) => (
  <div className="grid gap-5 content-start grid-cols-[minmax(0,1fr)]">
    <div>
      {back && (
        <p className="mb-2 text-sm">
          <Link className="link" href={back.href}>
            {back.label}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 min-h-11">
        <h1>{title}</h1>
        {aside}
      </div>
    </div>
    {children}
  </div>
);

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="sheet text-muted text-center py-10">{children}</p>
);

type Tone = "ok" | "warn" | "danger" | "quiet" | "info";
export const Badge = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => (
  <span className={`badge ${tone === "info" ? "" : `badge-${tone}`}`}>{children}</span>
);

export const EventBadge = ({ status }: { status: keyof typeof STATUS_LABELS }) => (
  <Badge tone={({ draft: "warn", published: "ok", archived: "quiet" } as const)[status]}>{STATUS_LABELS[status]}</Badge>
);
const APP_TONE: Record<ApplicationStatus, Tone> = {
  submitted: "info",
  accepted: "warn",
  confirmed: "ok",
  declined: "quiet",
  expired: "quiet",
  waitlisted: "warn",
  rejected: "danger",
  withdrawn: "quiet",
};
const SHORT: Partial<Record<ApplicationStatus, string>> = { accepted: "Onay bekleniyor" };
export const ApplicationBadge = ({ status }: { status: ApplicationStatus }) => (
  <Badge tone={APP_TONE[status]}>{SHORT[status] ?? APPLICATION_STATUS[status]}</Badge>
);

export function Pager({
  page,
  total,
  pageSize,
  query,
}: {
  page: number;
  total: number;
  pageSize: number;
  query?: Record<string, string>;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => ({ query: { ...query, sayfa: p } });
  return (
    <nav aria-label="Sayfalar" className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <span>
        {total} kayıt, sayfa {page}/{last}
      </span>
      {last > 1 && (
        <span className="flex gap-2">
          {page > 1 && (
            <Link className="btn btn-plain" href={href(page - 1)}>
              Önceki
            </Link>
          )}
          {page < last && (
            <Link className="btn btn-plain" href={href(page + 1)}>
              Sonraki
            </Link>
          )}
        </span>
      )}
    </nav>
  );
}
export const pageNumber = (v: unknown) => Math.min(100_000, Math.max(1, Math.floor(Number(v)) || 1));

/** Ad–değer çiftleri. */
export const Facts = ({ items }: { items: [string, React.ReactNode][] }) => (
  <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
    {items.map(([k, v]) => (
      <div key={k}>
        <dt className="text-sm text-muted">{k}</dt>
        <dd className="break-words font-medium">{v}</dd>
      </div>
    ))}
  </dl>
);
export const DataTable = ({ head, children }: { head: string[]; children: React.ReactNode }) => (
  <div className="sheet sheet-flush" tabIndex={0} role="region" aria-label="Tablo">
    <table className="table">
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h || <span className="sr-only">İşlemler</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
export const Meter = ({ value, max = 100, tone }: { value: number; max?: number; tone?: "danger" }) => (
  <div aria-hidden="true" className="h-2 rounded-full bg-tint overflow-hidden">
    <div
      className={`h-full ${tone ? "bg-danger" : "bg-brand"}`}
      style={{ width: `${Math.max(0, Math.min(100, (value / Math.max(max, 0.0001)) * 100))}%` }}
    />
  </div>
);
