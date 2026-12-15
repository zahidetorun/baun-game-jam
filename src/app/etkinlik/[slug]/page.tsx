import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventPage } from "@/components/event";
import { getPublicEvent } from "@/server/modules/events";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug);
  return event ? { title: event.name, description: event.summary } : {};
}
export default async function Page({ params }: Props) {
  const event = await getPublicEvent((await params).slug);
  if (!event) notFound();
  return <EventPage event={event} />;
}
