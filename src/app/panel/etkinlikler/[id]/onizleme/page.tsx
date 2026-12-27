import Link from "next/link";
import { EventPage } from "@/components/event";
import { orNotFound, requireActor } from "@/server/auth/session";
import { getManagedEvent } from "@/server/modules/events";
import { eventPageData } from "@/server/modules/showcase";

export const metadata = { title: "Ön izleme" };

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await orNotFound(getManagedEvent(await requireActor(), id));
  return (
    <div className="grid gap-4 grid-cols-[minmax(0,1fr)]">
      <p>
        Kaydedilmiş bilgilerin ön izlemesi.{" "}
        <Link className="link" href={`/panel/etkinlikler/${id}`}>
          Düzenlemeye dön
        </Link>
      </p>
      <EventPage event={event} data={await eventPageData(event)} />
    </div>
  );
}
