import Link from "next/link";
import { dayKey, formatTime } from "@/lib/dates";

type Item = { id: string; title: string; startsAt: Date; cancelledAt: Date | null };
const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

/** İlk ve son eğitimin haftalarını kapsayan takvim ızgarası (geniş ekran). */
export function TrainingCalendar({ items, base }: { items: Item[]; base: string }) {
  if (!items.length) return null;
  const DAY = 86_400_000,
    noon = (k: string) => Date.parse(`${k}T12:00:00Z`),
    monday = (t: number) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  const first = monday(noon(dayKey(items[0]!.startsAt))),
    last = monday(noon(dayKey(items.at(-1)!.startsAt))) + 6 * DAY;
  const days = Array.from({ length: Math.min(84, (last - first) / DAY + 1) }, (_, i) => new Date(first + i * DAY));
  return (
    <div className="sheet p-0! overflow-hidden hidden md:block">
      <div className="grid grid-cols-7 bg-raised border-b border-line text-sm font-semibold text-muted">
        {DAYS.map((d) => (
          <div key={d} className="px-3 py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = d.toISOString().slice(0, 10);
          return (
            <div
              key={key}
              className={`min-h-24 p-2 border-line ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""}`}
            >
              <p className="text-sm text-muted">
                {new Intl.DateTimeFormat("tr-TR", {
                  day: "numeric",
                  ...(i === 0 || d.getUTCDate() === 1 ? { month: "short" } : {}),
                  timeZone: "UTC",
                }).format(d)}
              </p>
              {items
                .filter((t) => dayKey(t.startsAt) === key)
                .map((t) => (
                  <Link
                    key={t.id}
                    href={`${base}/${t.id}`}
                    className={`mt-1 block rounded-md bg-tint px-2 py-1 text-sm leading-snug hover:underline ${t.cancelledAt ? "line-through opacity-60" : ""}`}
                  >
                    <span className="font-semibold">{formatTime(t.startsAt)}</span> {t.title}
                  </Link>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
