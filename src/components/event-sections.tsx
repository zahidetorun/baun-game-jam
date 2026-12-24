import Link from "next/link";
import { dayKey, formatDay, formatTime } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import type { EventRow } from "@/server/modules/events";
import type { EventPageData } from "@/server/modules/showcase";
import { FileImage } from "./game";
import { GameCardView } from "./game-card";
import { Headline } from "./headline";
import { Icon } from "./icons";
import { MediaGrid } from "./media";
import { Stats } from "./charts";

/** Sponsorlar ve kategorileri; tutar hiçbir zaman gelmez. Logolar kendi renkleriyle açık zeminde durur. */
export const SponsorList = ({ sponsors }: { sponsors: EventPageData["sponsors"] }) => (
  <ul className="grid gap-5 grid-cols-2 lg:grid-cols-4">
    {sponsors.map((s) => {
      const body = (
        <>
          <span className="grid place-items-center h-28 px-4 bg-[#f8fafc]">
            {s.logoId ? (
              <FileImage id={s.logoId} small alt={s.name} className="h-20 w-full object-contain" />
            ) : (
              <span className="font-display text-lg font-semibold text-[#101827]">{s.name}</span>
            )}
          </span>
          <span className="block px-4 py-3 text-sm text-muted">{s.tier}</span>
        </>
      );
      return (
        <li key={s.id}>
          {s.url ? (
            <a className="cover" href={s.url} target="_blank" rel="noopener noreferrer sponsored">
              {body}
            </a>
          ) : (
            <span className="block overflow-hidden rounded-lg border border-line bg-surface">{body}</span>
          )}
        </li>
      );
    })}
  </ul>
);
const Block = ({
  id,
  title,
  link,
  children,
}: {
  id: string;
  title: string;
  link?: [string, string];
  children: React.ReactNode;
}) => (
  <section id={id} className="scroll-mt-24 mt-6 md:mt-10">
    <div className="flex flex-wrap items-baseline justify-between gap-3 mb-5">
      <Headline text={title} className="text-2xl! md:text-4xl!" />
      {link && (
        <Link className="link" href={link[0]}>
          {link[1]}
        </Link>
      )}
    </div>
    {children}
  </section>
);

