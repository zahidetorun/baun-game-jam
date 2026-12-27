import Link from "next/link";
import type { CSSProperties } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import { eventPhases, nextMilestone, type Phase } from "@/lib/phases";
import { FONTS, readableOn, type EventTheme } from "@/lib/theme";
import { isOpen } from "@/server/modules/applications";
import type { EventRow } from "@/server/modules/events";
import type { Assets, EventPageData } from "@/server/modules/showcase";
import { Countdown } from "./countdown";
import { EventSections } from "./event-sections";
import { FileImage } from "./game";
import { Icon, type IconName } from "./icons";
import { Terrain } from "./terrain";
import { VoxelCube } from "./voxel-cube";

export const themeStyle = (t: EventTheme) =>
  ({
    "--e-bg": t.background,
    "--e-ink": t.ink,
    "--e-accent": t.accent,
    "--e-on-accent": readableOn(t.accent),
    "--e-font": FONTS[t.font].css,
  }) as CSSProperties;

const ICONS: Record<string, IconName> = { application: "form", training: "book", jam: "gamepad", results: "trophy" };
const STATE = { done: "Tamamlandı", current: "Şu an buradayız", upcoming: "" };
const range = (p: Phase) =>
  !p.start ? "Tarih belirlenmedi" : p.end ? `${formatDate(p.start)} – ${formatDate(p.end)}` : formatDate(p.start);

/** Etkinliğin şu anki durumu, tek cümlede. */
export function phaseLabel(event: EventRow) {
  if (event.status === "archived") return "Tamamlandı";
  const phases = eventPhases(event),
    current = phases.find((p) => p.state === "current");
  if (current)
    return (
      { application: "Başvurular açık", training: "Eğitim kampı sürüyor", jam: "Game Jam sürüyor" }[current.key] ??
      "Sürüyor"
    );
  if (phases.every((p) => p.state === "done")) return "Sonuçlar açıklandı";
  if (phases[2]!.state === "done") return "Değerlendirme sürüyor";
  if (phases[1]!.state === "done") return "Game Jam yaklaşıyor";
  return phases[0]!.state === "upcoming" ? "Başvurular yakında" : "Adaylar değerlendiriliyor";
}

/** Aşamanın yüzde kaçı geçti (0–1). */
const progress = (p: Phase, now: number) =>
  p.state === "done"
    ? 1
    : p.state === "upcoming" || !p.start || !p.end
      ? 0
      : Math.max(0.125, (now - +p.start) / (+p.end - +p.start));

