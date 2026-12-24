import Link from "next/link";
import { Carousel } from "@/components/carousel";
import { EventCard, EventHero, EventStrip, HeroCube, PhaseSteps } from "@/components/event";
import { SponsorList } from "@/components/event-sections";
import { FileImage } from "@/components/game";
import { GameCardView } from "@/components/game-card";
import { Headline } from "@/components/headline";
import { Icon, type IconName } from "@/components/icons";
import { CharacterStage } from "@/components/character-stage";
import { PixelArt } from "@/components/pixel-art";
import { formatDay, formatTime } from "@/lib/dates";
import { eventPhases, nextMilestone } from "@/lib/phases";
import { ROLE_LABELS } from "@/lib/roles";
import { cached } from "@/server/cache";
import { db } from "@/server/db";
import { isOpen } from "@/server/modules/applications";
import { listPublicEvents } from "@/server/modules/events";
import { readResults } from "@/server/modules/jury";
import { publicMedia } from "@/server/modules/media";
import { assetsOf, eventPageData, eventShowcase, listGallery, listTeachers } from "@/server/modules/showcase";

export const dynamic = "force-dynamic";
const Section = ({
  id,
  title,
  text,
  link,
  center,
  children,
}: {
  id: string;
  title: string;
  text?: string;
  link?: [string, string];
  center?: boolean;
  children: React.ReactNode;
}) => (
  <section id={id} aria-labelledby={`${id}-b`} className="scroll-mt-24">
    <div
      className={`flex flex-wrap items-end gap-4 mb-8 md:mb-10 ${center ? "justify-center text-center" : "justify-between"}`}
    >
      <div>
        <Headline id={`${id}-b`} text={title} className={center ? "max-w-[24ch] mx-auto" : "max-w-[22ch]"} />
        {text && <p className={`mt-4 text-muted text-base max-w-[58ch] ${center ? "mx-auto" : ""}`}>{text}</p>}
      </div>
      {link && (
        <Link className="btn btn-plain border-brand!" href={link[0]}>
          {link[1]}
        </Link>
      )}
    </div>
    {children}
  </section>
);
const TOPICS: IconName[] = ["bulb", "box", "image", "gamepad", "bell", "flag"];

/** Sayfanın verisi kişiye özel değildir; 10 saniye paylaşılır. Tarihe bağlı durumlar her istekte yeniden hesaplanır. */
async function load() {
  const [events, teachers, games, media] = await Promise.all([
    listPublicEvents(),
    listTeachers(),
    listGallery({ limit: 12 }),
    publicMedia({ limit: 4 }),
  ]);
  const live = events.filter((e) => e.status === "published");
  // Öne çıkan: başvurusu açık olan, yoksa sıradaki tarihi en yakın olan.
  const featured =
    live.find((e) => eventPhases(e)[0]!.state === "current") ??
    live.filter((e) => nextMilestone(e)).sort((a, b) => +nextMilestone(a)!.at - +nextMilestone(b)!.at)[0] ??
    events[0];
  if (!featured) return null;
  const rest = events.filter((e) => e.id !== featured.id).slice(0, 6),
    past = events.find((e) => e.status === "archived" && e.id !== featured.id);
  const [assets, data, results, history] = await Promise.all([
    assetsOf(events.map((e) => e.id)),
    eventPageData(featured),
    past ? readResults(db(), past.id) : null,
    past ? eventShowcase(past.id) : null,
  ]);
  return { teachers, games, media, featured, rest, past, assets, data, results, history };
}

