import Link from "next/link";
import type { CSSProperties } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import { eventPhases, nextMilestone, type Phase } from "@/lib/phases";
import { FONTS, readableOn, type EventTheme } from "@/lib/theme";
import { isOpen } from "@/server/modules/applications";
import type { EventRow } from "@/server/modules/events";
import { Countdown } from "./countdown";
import { Icon, type IconName } from "./icons";

export const themeStyle = (t: EventTheme) => ({
  "--e-bg": t.background, "--e-ink": t.ink, "--e-accent": t.accent, "--e-on-accent": readableOn(t.accent), "--e-font": FONTS[t.font].css,
}) as CSSProperties;

const ICONS: Record<string, IconName> = { application: "form", training: "book", jam: "gamepad", results: "trophy" };
const STATE = { done: "Tamamlandı", current: "Şu an buradayız", upcoming: "" };
const range = (p: Phase) => !p.start ? "Tarih belirlenmedi" : p.end ? `${formatDate(p.start)} – ${formatDate(p.end)}` : formatDate(p.start);

/** Etkinliğin şu anki durumu, tek cümlede. */
export function phaseLabel(event: EventRow) {
  if (event.status === "archived") return "Tamamlandı";
  const phases = eventPhases(event), current = phases.find((p) => p.state === "current");
  if (current) return { application: "Başvurular açık", training: "Eğitim kampı sürüyor", jam: "Game Jam sürüyor" }[current.key] ?? "Sürüyor";
  if (phases.every((p) => p.state === "done")) return "Sonuçlar açıklandı";
  return phases[0]!.state === "upcoming" ? "Başvurular yakında" : "Sıradaki aşama bekleniyor";
}

/** Kazdağı'nın eş yükselti eğrilerinden gelen arka plan çizgileri; rengini temadan alır. */
export function Contours() {
  return (
    <svg className="contours" viewBox="0 0 1200 500" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      {Array.from({ length: 11 }, (_, i) => {
        const r = 60 + i * 46;
        return <path key={i} d={`M${960 - r * 1.35} 270C${960 - r * 1.3} ${270 - r * 0.75} ${960 - r * 0.45} ${270 - r * 0.7} ${960 - r * 0.05} ${270 - r * 0.95}S${960 + r * 1.15} ${270 - r * 0.6} ${960 + r * 1.25} ${270 + r * 0.05}S${960 + r * 0.55} ${270 + r * 0.8} ${960 - r * 0.1} ${270 + r * 0.72}S${960 - r * 1.4} ${270 + r * 0.7} ${960 - r * 1.35} 270z`} />;
      })}
    </svg>
  );
}

export function PhaseSteps({ event }: { event: EventRow }) {
  return (
    <ol className="steps">
      {eventPhases(event).map((p) => (
        <li key={p.key} data-state={p.state} aria-current={p.state === "current" ? "step" : undefined}>
          <span className="step-node"><Icon name={p.state === "done" ? "check" : ICONS[p.key]!} /></span>
          <div><h3>{p.label}</h3><p className="text-muted text-[.9375rem]">{range(p)}</p>{STATE[p.state] && <p className="mt-0.5 text-sm font-semibold text-brand">{STATE[p.state]}</p>}</div>
        </li>
      ))}
    </ol>
  );
}

export function EventHero({ event, level = "page" }: { event: EventRow; level?: "page" | "home" }) {
  const { theme } = event, now = new Date();
  const milestone = event.status !== "archived" && theme.showCountdown ? nextMilestone(event, now) : null;
  const size = theme.layout === "compact" ? "text-4xl md:text-5xl" : theme.layout === "poster" ? "text-5xl md:text-7xl" : "text-5xl md:text-6xl";
  const open = isOpen(event, now), closed = event.status === "published" && event.applicationEnd && now >= event.applicationEnd;
  return (
    <div className="themed" style={themeStyle(theme)}>
      <Contours />
      <div className={`wrap ${theme.layout === "compact" ? "py-10 md:py-14" : "py-12 md:py-20"} grid gap-10 md:grid-cols-[1fr_auto] md:items-end`}>
        <div>
          <p className="font-semibold flex items-center gap-2.5"><span className="size-2.5 rounded-full bg-[var(--e-accent)]" />{phaseLabel(event)}</p>
          <h1 className={`${size} mt-4 leading-[1.02] tracking-[-.025em] max-w-[14ch]`}>{event.name}</h1>
          <p className="mt-5 text-lg md:text-xl max-w-[42ch] opacity-90">{event.summary}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {open && <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn">Başvur</Link>}
            {closed && <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn e-btn-quiet">Başvurumu görüntüle</Link>}
            {level === "home" && <Link href={`/etkinlik/${event.slug}`} className="e-btn e-btn-quiet">Etkinliği incele</Link>}
          </div>
        </div>
        {milestone && <Countdown label={milestone.label} at={milestone.at.toISOString()} now={now.toISOString()} />}
      </div>
    </div>
  );
}

export function EventPage({ event }: { event: EventRow }) {
  const rules = event.rules.split("\n").map((r) => r.trim()).filter(Boolean);
  const steps = <section className="sheet"><h2 className="mb-5">Takvim</h2><PhaseSteps event={event} /></section>;
  const last = event.theme.layout === "compact";
  const fact = (icon: IconName, title: string, body: React.ReactNode) => <div className="flex gap-3"><Icon name={icon} className="text-brand mt-0.5" /><div><dt className="text-sm text-muted">{title}</dt><dd className="font-medium break-words">{body}</dd></div></div>;
  return (
    <article>
      <EventHero event={event} />
      <div className="wrap py-8 md:py-12 grid gap-6">
        {!last && steps}
        <div className="grid gap-6 md:grid-cols-[1fr_20rem] items-start">
          <div className="sheet grid gap-7">
            <section><h2 className="mb-2">Etkinlik hakkında</h2><p className="whitespace-pre-line max-w-[68ch]">{event.description}</p></section>
            {rules.length > 0 && <section><h2 className="mb-2">Kurallar</h2><ul className="grid gap-1.5 list-disc pl-5 marker:text-brand max-w-[68ch]">{rules.map((r, i) => <li key={i}>{r}</li>)}</ul></section>}
          </div>
          <dl className="sheet grid gap-5">
            {fact("pin", "Konum", event.location || "Belirlenmedi")}
            {event.theme.showQuotas && fact("users", "Kontenjan", `${event.programmerQuota} programcı, ${event.designerQuota} tasarımcı`)}
            {event.applicationEnd && fact("calendar", "Son başvuru", formatDateTime(event.applicationEnd))}
            {event.contactEmail && fact("mail", "İletişim", <a className="link" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>)}
          </dl>
        </div>
        {last && steps}
      </div>
    </article>
  );
}
