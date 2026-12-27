/**
 * Sunucuda çizilen küçük grafikler. Tek seri olduğu için tek renk ve açıklamasız;
 * her işaretin değeri üzerine gelince, klavyeyle veya tablodan okunur.
 */
export function ColumnChart({
  data,
  unit,
  label,
}: {
  data: { label: string; value: number }[];
  unit: string;
  label: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value)),
    peak = data.findIndex((d) => d.value === max);
  return (
    <figure aria-label={label}>
      <div className="bars flex items-end gap-0.5 h-40 border-b border-line">
        {data.map((d, i) => (
          <div key={i} className="group relative flex-1 h-full flex items-end" title={`${d.label}: ${d.value} ${unit}`}>
            <div
              className="bar w-full max-w-6 mx-auto rounded-t bg-brand"
              style={{ height: d.value ? `${Math.max(3, (d.value / max) * 86)}%` : 0 }}
            />
            {i === peak && d.value > 0 && (
              <span
                className="absolute inset-x-0 text-center text-xs font-semibold tabular-nums group-hover:hidden"
                style={{ bottom: `calc(${(d.value / max) * 86}% + 4px)` }}
              >
                {d.value}
              </span>
            )}
            <span
              className={`pointer-events-none absolute z-10 bottom-full mb-1 hidden group-hover:block whitespace-nowrap rounded bg-raised border border-line px-2 py-1 text-xs ${i > data.length / 2 ? "right-0" : "left-0"}`}
            >
              <strong className="tabular-nums">{d.value}</strong> {unit}, {d.label}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>{data[0]?.label}</span>
        <span>{data.at(-1)?.label}</span>
      </div>
      <details className="mt-2 text-sm">
        <summary className="text-muted py-1">Tablo olarak göster</summary>
        <table className="table">
          <tbody>
            {data
              .filter((d) => d.value)
              .map((d) => (
                <tr key={d.label}>
                  <td>{d.label}</td>
                  <td>{d.value}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
export function BarList({
  data,
  unit = "",
}: {
  data: { label: string; value: number; note?: string }[];
  unit?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="bars grid gap-3">
      {data.map((d) => (
        <li key={d.label} className="bar">
          <div className="flex justify-between gap-4 text-sm mb-1">
            <span className="truncate">{d.label}</span>
            <span className="font-semibold tabular-nums whitespace-nowrap">
              {d.note ?? `${d.value.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}${unit}`}
            </span>
          </div>
          <div className="h-2">
            <div
              className="h-full rounded-r bg-brand"
              style={{ width: `${(d.value / max) * 100}%`, minWidth: d.value ? 3 : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
/** Sayı kartları: hepsi aynı çizgide, aralarında ince ayraç. */
export function Stats({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <div className="@container">
      <dl className="sheet p-0! grid @min-[20rem]:grid-cols-2 @min-[56rem]:grid-cols-4 overflow-hidden">
        {items.map((s) => (
          <div key={s.label} className="p-4 sm:p-5 border-line -mt-px -ml-px border-t border-l">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="mt-1.5 font-display text-lg @min-[22rem]:text-xl sm:text-[1.75rem] whitespace-nowrap font-semibold leading-none tabular-nums">
              {s.value}
            </dd>
            {s.note && <dd className="mt-1.5 text-sm text-muted">{s.note}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}
