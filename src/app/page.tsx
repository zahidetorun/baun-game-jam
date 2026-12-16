import Link from "next/link";
import { EventCard, EventHero, PhaseSteps } from "@/components/event";
import { GameCardView } from "@/components/game-card";
import { eventPhases, nextMilestone } from "@/lib/phases";
import { ROLE_LABELS } from "@/lib/roles";
import { listPublicEvents } from "@/server/modules/events";
import { listGallery, listTeachers } from "@/server/modules/showcase";

export const dynamic = "force-dynamic";
const Section = ({ id, title, link, children }: { id: string; title: string; link?: [string, string]; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-b`} className="scroll-mt-24"><div className="flex flex-wrap items-baseline justify-between gap-3 mb-5"><h2 id={`${id}-b`} className="text-2xl md:text-3xl tracking-[-.025em]">{title}</h2>{link && <Link className="link" href={link[0]}>{link[1]}</Link>}</div>{children}</section>
);

export default async function Home() {
  const [events, teachers, games] = await Promise.all([listPublicEvents(), listTeachers(), listGallery({ limit: 8 })]);
  const live = events.filter((e) => e.status === "published");
  // Öne çıkan: başvurusu açık olan, yoksa sıradaki tarihi en yakın olan.
  const featured = live.find((e) => eventPhases(e)[0]!.state === "current")
    ?? live.filter((e) => nextMilestone(e)).sort((a, b) => +nextMilestone(a)!.at - +nextMilestone(b)!.at)[0] ?? events[0];
  if (!featured) return <p className="m-auto p-8 text-lg">Henüz yayınlanmış etkinlik yok. Yeni kamp duyurulduğunda burada göreceksiniz.</p>;
  const rest = events.filter((e) => e.id !== featured.id).slice(0, 6);
  return (
    <>
      <EventHero event={featured} level="home" />
      <div className="wrap py-12 md:py-16 grid gap-16 md:gap-24">
        <Section id="takvim" title="Başvurudan sonuçlara"><PhaseSteps event={featured} /></Section>
        {rest.length > 0 && <Section id="etkinlikler" title="Etkinlikler"><ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rest.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></Section>}
        {games.rows.length > 0 && <Section id="oyunlar" title="Geçmiş oyunlar" link={["/oyunlar", "Bütün oyunlar"]}><ul className="grid gap-5 grid-cols-2 md:grid-cols-4">{games.rows.map((g) => <li key={g.id}><GameCardView g={g} /></li>)}</ul></Section>}
        {teachers.length > 0 && <Section id="egitmenler" title="Eğitmenler"><ul className="grid gap-x-10 sm:grid-cols-2">{teachers.map((t) => (
          <li key={t.name} className="flex gap-4 border-t border-line py-5"><span aria-hidden="true" className="grid place-items-center size-12 shrink-0 rounded bg-surface font-display font-semibold">{t.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span><div><h3 className="text-lg">{t.name}</h3><p className="text-sm text-muted">{ROLE_LABELS[t.role]}, {t.events.join(", ")}</p><p className="mt-1">{t.topics.join(", ")}</p></div></li>))}</ul></Section>}
      </div>
    </>
  );
}
