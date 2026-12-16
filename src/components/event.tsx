import Link from "next/link";
import type { CSSProperties } from "react";
import { formatDate } from "@/lib/dates";
import { eventPhases, nextMilestone, type Phase } from "@/lib/phases";
import { FONTS, readableOn, type EventTheme } from "@/lib/theme";
import type { EventRow } from "@/server/modules/events";
import { isOpen } from "@/server/modules/applications";
import { Countdown } from "./countdown";

export const themeStyle = (t: EventTheme) => ({
  "--e-bg": t.background, "--e-ink": t.ink, "--e-accent": t.accent, "--e-on-accent": readableOn(t.accent), "--e-font": FONTS[t.font].css,
}) as CSSProperties;

const ICONS: Record<string, string> = {
  application: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h3",
  training: "M12 5c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zM12 5v14",
  jam: "M7 8h10a5 5 0 0 1 5 5v1a3 3 0 0 1-5.5 2h-9A3 3 0 0 1 2 14v-1a5 5 0 0 1 5-5zM8 10.500v4M6 12.500h4M16 11h.01M18 14h.01",
  results: "M7 4h10v6a5 5 0 0 1-10 0zM7 6H3c0 4 2 5 4 5M17 6h4c0 4-2 5-4 5M12 15v5M8 20h8",
};
const STATE = { done: "Tamamlandı", current: "Şu an buradayız", upcoming: "" };

const range = (p: Phase) => !p.start ? "Tarih belirlenmedi" : p.end ? `${formatDate(p.start)} – ${formatDate(p.end)}` : formatDate(p.start);

export function PhaseMap({ event }: { event: EventRow }) {
  return (
    <ol className="map">
      <svg className="map-path" viewBox="0 0 400 176" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 60 C100 60 100 124 150 124 S200 60 250 60 S300 124 350 124" fill="none" stroke="currentColor" strokeWidth="5"
          strokeDasharray="1 14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {eventPhases(event).map((p) => (
        <li key={p.key} data-state={p.state} aria-current={p.state === "current" ? "step" : undefined}>
          <div className="map-node" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[p.key]} /></svg>
          </div>
          <div className="map-text">
            <h3>{p.label}</h3>
            <p>{range(p)}</p>
            {STATE[p.state] && <p className="font-bold">{STATE[p.state]}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function EventPage({ event }: { event: EventRow }) {
  const { theme } = event;
  const now = new Date();
  const milestone = event.status !== "archived" && theme.showCountdown ? nextMilestone(event, now) : null;
  const compact = theme.layout === "compact", poster = theme.layout === "poster";
  const map = <PhaseMap event={event} />;
  return (
    <article className="themed flex-1" style={themeStyle(theme)}>
      <div className="mx-auto max-w-6xl px-4 py-10 md:py-16 grid gap-12">
        <header className={`grid gap-8 ${poster ? "" : "md:grid-cols-[1fr_auto] md:items-end"}`}>
          <div>
            <h1 className={compact ? "text-4xl" : poster ? "text-[clamp(3rem,13vw,9rem)] leading-[.9]" : "text-[clamp(2.75rem,8vw,5.5rem)] leading-[.95]"}>{event.name}</h1>
            <p className="mt-6 text-xl max-w-[40ch]">{event.summary}</p>
            {event.status === "published" && (isOpen(event, now)
              ? <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn mt-6">Başvur</Link>
              : event.applicationEnd && now >= event.applicationEnd && <Link href={`/etkinlik/${event.slug}/basvuru`} className="inline-block mt-5 py-2 font-semibold underline underline-offset-4">Başvurumu görüntüle</Link>)}
          </div>
          {milestone && <Countdown label={milestone.label} at={milestone.at.toISOString()} now={now.toISOString()} />}
        </header>
        {!compact && map}
        <div className="grid gap-10 md:grid-cols-[2fr_1fr]">
          <div className="grid gap-8 content-start max-w-[70ch]">
            <section><h2 className="mb-2">Etkinlik hakkında</h2><p className="whitespace-pre-line">{event.description}</p></section>
            {event.rules && <section><h2 className="mb-2">Kurallar</h2><p className="whitespace-pre-line">{event.rules}</p></section>}
          </div>
          <dl className="grid gap-5 content-start">
            <div><dt className="font-bold">Konum</dt><dd>{event.location || "Belirlenmedi"}</dd></div>
            {event.contactEmail && <div><dt className="font-bold">İletişim</dt><dd><a className="underline" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a></dd></div>}
            {theme.showQuotas && <div><dt className="font-bold">Kontenjan</dt><dd>{event.programmerQuota} programcı, {event.designerQuota} tasarımcı</dd></div>}
          </dl>
        </div>
        {compact && map}
      </div>
    </article>
  );
}
