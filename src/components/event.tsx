import Link from "next/link";
import type { CSSProperties } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import { eventPhases, nextMilestone, type Phase } from "@/lib/phases";
import { FONTS, readableOn, type EventTheme } from "@/lib/theme";
import { isOpen } from "@/server/modules/applications";
import type { EventRow } from "@/server/modules/events";
import { Countdown } from "./countdown";
import { Icon, type IconName } from "./icons";
import { Terrain } from "./terrain";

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
  if (phases[2]!.state === "done") return "Değerlendirme sürüyor";
  if (phases[1]!.state === "done") return "Game Jam yaklaşıyor";
  return phases[0]!.state === "upcoming" ? "Başvurular yakında" : "Adaylar değerlendiriliyor";
}

/** Aşamanın yüzde kaçı geçti (0–1). */
const progress = (p: Phase, now: number) => p.state === "done" ? 1 : p.state === "upcoming" || !p.start || !p.end ? 0 : Math.max(0.125, (now - +p.start) / (+p.end - +p.start));

export function PhaseSteps({ event }: { event: EventRow }) {
  const now = Date.now();
  return (
    <ol className="levels">
      {eventPhases(event).map((p) => { const on = Math.round(progress(p, now) * 8); return (
        <li key={p.key} data-state={p.state} aria-current={p.state === "current" ? "step" : undefined}>
          <div className="level-bar" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} data-on={i < on || undefined} />)}</div>
          <h3 className="flex items-center gap-2"><Icon name={p.state === "done" ? "check" : ICONS[p.key]!} className={p.state === "upcoming" ? "text-muted" : "text-brand"} />{p.label}</h3>
          <p className="mt-1 text-sm text-muted">{range(p)}</p>{STATE[p.state] && <p className="mt-1 text-sm font-semibold text-brand">{STATE[p.state]}</p>}
        </li>); })}
    </ol>
  );
}

export function EventHero({ event, level = "page" }: { event: EventRow; level?: "page" | "home" }) {
  const { theme } = event, now = new Date();
  const milestone = event.status !== "archived" && theme.showCountdown ? nextMilestone(event, now) : null;
  const size = theme.layout === "compact" ? "text-4xl md:text-5xl" : theme.layout === "poster" ? "text-5xl md:text-8xl" : "text-5xl md:text-7xl";
  const open = isOpen(event, now), closed = event.status === "published" && event.applicationEnd && now >= event.applicationEnd;
  return (
    <div className="themed border-b border-line" style={themeStyle(theme)}>
      <Terrain seed={event.slug} />
      <div className={`wrap ${theme.layout === "compact" ? "pt-12 pb-20" : "pt-14 pb-32 md:pt-24 md:pb-48"}`}>
        <p className="font-medium flex items-center gap-2.5"><span aria-hidden="true" className="size-2 bg-[var(--e-accent)]" />{event.year}, {phaseLabel(event).toLocaleLowerCase("tr")}</p>
        <h1 className={`${size} mt-5 leading-[.98] tracking-[-.04em] max-w-[13ch]`}>{event.name}</h1>
        <p className="mt-6 text-lg md:text-xl max-w-[44ch] opacity-85">{event.summary}</p>
        <div className="mt-8 flex flex-wrap gap-x-12 gap-y-8 items-end">
          <div className="flex flex-wrap gap-3">
            {open && <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn">Başvur</Link>}
            {closed && <Link href={`/etkinlik/${event.slug}/basvuru`} className="e-btn e-btn-quiet">Başvurumu görüntüle</Link>}
            {level === "home" && <Link href={`/etkinlik/${event.slug}`} className="e-btn e-btn-quiet">Etkinliği incele</Link>}
          </div>
          {milestone && <Countdown label={milestone.label} at={milestone.at.toISOString()} now={now.toISOString()} />}
        </div>
      </div>
    </div>
  );
}

/** Etkinlik kartı: kapak, etkinliğin kendi renkleri ve arazisiyle çizilir. */
export function EventCard({ event }: { event: EventRow }) {
  return (
    <Link href={`/etkinlik/${event.slug}`} className="cover h-full flex flex-col">
      <span className="themed block aspect-[16/8]" style={themeStyle(event.theme)}><Terrain seed={event.slug} columns={48} rows={24} height={0.6} /><span className="absolute top-4 left-4 right-4"><h3 className="text-2xl">{event.name}</h3><span className="block text-sm opacity-80">{event.year}</span></span></span>
      <span className="p-4 flex-1 flex flex-col gap-3"><span>{event.summary}</span><span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">{phaseLabel(event)}</span>{event.jamStart && <span className="text-muted">{formatDate(event.jamStart)}</span>}</span></span>
    </Link>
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
