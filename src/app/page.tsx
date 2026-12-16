import Link from "next/link";
import { Contours, EventHero, PhaseSteps, phaseLabel, themeStyle } from "@/components/event";
import { formatDate } from "@/lib/dates";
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
      <EventHero event={featured} level="home" />
      <div className="wrap py-8 md:py-12 grid gap-10 md:gap-14">
        <section className="sheet"><h2 className="mb-5">{featured.name} takvimi</h2><PhaseSteps event={featured} /></section>
        {rest.length > 0 && (
          <section id="etkinlikler" aria-labelledby="diger" className="scroll-mt-6">
            <h2 id="diger" className="text-2xl mb-5">Diğer etkinlikler</h2>
            <ul className="grid gap-5 md:grid-cols-3">
              {rest.map((e) => (
                <li key={e.id}>
                  <Link href={`/etkinlik/${e.slug}`} className="sheet p-0! overflow-hidden h-full flex flex-col hover:border-brand">
                    <span className="themed block px-5 pt-14 pb-4" style={themeStyle(e.theme)}><Contours /><h3 className="text-2xl">{e.name}</h3></span>
                    <span className="p-5 flex-1 flex flex-col gap-3">
                      <span>{e.summary}</span>
                      <span className="mt-auto text-sm text-muted"><strong className="block text-ink font-semibold">{phaseLabel(e)}</strong>{e.jamStart && `Game Jam: ${formatDate(e.jamStart)}`}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