export function PhaseSteps({ event }: { event: EventRow }) {
  const now = +new Date();
  return (
    <ol className="levels">
      {eventPhases(event).map((p) => {
        const on = Math.round(progress(p, now) * 8);
        return (
          <li key={p.key} data-state={p.state} aria-current={p.state === "current" ? "step" : undefined}>
            <div className="level-bar" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <i key={i} data-on={i < on || undefined} />
              ))}
            </div>
            <h3 className="flex items-center gap-2">
              <Icon
                name={p.state === "done" ? "check" : ICONS[p.key]!}
                className={p.state === "upcoming" ? "text-muted" : "text-brand"}
              />
              {p.label}
            </h3>
            <p className="mt-1 text-sm text-muted">{range(p)}</p>
            {STATE[p.state] && <p className="mt-1 text-sm font-semibold text-brand">{STATE[p.state]}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export function EventHero({
  event,
  level = "page",
  assets = {},
  aside,
  extra,
}: {
  event: EventRow;
  level?: "page" | "home";
  assets?: Assets;
  aside?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const { theme } = event,
    now = new Date();
  const milestone = event.status !== "archived" && theme.showCountdown ? nextMilestone(event, now) : null;
  const size = theme.layout === "compact" ? "text-[2.1rem] md:text-5xl" : "text-[2.4rem] sm:text-6xl lg:text-[4.75rem]";
  const open = isOpen(event, now),
    closed = event.status === "published" && event.applicationEnd && now >= event.applicationEnd;
  return (
    <div className="themed @container border-b border-line" style={themeStyle(theme)}>
      {assets.background && (
        <>
          <FileImage id={assets.background} alt="" className="absolute inset-0 -z-20 w-full h-full object-cover" />
          <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[var(--e-bg)] opacity-80" />
        </>
      )}
      <span
        aria-hidden="true"
        className="glow absolute -z-10 right-[-12%] bottom-[-45%] w-[62rem] max-w-[120vw] aspect-square opacity-60"
      />
      <div
        className={`wrap ${theme.layout === "compact" ? "pt-12 pb-20" : aside ? "pt-12 pb-16 md:pt-16 md:pb-24" : "pt-14 pb-32 md:pt-20 md:pb-40"} ${aside ? "grid gap-12 grid-cols-[minmax(0,1fr)] @min-[60rem]:grid-cols-[minmax(0,1fr)_31rem] items-center" : ""}`}
      >
        <div>
          {assets.logo && (
            <FileImage
              id={assets.logo}
              small
              alt={`${event.name} logosu`}
              className="h-20 w-auto mb-6 object-contain object-left"
            />
          )}
          <p className="font-medium flex items-center gap-2.5">
            <span aria-hidden="true" className="size-2 bg-[var(--e-accent)]" />
            {event.year}, {phaseLabel(event).toLocaleLowerCase("tr")}
          </p>
          <h1 className={`${size} headline mt-5 max-w-[11ch]`}>{event.name}</h1>
          <p className="mt-6 text-lg md:text-xl max-w-[44ch] opacity-85">{event.summary}</p>
          <div className="mt-8 flex flex-wrap gap-x-12 gap-y-8 items-end">
            <div className="flex flex-wrap gap-3">
              {open && (
                <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn">
                  Başvur
                </Link>
              )}
              {closed && (
                <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn e-btn-quiet">
                  Başvurumu görüntüle
                </Link>
              )}
              {level === "home" && (
                <Link href={`/etkinlik/${event.slug}`} className="e-btn e-btn-quiet">
                  Etkinliği incele
                </Link>
              )}
            </div>
            {milestone && <Countdown label={milestone.label} at={milestone.at.toISOString()} now={now.toISOString()} />}
          </div>
          {extra}
        </div>
        {aside}
      </div>
    </div>
  );
}

/** Önemli tarihler ve kontenjan: hero'nun hemen altında, kenardan kenara tek şerit. */
export function EventStrip({ event }: { event: EventRow }) {
  const short = (d: Date | null) =>
      d
        ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" }).format(d)
        : "Belirlenmedi",
    span = (a: Date | null, b: Date | null) => (a && b ? `${short(a)} – ${short(b)}` : short(a));
  const items: [IconName, string, string][] = [
    ["form", "Son başvuru", short(event.applicationEnd)],
    ["book", "Eğitim kampı", span(event.trainingStart, event.trainingEnd)],
    ["gamepad", "Game Jam", span(event.jamStart, event.jamEnd)],
    event.theme.showQuotas
      ? ["users", "Kontenjan", `${event.programmerQuota} programcı, ${event.designerQuota} tasarımcı`]
      : ["pin", "Konum", event.location || "Belirlenmedi"],
  ];
  return (
    <div className="bg-surface border-b border-line">
      <dl className="wrap grid grid-cols-2 gap-x-4 lg:gap-x-0 lg:grid-cols-4">
        {items.map(([icon, k, v]) => (
          <div
            key={k}
            className="relative pl-9 py-4 lg:py-5 lg:pl-15 lg:pr-4 lg:first:pl-9 lg:border-l lg:first:border-0 border-line group"
          >
            <dt className="text-sm text-muted">
              <Icon
                name={icon}
                className="text-brand size-6! absolute top-1/2 -translate-y-1/2 left-0 lg:left-6 lg:group-first:left-0"
              />
              {k}
            </dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Etkinlik kartı: kapak, etkinliğin kendi renkleri ve arazisiyle çizilir. */
export function EventCard({ event, cover }: { event: EventRow; cover?: string }) {
  return (
    <Link href={`/etkinlik/${event.slug}`} className="cover h-full flex flex-col">
      <span className="themed block aspect-[16/8]" style={themeStyle(event.theme)}>
        {cover ? (
          <>
            <FileImage id={cover} small alt="" className="absolute inset-0 -z-20 w-full h-full object-cover" />
          </>
        ) : (
          <Terrain seed={event.slug} columns={48} rows={24} height={0.6} />
        )}
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-[var(--e-accent)]" />
      </span>
      <span className="p-4 flex-1 flex flex-col gap-3">
        <span className="flex items-baseline justify-between gap-3">
          <h3 className="text-xl">{event.name}</h3>
          <span className="text-sm text-muted tabular-nums">{event.year}</span>
        </span>
        <span className="text-muted">{event.summary}</span>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold">{phaseLabel(event)}</span>
          {event.jamStart && <span className="text-muted">{formatDate(event.jamStart)}</span>}
        </span>
      </span>
    </Link>
  );
}

export const HeroCube = ({ event }: { event: EventRow }) => (
  <VoxelCube
    accent={event.theme.accent}
    ink={event.theme.ink}
    className="w-full aspect-square max-w-[34rem] mx-auto lg:scale-110"
  />
);

/** Hero'nun sağı: oyunlar varsa kapakları, yoksa etkinliğin renkleriyle dönen küp. */
export function HeroCovers({ event, data }: { event: EventRow; data: Pick<EventPageData, "games" | "assets"> }) {
  const games = data.games.slice(0, 4);
  if (games.length >= 2)
    return (
      <ul className="grid grid-cols-2 gap-3">
        {games.slice(0, games.length >= 4 ? 4 : 2).map((g) => (
          <li key={g.id}>
            <Link
              href={`/oyun/${g.slug}`}
              className="block overflow-hidden rounded-2xl border-2 border-[color-mix(in_srgb,var(--e-ink)_18%,transparent)] hover:border-[var(--e-accent)] transition-colors"
            >
              {g.cover_id && <FileImage id={g.cover_id} small alt="" className="w-full aspect-[5/4] object-cover" />}
              <span className="block px-3 py-2 bg-[var(--e-bg)] text-sm font-semibold truncate">{g.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  return <HeroCube event={event} />;
}

export function EventPage({ event, data }: { event: EventRow; data: EventPageData }) {
  const rules = event.rules
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  const steps = (
    <section className="sheet">
      <h2 className="mb-5">Takvim</h2>
      <PhaseSteps event={event} />
    </section>
  );
  const last = event.theme.layout === "compact";
  const fact = (icon: IconName, title: string, body: React.ReactNode) => (
    <div className="relative pl-8">
      <dt className="text-sm text-muted">
        <Icon name={icon} className="text-brand absolute left-0 top-0.5" />
        {title}
      </dt>
      <dd className="font-medium break-words">{body}</dd>
    </div>
  );
  return (
    <article>
      <EventHero event={event} assets={data.assets} aside={<HeroCovers event={event} data={data} />} />
      <EventStrip event={event} />
      <div className="wrap py-8 md:py-12 grid gap-6">
        {!last && steps}
        <div className="grid gap-6 md:grid-cols-[1fr_20rem] items-start">
          <div className="sheet grid gap-7">
            <section>
              <h2 className="mb-2">Etkinlik hakkında</h2>
              <p className="whitespace-pre-line max-w-[68ch]">{event.description}</p>
            </section>
            {rules.length > 0 && (
              <section>
                <h2 className="mb-2">Kurallar</h2>
                <ul className="grid gap-1.5 list-disc pl-5 marker:text-brand max-w-[68ch]">
                  {rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <dl className="sheet grid gap-5">
            {fact("pin", "Konum", event.location || "Belirlenmedi")}
            {event.applicationEnd && fact("calendar", "Son başvuru", formatDateTime(event.applicationEnd))}
            {event.contactEmail &&
              fact(
                "mail",
                "İletişim",
                <a className="link" href={`mailto:${event.contactEmail}`}>
                  {event.contactEmail}
                </a>,
              )}
          </dl>
        </div>
        {last && steps}
        <EventSections event={event} data={data} />
      </div>
    </article>
  );
}
