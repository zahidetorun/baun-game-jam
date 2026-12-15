import Link from "next/link";
import { EventPage, themeStyle } from "@/components/event";
import { eventPhases, nextMilestone } from "@/lib/phases";
import { listPublicEvents } from "@/server/modules/events";

export const dynamic = "force-dynamic";

export default async function Home() {
  const events = await listPublicEvents();
  const live = events.filter((e) => e.status === "published");
  // Öne çıkan: başvurusu açık olan, yoksa sıradaki tarihi en yakın olan.
  const featured = live.find((e) => eventPhases(e)[0]!.state === "current")
    ?? live.filter((e) => nextMilestone(e)).sort((a, b) => +nextMilestone(a)!.at - +nextMilestone(b)!.at)[0] ?? events[0];
  if (!featured) return <p className="m-auto p-8 text-lg">Henüz yayınlanmış etkinlik yok. Yeni kamp duyurulduğunda burada göreceksiniz.</p>;
  const rest = events.filter((e) => e.id !== featured.id);
  return (
    <>
      <EventPage event={featured} />
      {rest.length > 0 && (
        <section aria-labelledby="diger">
          <h2 id="diger" className="mx-auto max-w-6xl px-4 py-8">Diğer etkinlikler</h2>
          <ul>
            {rest.map((e) => (
              <li key={e.id} className="themed" style={themeStyle(e.theme)}>
                <Link href={`/etkinlik/${e.slug}`} className="mx-auto max-w-6xl px-4 py-8 grid gap-2 md:grid-cols-[5rem_1fr_1fr] md:items-baseline">
                  <span className="font-bold text-lg">{e.year}</span>
                  <h3 className="text-3xl md:text-4xl">{e.name}</h3>
                  <span>{e.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
