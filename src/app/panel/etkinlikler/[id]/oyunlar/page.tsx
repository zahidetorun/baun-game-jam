import Link from "next/link";
import { FileImage } from "@/components/game";
import { Badge, Empty, Page } from "@/components/ui";
import { orNotFound, requireActor } from "@/server/auth/session";
import { listGames } from "@/server/modules/games";

export const metadata = { title: "Oyunlar" };
export default async function GamesPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(),
    { id } = await params,
    games = await orNotFound(listGames(actor, id));
  return (
    <Page title="Oyunlar">
      {games.length === 0 ? (
        <Empty>Henüz oyun kaydı yok.</Empty>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((g) => (
            <li key={g.id}>
              <Link
                href={`/panel/etkinlikler/${id}/oyunlar/${g.id}`}
                className="sheet p-0! overflow-hidden block hover:border-brand"
              >
                {g.coverId && <FileImage id={g.coverId} small alt="" className="w-full aspect-video object-cover" />}
                <span className="block p-4">
                  <span className="block font-semibold text-lg">{g.title}</span>
                  <span className="block text-muted mb-2">{g.team}</span>
                  {g.publishedAt ? (
                    <Badge tone="ok">Yayında</Badge>
                  ) : g.finalVersionId ? (
                    <Badge tone="info">Yayın onayı bekliyor</Badge>
                  ) : (
                    <Badge tone="warn">Sürüm kesinleşmedi</Badge>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
