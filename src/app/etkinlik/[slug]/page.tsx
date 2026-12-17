import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventPage } from "@/components/event";
import { cached } from "@/server/cache";
import { getPublicEvent } from "@/server/modules/events";
import { eventPageData } from "@/server/modules/showcase";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug);
  return event ? { title: event.name, description: event.summary } : {};
}
export default async function Page({ params }: Props) {
  const event = await getPublicEvent((await params).slug);
  if (!event) notFound();
  return <EventPage event={event} data={await cached(`event:${event.id}`, 10, () => eventPageData(event))} />;
}
