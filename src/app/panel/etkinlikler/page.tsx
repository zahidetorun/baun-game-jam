import Link from "next/link";
import { Empty, EventBadge, Page } from "@/components/ui";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { listManagedEvents } from "@/server/modules/events";

export const metadata = { title: "Etkinlikler" };

export default async function EventsPage() {
  const actor = await requireActor();
  const events = await listManagedEvents(actor);
  return (
    <Page
      title="Etkinlikler"
      aside={
        can(actor, "event.create") && (
          <Link className="btn btn-primary" href="/panel/etkinlikler/yeni">
            Yeni etkinlik
          </Link>
        )
      }
    >
      {events.length === 0 ? (
        <Empty>Görevli olduğunuz bir etkinlik yok.</Empty>
      ) : (
        <div className="sheet sheet-flush" tabIndex={0} role="region" aria-label="Tablo">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Yıl</th>
                <th scope="col">Etkinlik</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td>{e.year}</td>
                  <td>
                    <Link className="link" href={`/panel/etkinlikler/${e.id}`}>
                      {e.name}
                    </Link>
                  </td>
                  <td>
                    <EventBadge status={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