export default async function Home() {
  const d = await cached("home", 10, load);
  if (!d)
    return (
      <p className="m-auto p-8 text-lg">
        Henüz yayınlanmış etkinlik yok. Yeni kamp duyurulduğunda burada göreceksiniz.
      </p>
    );
  const { teachers, games, media, featured, rest, past, assets, data, results, history } = d;
  const first = results?.ranking[0],
    open = isOpen(featured, new Date());
  const numbers: [number, string][] = [
    [games.total, "oyun geliştirildi"],
    ...(history
      ? ([
          [history.stats.participants, `katılımcı, ${past!.year}`],
          [history.stats.votes, "halk oyu"],
        ] as [number, string][])
      : []),
  ];
  // Program hücreleri arasına iki görev kartı girer: 4 sütunlu ızgarada köşegen durur.
  const topics = data.programme.slice(0, 6).map((t, i) => (
    <li key={t.id} className="cell p-5 flex flex-col">
      <span className="grid place-items-center size-11 rounded-full bg-raised text-brand">
        <Icon name={TOPICS[i]!} />
      </span>
      <h3 className="mt-auto pt-6">{t.title}</h3>
      <p className="mt-1 text-sm text-muted">
        {formatDay(t.startsAt)}, {formatTime(t.startsAt)}
      </p>
    </li>
  ));
  const role = (kind: "pad" | "brush", name: string, quota: number) => (
    <li
      key={kind}
      className="relative overflow-hidden min-h-[12.5rem] rounded-2xl bg-lime text-[#0B0D16] p-5 flex flex-col"
    >
      <PixelArt
        kind={kind}
        className={`absolute ${kind === "pad" ? "right-[-6%] top-4 w-[72%]" : "right-2 top-4 w-[56%]"}`}
      />
      <h3 className="relative mt-auto text-xl">{name}</h3>
      <p className="relative text-sm font-medium">
        {featured.theme.showQuotas ? `${quota} kişilik kontenjan` : "Başvurabilirsiniz"}
      </p>
    </li>
  );
  const cells =
    topics.length >= 4
      ? [
          ...topics.slice(0, 2),
          role("pad", "Programcı", featured.programmerQuota),
          ...topics.slice(2, 4),
          role("brush", "Tasarımcı", featured.designerQuota),
          ...topics.slice(4),
        ]
      : [
          role("pad", "Programcı", featured.programmerQuota),
          role("brush", "Tasarımcı", featured.designerQuota),
          ...topics,
        ];
  return (
    <>
      <EventHero
        event={featured}
        level="home"
        assets={data.assets}
        aside={<HeroCube event={featured} />}
        extra={
          games.total > 0 && (
            <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
              {numbers
                .filter(([n]) => n > 0)
                .map(([n, label]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-sm opacity-75">{label}</dt>
                    <dd className="font-display text-3xl font-extrabold tabular-nums">{n}</dd>
                  </div>
                ))}
            </dl>
          )
        }
      />
      <EventStrip event={featured} />
      <CharacterStage>
        <div className="relative">
          <Headline
            id="tanitim-b"
            reveal={false}
            text="Kampta öğren, 48 saatte *kendi oyununu* yap"
            className="text-[clamp(1.9rem,4.6vw,3.5rem)]!"
          />
          <p className="mt-6 text-base md:text-lg text-muted max-w-[46ch]">
            Daha önce hiç oyun yapmamış olabilirsin. Önce eğitmenlerle birlikte çalışır, sonra takımınla fikrini
            oynanabilir hâle getirirsin.
          </p>
          <ul className="mt-7 flex flex-wrap gap-2.5">
            {["Eğitmen desteği", `Takımda ${data.teamSize} kişi`, "Doğrulanabilir belge"].map((t) => (
              <li key={t} className="glass rounded-full px-4 py-2 text-sm font-medium">
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className="btn btn-primary min-h-13! px-7!" href={`/etkinlik/${featured.slug}`}>
              Kampı yakından tanı
            </Link>
            <Link className="btn btn-plain border-brand! min-h-13! px-7!" href="/oyunlar">
              Bütün oyunlar
            </Link>
          </div>
        </div>
      </CharacterStage>
      <div className="wrap py-16 md:py-24 grid gap-24 md:gap-32 grid-cols-[minmax(0,1fr)]">
        <Section id="takvim" title="Başvurudan sonuçlara *dört aşama*">
          <div className="sheet md:p-8!">
            <PhaseSteps event={featured} />
          </div>
        </Section>

        {games.rows.length > 0 && (
          <Section id="oyunlar" title="48 saatte *yapılan oyunlar*">
            <Carousel
              label="Geliştirilen oyunlar"
              action={
                <Link className="btn btn-plain border-brand!" href="/oyunlar">
                  Bütün oyunlar
                </Link>
              }
            >
              {games.rows.map((g) => (
                <li key={g.id}>
                  <GameCardView g={g} />
                </li>
              ))}
            </Carousel>
          </Section>
        )}

        <div className="rounded-3xl bg-surface border border-line px-4 py-12 sm:px-8 md:py-16">
          <Section
            center
            id="program"
            title="Kampta öğrenir, *takımla üretirsiniz*"
            text="Programcı veya tasarımcı olarak başvurursunuz; her takımda ikisi birlikte çalışır."
          >
            <ul className="grid gap-4 grid-cols-2 lg:grid-cols-4">{cells}</ul>
          </Section>
          <p className="mt-8 text-center">
            <Link className="btn btn-plain border-brand!" href={`/etkinlik/${featured.slug}#program`}>
              Bütün program
            </Link>
          </p>
        </div>

        {past && first && (
          <section
            id="gecen-yil"
            aria-labelledby="gecen-yil-b"
            className="relative isolate overflow-hidden rounded-3xl border border-line bg-[#0b0d16] text-[#f8fafc] px-5 py-12 sm:px-10 md:py-20"
          >
            <span aria-hidden="true" className="grid-floor -z-10" />
            <div className="grid gap-10 lg:grid-cols-[25rem_1fr] items-center">
              <div className="relative">
                <span aria-hidden="true" className="absolute inset-0 rounded-2xl border-2 border-lime rotate-[-4deg]" />
                <span aria-hidden="true" className="absolute inset-0 rounded-2xl border-2 border-lime rotate-[3deg]" />
                <Link
                  href={`/oyun/${first.slug}`}
                  className="relative block overflow-hidden rounded-2xl border-2 border-lime bg-[#12151f]"
                >
                  {first.coverId && (
                    <FileImage id={first.coverId} alt={first.title} className="w-full aspect-[5/4] object-cover" />
                  )}
                  <span className="block p-5">
                    <span className="flex items-center gap-2 font-semibold text-lime">
                      <Icon name="trophy" />
                      Birincilik
                    </span>
                    <span className="mt-2 block font-display text-2xl font-extrabold">{first.title}</span>
                    <span className="block text-[#9aa3b5]">
                      {first.team}, {first.score.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} jüri puanı
                    </span>
                  </span>
                </Link>
              </div>
              <div>
                <Headline
                  id="gecen-yil-b"
                  text={`${past.year} yılının *kazananları*`}
                  className="[&_.text-brand]:text-lime!"
                />
                <ul className="mt-8 grid gap-3 max-w-lg">
                  {results!.awards
                    .filter((a) => a.gameId !== first.gameId || a.name !== "Birincilik")
                    .slice(0, 3)
                    .map((a) => (
                      <li key={a.id + a.gameId}>
                        <Link
                          href={`/oyun/${a.slug}`}
                          className="flex items-center gap-4 rounded-xl bg-[#12151f] border border-[#262b3a] p-3 hover:border-lime"
                        >
                          <FileImage
                            id={results!.ranking.find((r) => r.gameId === a.gameId)!.coverId!}
                            small
                            alt=""
                            className="w-20 aspect-[5/4] object-cover rounded-lg"
                          />
                          <span>
                            <span className="block text-sm text-lime font-medium">{a.name}</span>
                            <span className="font-semibold">{a.title}</span>
                            <span className="block text-sm text-[#9aa3b5]">{a.team}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                </ul>
                <p className="mt-8">
                  <Link className="btn bg-lime text-[#0b0d16]" href={`/etkinlik/${past.slug}`}>
                    Arşiv sayfasını aç
                  </Link>
                </p>
              </div>
            </div>
          </section>
        )}

        {media.rows.length > 0 && (
          <Section id="fotograflar" title="Kamptan *son kareler*" link={["/medya", "Bütün fotoğraflar"]}>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {media.rows.map((p, i) => (
                <li key={p.id} className={`cover flex ${i % 2 ? "flex-col sm:flex-col-reverse" : "flex-col"}`}>
                  {p.kind === "image" ? (
                    <a href={`/dosya/${p.file_id}`} target="_blank" rel="noopener">
                      <FileImage
                        id={p.file_id}
                        small
                        alt={p.caption || `${p.author} paylaştı`}
                        className="w-full aspect-[5/4] object-cover"
                      />
                    </a>
                  ) : (
                    <video
                      controls
                      preload="metadata"
                      className="w-full aspect-[5/4] object-cover"
                      src={`/dosya/${p.file_id}`}
                    />
                  )}
                  <div className="p-5 flex-1 min-h-36 flex flex-col">
                    <h3 className="leading-snug">{p.caption || p.event}</h3>
                    <p className="mt-auto pt-3 text-sm text-muted">
                      {p.author}, {p.at.slice(0, 10)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {teachers.length > 0 && (
          <Section id="egitmenler" title="*Eğitmenler*">
            <ul className="grid gap-5 sm:grid-cols-2">
              {teachers.map((t) => (
                <li key={t.name} className="cell min-h-0! p-6 flex gap-5">
                  <span
                    aria-hidden="true"
                    className="grid place-items-center size-16 shrink-0 rounded-full bg-lime text-[#0B0D16] font-display text-xl font-extrabold"
                  >
                    {t.name
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div>
                    <h3 className="text-xl">{t.name}</h3>
                    <p className="text-sm text-muted">{ROLE_LABELS[t.role]}</p>
                    <p className="mt-2">{t.topics.join(", ")}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {rest.length > 0 && (
          <Section id="etkinlikler" title="Diğer *etkinlikler*" link={["/arsiv", "Arşiv"]}>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {rest.map((e) => (
                <li key={e.id}>
                  <EventCard event={e} cover={assets(e.id).cover} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        {data.sponsors.length > 0 && (
          <Section id="sponsorlar" title="*Sponsorlar*">
            <SponsorList sponsors={data.sponsors} />
          </Section>
        )}
        {data.faqs.length > 0 && (
          <Section id="sorular" title="Sık sorulan *sorular*">
            <div className="sheet py-2!">
              {data.faqs.map((f, i) => (
                <details key={f.id} open={i === 0} className="border-t border-line first:border-0 py-1">
                  <summary className="cursor-pointer py-4 font-semibold text-base">{f.question}</summary>
                  <p className="pb-5 max-w-[68ch] whitespace-pre-line text-muted">{f.answer}</p>
                </details>
              ))}
            </div>
          </Section>
        )}
        <section
          aria-label="Başvuru"
          className="rounded-2xl bg-lime text-[#0B0D16] p-7 md:p-10 flex flex-wrap items-center justify-between gap-6"
        >
          <div>
            <p className="headline text-2xl md:text-4xl max-w-[20ch]">
              {open ? "Sıradaki oyunu sen yap" : featured.name}
            </p>
            <p className="mt-2 font-medium">
              {open
                ? "Üniversite e-postan ve transkriptinle birkaç dakikada başvur."
                : "Program, ekip ve kurallar etkinlik sayfasında."}
            </p>
          </div>
          <Link
            className="btn bg-[#0B0D16] text-[#F8FAFC] min-h-13! px-8! text-base!"
            href={open ? `/etkinlik/${featured.slug}/basvuru` : `/etkinlik/${featured.slug}`}
          >
            {open ? "Başvuruya başla" : "Etkinliği incele"}
          </Link>
        </section>
      </div>
    </>
  );
}
