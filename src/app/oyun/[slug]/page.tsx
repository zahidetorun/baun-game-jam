import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { themeStyle } from "@/components/event";
import { Terrain } from "@/components/terrain";
import { FileImage, GameView } from "@/components/game";
import { formatDateTime } from "@/lib/dates";
import { getActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { publicGame } from "@/server/modules/games";
import { readResults, votingState } from "@/server/modules/jury";
import { loadEventSettings } from "@/server/modules/settings";
import { requestVoteAction, voteAction } from "./actions";

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await publicGame((await params).slug);
  return d ? { title: d.game.title, description: d.game.description.slice(0, 160) } : {};
}
export default async function PublicGamePage({ params }: Props) {
  const d = await publicGame((await params).slug);
  if (!d) notFound();
  const [actor, results, voting, settings] = await Promise.all([
    getActor(),
    readResults(db(), d.event.id),
    votingState(d.event.id, d.event),
    loadEventSettings(db(), d.event.id),
  ]);
  const won = results?.awards.filter((a) => a.gameId === d.game.id) ?? [];
  return (
    <article>
      <div className="themed" style={themeStyle(d.event.theme)}>
        <Terrain seed={d.event.slug} />
        <div className="wrap py-10 md:py-14 flex flex-wrap items-center justify-between gap-8">
          <div>
            <p>
              <Link className="underline underline-offset-4" href={`/etkinlik/${d.event.slug}`}>
                {d.event.name} {d.event.year}
              </Link>
            </p>
            <h1 className="text-5xl md:text-6xl mt-3 tracking-[-.02em]">{d.game.title}</h1>
            <p className="mt-3 text-lg">{d.team.name}</p>
            {won.length > 0 && (
              <p className="mt-4 font-semibold flex items-center gap-2.5">
                <span className="size-2.5 rounded-full bg-[var(--e-accent)]" />
                {won.map((w) => w.name).join(", ")}
              </p>
            )}
          </div>
          {d.game.coverId && (
            <FileImage
              id={d.game.coverId}
              small
              alt={`${d.game.title} kapağı`}
              className="w-full sm:w-80 aspect-[5/4] object-cover rounded-lg border border-current/20"
            />
          )}
        </div>
      </div>
      <div className="wrap py-8 md:py-12 grid gap-6">
        {voting.open && (
          <section className="sheet">
            <h2 className="mb-1">Halkın favorisi</h2>
            <p className="mb-4 text-muted">
              Her kişinin bir oyu var ve değiştirilemez. Oylama {formatDateTime(voting.end!)} tarihinde bitiyor.
            </p>
            {actor ? (
              <ActionForm action={voteAction}>
                <input type="hidden" name="id" value={d.game.id} />
                <Submit>Bu oyuna oy ver</Submit>
              </ActionForm>
            ) : (
              <ActionForm action={requestVoteAction} className="max-w-md grid gap-3">
                <input type="hidden" name="id" value={d.game.id} />
                <Field
                  label="E-postanız"
                  name="email"
                  type="email"
                  autoComplete="email"
                  hint="Oyunuzu onaylamanız için bir bağlantı göndereceğiz."
                />
                <div>
                  <Submit>Bu oyuna oy ver</Submit>
                </div>
              </ActionForm>
            )}
          </section>
        )}
        <GameView d={d} showPeople={settings.archive.showParticipants} />
      </div>
    </article>
  );
}