export function EventSections({ event, data: d }: { event: EventRow; data: EventPageData }) {
  const days = [...new Set(d.programme.map((t) => dayKey(t.startsAt)))],
    ended = !!event.jamEnd && event.jamEnd <= new Date();
  const roles = (["organizer", "instructor", "assistant", "jury"] as const)
    .map((role) => ({ role, names: d.people.filter((p) => p.role === role).map((p) => p.name) }))
    .filter((r) => r.names.length);
  return (
    <>
      {d.theme && (
        <section className="sheet border-brand!">
          <p className="text-muted">Yarışma teması</p>
          <p className="mt-1 font-display text-3xl font-semibold">{d.theme.title}</p>
          {d.theme.description && <p className="mt-2 max-w-[60ch]">{d.theme.description}</p>}
        </section>
      )}
      {d.results && (
        <Block id="kazananlar" title="Kazananlar">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {d.results.awards.map((a) => {
              const cover = d.results!.ranking.find((r) => r.gameId === a.gameId)?.coverId;
              return (
                <li key={a.id + a.gameId}>
                  <Link href={`/oyun/${a.slug}`} className="cover h-full">
                    {cover && <FileImage id={cover} small alt="" className="w-full aspect-[5/4] object-cover" />}
                    <span className="block p-4">
                      <span className="flex items-center gap-2 text-brand font-semibold">
                        <Icon name="trophy" className="size-4!" />
                        {a.name}
                      </span>
                      <span className="block mt-1 font-display text-lg font-semibold">{a.title}</span>
                      <span className="block text-sm text-muted">
                        {a.team}
                        {a.prize && `, ${a.prize}`}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <ol className="sheet mt-5 py-2!">
            {d.results.ranking.map((r) => (
              <li key={r.gameId} className="flex items-baseline gap-4 border-t border-line first:border-0 py-2.5">
                <span className="w-7 text-right font-display font-semibold tabular-nums">{r.rank}</span>
                <Link className="flex-1 font-medium hover:underline" href={`/oyun/${r.slug}`}>
                  {r.title} <span className="text-muted font-normal">{r.team}</span>
                </Link>
                <span className="tabular-nums">
                  {r.score.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} puan
                </span>
              </li>
            ))}
          </ol>
        </Block>
      )}
      {d.games.length > 0 && (
        <Block id="oyunlar" title="Oyunlar" link={[`/oyunlar?etkinlik=${event.slug}`, "Galeride gör"]}>
          <ul className="grid gap-5 grid-cols-2 md:grid-cols-4">
            {d.games.map((g) => (
              <li key={g.id}>
                <GameCardView g={g} showEvent={false} />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {d.programme.length > 0 && (
        <Block id="program" title="Eğitim programı">
          <ol className="sheet grid gap-6">
            {days.map((day) => (
              <li key={day} className="grid gap-x-6 gap-y-2 md:grid-cols-[11rem_1fr]">
                <h3 className="text-muted font-medium">{formatDay(new Date(`${day}T12:00:00Z`))}</h3>
                <ul className="grid gap-4">
                  {d.programme
                    .filter((t) => dayKey(t.startsAt) === day)
                    .map((t) => (
                      <li key={t.id} className="grid sm:grid-cols-[8rem_1fr] gap-x-4">
                        <span className="font-semibold tabular-nums">
                          {formatTime(t.startsAt)} – {formatTime(t.endsAt)}
                        </span>
                        <span>
                          <strong>{t.title}</strong>
                          <span className="block text-sm text-muted">
                            {[t.location, ...t.staff.map((s) => s.name)].filter(Boolean).join(", ")}
                          </span>
                        </span>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ol>
        </Block>
      )}
      {d.teams.length > 0 && (
        <Block id="takimlar" title="Takımlar">
          <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {d.teams.map((t) => (
              <li key={t.id} className="border-t border-line py-4">
                <h3>{t.name}</h3>
                {t.members.length > 0 && <p className="text-sm text-muted">{t.members.join(", ")}</p>}
              </li>
            ))}
          </ul>
        </Block>
      )}
      {roles.length > 0 && (
        <Block id="ekip" title="Ekip">
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {roles.map((r) => (
              <div key={r.role} className="border-t border-line py-4">
                <dt className="text-sm text-muted">{ROLE_LABELS[r.role]}</dt>
                <dd className="font-medium">{r.names.join(", ")}</dd>
              </div>
            ))}
          </dl>
        </Block>
      )}
      {d.media.length > 0 && (
        <Block id="fotograflar" title="Fotoğraf ve videolar" link={[`/medya?etkinlik=${event.slug}`, "Hepsini gör"]}>
          <MediaGrid rows={d.media} />
        </Block>
      )}
      {ended && (
        <Block id="sayilar" title="Sayılarla">
          <Stats
            items={[
              { label: "Başvuru", value: String(d.stats.applications) },
              { label: "Katılımcı", value: String(d.stats.participants) },
              { label: "Takım", value: String(d.stats.teams) },
              { label: "Oyun", value: String(d.stats.games) },
              ...(d.stats.hours ? [{ label: "Eğitim saati", value: String(d.stats.hours) }] : []),
              ...(d.results ? [{ label: "Halk oyu", value: String(d.stats.votes) }] : []),
            ]}
          />
        </Block>
      )}
      {d.sponsors.length > 0 && (
        <Block id="sponsorlar" title="Sponsorlar">
          <SponsorList sponsors={d.sponsors} />
        </Block>
      )}
      {d.faqs.length > 0 && (
        <Block id="sorular" title="Sık sorulan sorular">
          <div className="sheet py-2!">
            {d.faqs.map((f) => (
              <details key={f.id} className="border-t border-line first:border-0 py-1">
                <summary className="cursor-pointer py-3 font-semibold">{f.question}</summary>
                <p className="pb-4 max-w-[68ch] whitespace-pre-line text-muted">{f.answer}</p>
              </details>
            ))}
          </div>
        </Block>
      )}
    </>
  );
}
