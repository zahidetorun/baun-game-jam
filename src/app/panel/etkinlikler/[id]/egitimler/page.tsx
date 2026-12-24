import Link from "next/link";
import { TrainingCalendar } from "@/components/calendar";
import { Badge, Empty, Page } from "@/components/ui";
import { dayKey, formatDay, formatTime } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listTrainings } from "@/server/modules/trainings";

export const metadata = { title: "Eğitimler" };

export default async function TrainingsPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    base = `/panel/etkinlikler/${id}/egitimler`;
  const items = await orNotFound(listTrainings(actor, id));
  const days = [...new Set(items.map((t) => dayKey(t.startsAt)))];
  return (
    <Page
      title="Eğitim programı"
      aside={
        can(actor, "training.manage", id) && (
          <Link className="btn btn-primary" href={`${base}/yeni`}>
            Eğitim ekle
          </Link>
        )
      }
    >
      {items.length === 0 && <Empty>Henüz eğitim planlanmadı.</Empty>}
      <TrainingCalendar items={items} base={base} />
      {days.map((day) => {
        const list = items.filter((t) => dayKey(t.startsAt) === day);
        return (
          <section key={day}>
            <h2 className="mb-2">{formatDay(list[0]!.startsAt)}</h2>
            <ul className="sheet py-2!">
              {list.map((t) => (
                <li
                  key={t.id}
                  className="grid sm:grid-cols-[7.5rem_1fr] gap-x-4 gap-y-1 border-t border-line first:border-0 py-3"
                >
                  <span className="font-semibold tabular-nums">
                    {formatTime(t.startsAt)} – {formatTime(t.endsAt)}
                  </span>
                  <span>
                    <Link className="link" href={`${base}/${t.id}`}>
                      {t.title}
                    </Link>{" "}
                    {t.cancelledAt && <Badge tone="danger">İptal edildi</Badge>}
                    <span className="block text-sm text-muted">
                      {t.location}
                      {t.staff.length > 0 && `. ${t.staff.map((s) => s.name).join(", ")}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Page>
  );
}
