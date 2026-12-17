import Link from "next/link";
import { Stats } from "@/components/charts";
import { EventCard, EventHero, EventStrip, HeroCovers, PhaseSteps } from "@/components/event";
import { SponsorList } from "@/components/event-sections";
import { FileImage } from "@/components/game";
import { GameCardView } from "@/components/game-card";
import { Icon, type IconName } from "@/components/icons";
import { MediaGrid } from "@/components/media";
import { formatDay, formatTime } from "@/lib/dates";
import { eventPhases, nextMilestone } from "@/lib/phases";
import { ROLE_LABELS } from "@/lib/roles";
import { isOpen } from "@/server/modules/applications";
import { listPublicEvents } from "@/server/modules/events";
import { publicMedia } from "@/server/modules/media";
import { assetsOf, eventPageData, eventShowcase, listGallery, listTeachers } from "@/server/modules/showcase";
import { readResults } from "@/server/modules/jury";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";
const Section = ({ id, title, text, link, children }: { id: string; title: string; text?: string; link?: [string, string]; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-b`} className="scroll-mt-24"><div className="flex flex-wrap items-end justify-between gap-3 mb-6"><div><h2 id={`${id}-b`} className="text-2xl md:text-3xl tracking-[-.025em]">{title}</h2>{text && <p className="mt-2 text-muted max-w-[60ch]">{text}</p>}</div>{link && <Link className="link" href={link[0]}>{link[1]}</Link>}</div>{children}</section>
);
const ROLES: [IconName, string, string, string[]][] = [
  ["gamepad", "Programcı", "Oyunun çalışan kısmı sizde: hareket, kurallar, bölümler ve derleme.", ["Unity ve C# temelleri", "Oynanış, fizik ve çarpışma", "Takımla Git kullanımı"]],
  ["image", "Tasarımcı", "Oyunun görünen ve duyulan yüzü sizde: karakterler, arayüz ve atmosfer.", ["Piksel sanat ve animasyon", "Okunabilir oyun arayüzü", "Ses efekti ve müzik seçimi"]],
];

export default async function Home() {
  const [events, teachers, games, media] = await Promise.all([listPublicEvents(), listTeachers(), listGallery({ limit: 8 }), publicMedia({ limit: 8 })]);
  const live = events.filter((e) => e.status === "published");
  // Öne çıkan: başvurusu açık olan, yoksa sıradaki tarihi en yakın olan.
  const featured = live.find((e) => eventPhases(e)[0]!.state === "current")
    ?? live.filter((e) => nextMilestone(e)).sort((a, b) => +nextMilestone(a)!.at - +nextMilestone(b)!.at)[0] ?? events[0];
  if (!featured) return <p className="m-auto p-8 text-lg">Henüz yayınlanmış etkinlik yok. Yeni kamp duyurulduğunda burada göreceksiniz.</p>;
  const rest = events.filter((e) => e.id !== featured.id).slice(0, 6), past = events.find((e) => e.status === "archived" && e.id !== featured.id);
  const [assets, data, results, history] = await Promise.all([assetsOf(events.map((e) => e.id)), eventPageData(featured), past ? readResults(db(), past.id) : null, past ? eventShowcase(past.id) : null]);
  const first = results?.ranking[0], open = isOpen(featured, new Date()), quota = [featured.programmerQuota, featured.designerQuota];
  return (
    <>
      <EventHero event={featured} level="home" assets={data.assets} aside={<HeroCovers event={featured} data={{ assets: data.assets, games: data.games.length ? data.games : games.rows.slice(4) }} />} />
      <EventStrip event={featured} />
      <div className="wrap py-12 md:py-16 grid gap-16 md:gap-20 grid-cols-[minmax(0,1fr)]">
        <Section id="takvim" title="Başvurudan sonuçlara"><div className="sheet"><PhaseSteps event={featured} /></div></Section>

        <Section id="roller" title="Takımda iki yol var" text="Başvururken birini seçersiniz. Her takımda iki programcı ve bir tasarımcı bulunur.">
          <ul className="grid gap-5 md:grid-cols-2">{ROLES.map(([icon, name, text, learn], i) => (
            <li key={name} className="sheet grid gap-5 sm:grid-cols-[1fr_13rem]"><div><span className="grid place-items-center size-11 rounded bg-tint text-brand"><Icon name={icon} /></span><h3 className="mt-4 text-xl">{name}</h3><p className="mt-1.5 text-muted">{text}</p>{featured.theme.showQuotas && <p className="mt-4"><strong className="font-display text-3xl">{quota[i]}</strong> <span className="text-muted">kişilik kontenjan</span></p>}</div>
              <ul className="grid gap-2.5 content-start sm:border-l border-line sm:pl-5">{learn.map((l) => <li key={l} className="flex gap-2.5 text-sm"><Icon name="check" className="size-4! mt-0.5 text-brand" />{l}</li>)}</ul></li>))}</ul></Section>

        {data.programme.length > 0 && <Section id="program" title="Kamp programı" link={[`/etkinlik/${featured.slug}#program`, "Bütün program"]}><ol className="grid gap-px bg-line border border-line rounded-xl overflow-hidden sm:grid-cols-2 lg:grid-cols-3">{data.programme.slice(0, 6).map((t) => <li key={t.id} className="bg-surface p-5"><p className="text-sm text-brand font-medium">{formatDay(t.startsAt)}, {formatTime(t.startsAt)}</p><h3 className="mt-2 text-lg">{t.title}</h3><p className="mt-1 text-sm text-muted">{t.description}</p>{t.staff.length > 0 && <p className="mt-3 text-sm">{t.staff.map((s) => s.name).join(", ")}</p>}</li>)}</ol></Section>}

        {past && first && history && <Section id="gecen-yil" title={`${past.year} yılında neler oldu`} link={[`/etkinlik/${past.slug}`, "Arşivdeki sayfası"]}>
          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
            <Link href={`/oyun/${first.slug}`} className="cover grid sm:grid-cols-[1.1fr_1fr]">{first.coverId && <FileImage id={first.coverId} alt={first.title} className="w-full h-full min-h-64 max-h-96 object-cover" />}<span className="p-6 flex flex-col"><span className="flex items-center gap-2 font-semibold text-brand"><Icon name="trophy" />Birinci oyun</span><span className="mt-3 font-display text-3xl font-semibold leading-tight">{first.title}</span><span className="mt-1 text-muted">{first.team}</span><span className="mt-auto pt-6 text-sm text-muted">{first.score.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} jüri puanı, {first.votes} halk oyu</span></span></Link>
            <ul className="sheet py-2! grid content-center">{results!.awards.filter((a) => a.gameId !== first.gameId || a.name !== "Birincilik").slice(0, 3).map((a) => <li key={a.id + a.gameId} className="flex items-center gap-4 border-t border-line first:border-0 py-3"><FileImage id={results!.ranking.find((r) => r.gameId === a.gameId)!.coverId!} small alt="" className="w-20 aspect-[5/4] object-cover rounded" /><span><span className="block text-sm text-brand font-medium">{a.name}</span><Link href={`/oyun/${a.slug}`} className="font-semibold hover:underline">{a.title}</Link><span className="block text-sm text-muted">{a.team}</span></span></li>)}</ul>
          </div>
          <div className="mt-5"><Stats items={[{ label: "Başvuru", value: String(history.stats.applications) }, { label: "Katılımcı", value: String(history.stats.participants) }, { label: "Takım", value: String(history.stats.teams) }, { label: "Halk oyu", value: String(history.stats.votes) }]} /></div></Section>}

        {games.rows.length > 0 && <Section id="oyunlar" title="Geçmiş oyunlar" text="Takımların 48 saatte geliştirdiği oyunlar. Bir kısmını tarayıcıda hemen oynayabilirsiniz." link={["/oyunlar", "Bütün oyunlar"]}><ul className="grid gap-5 grid-cols-2 md:grid-cols-4">{games.rows.map((g) => <li key={g.id}><GameCardView g={g} /></li>)}</ul></Section>}
        {rest.length > 0 && <Section id="etkinlikler" title="Diğer etkinlikler" link={["/arsiv", "Arşiv"]}><ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{rest.map((e) => <li key={e.id}><EventCard event={e} cover={assets(e.id).cover} /></li>)}</ul></Section>}
        {media.rows.length > 0 && <Section id="fotograflar" title="Kamptan kareler" link={["/medya", "Bütün fotoğraflar"]}><MediaGrid rows={media.rows} showEvent /></Section>}
        {teachers.length > 0 && <Section id="egitmenler" title="Eğitmenler"><ul className="grid gap-5 sm:grid-cols-2">{teachers.map((t) => (
          <li key={t.name} className="sheet flex gap-4"><span aria-hidden="true" className="grid place-items-center size-14 shrink-0 rounded bg-tint text-brand font-display text-lg font-semibold">{t.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span><div><h3 className="text-lg">{t.name}</h3><p className="text-sm text-muted">{ROLE_LABELS[t.role]}</p><p className="mt-2">{t.topics.join(", ")}</p></div></li>))}</ul></Section>}
        {data.sponsors.length > 0 && <Section id="sponsorlar" title="Sponsorlar"><SponsorList sponsors={data.sponsors} /></Section>}
        {data.faqs.length > 0 && <Section id="sorular" title="Sık sorulan sorular"><div className="grid gap-5 lg:grid-cols-[1.6fr_1fr] items-start"><div className="sheet py-2!">{data.faqs.map((f, i) => <details key={f.id} open={i === 0} className="border-t border-line first:border-0 py-1"><summary className="cursor-pointer py-3 font-semibold">{f.question}</summary><p className="pb-4 max-w-[68ch] whitespace-pre-line text-muted">{f.answer}</p></details>)}</div>
          <div className="sheet grid gap-4"><h3 className="text-xl">{open ? "Başvuru birkaç dakika sürer" : "Etkinliği yakından inceleyin"}</h3><p className="text-muted">{open ? "Üniversite e-postanızı doğrulayın, bilgilerinizi ve transkriptinizi ekleyin. Son tarihe kadar değiştirebilirsiniz." : "Program, ekip ve kurallar etkinlik sayfasında."}</p><div className="flex flex-wrap gap-3">{open && <Link className="btn btn-primary" href={`/etkinlik/${featured.slug}/basvuru`}>Başvur</Link>}<Link className="btn btn-plain" href={`/etkinlik/${featured.slug}`}>Etkinliği incele</Link></div></div></div></Section>}
      </div>
    </>
  );
}
