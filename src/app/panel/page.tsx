import Link from "next/link";
import { Empty, Page } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { nextMilestone } from "@/lib/phases";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/roles";
import { isAdmin } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { listManagedEvents } from "@/server/modules/events";

export default async function Dashboard() {
  const actor = await requireActor();
  const events = await listManagedEvents(actor);
  return (
    <Page title={`Merhaba, ${actor.name.split(" ")[0]}`}>
      {events.length === 0 ? <Empty>Görevli olduğunuz bir etkinlik yok. Bir etkinliğe atandığınızda burada görünür.</Empty> : (
        <ul className="grid gap-3">
          {events.map((e) => {
            const next = e.status === "published" ? nextMilestone(e) : null;
            const roles = actor.roles.filter((r) => r.eventId === e.id).map((r) => ROLE_LABELS[r.role]);
            return (
              <li key={e.id} className="sheet grid gap-1 border-l-8" style={{ borderLeftColor: e.theme.background }}>
                <h2><Link className="hover:underline" href={`/panel/etkinlikler/${e.id}`}>{e.name} {e.year}</Link></h2>
                <p>{STATUS_LABELS[e.status]}{roles.length ? `, göreviniz: ${roles.join(", ")}` : isAdmin(actor) ? ", yönetici olarak görüyorsunuz" : ""}</p>
                {next && <p className="text-muted">Sıradaki tarih: {formatDateTime(next.at)}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
