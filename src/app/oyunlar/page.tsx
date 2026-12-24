import type { Metadata } from "next";
import { GameCardView } from "@/components/game-card";
import { Empty, pageNumber, Pager } from "@/components/ui";
import { listPublicEvents } from "@/server/modules/events";
import { listGallery } from "@/server/modules/showcase";

export const metadata: Metadata = {
  title: "Oyunlar",
  description: "BAÜN Game Jam etkinliklerinde geliştirilen oyunlar.",
};
export default async function Gallery({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams,
    one = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const query = Object.fromEntries((["q", "etkinlik", "odul"] as const).flatMap((k) => (one(k) ? [[k, one(k)]] : []))),
    page = pageNumber(one("sayfa"));
  const [games, events] = await Promise.all([
    listGallery({ q: query.q, event: query.etkinlik, winners: query.odul === "1", page }),
    listPublicEvents(),
  ]);
  return (
    <div className="wrap py-10 md:py-14 grid gap-8">
      <div>
        <h1 className="headline text-3xl md:text-5xl">Oyunlar</h1>
        <p className="mt-3 text-muted text-lg max-w-[52ch]">
          Öğrenci takımlarının kamplarda geliştirdiği oyunlar. Tarayıcıda oynananları indirmeden deneyebilirsiniz.
        </p>
      </div>
      <form role="search" className="grid gap-3 sm:grid-cols-[1fr_14rem_12rem_auto]">
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={query.q}
          aria-label="Oyun, takım veya tür ara"
          placeholder="Oyun, takım veya tür"
        />
        <select name="etkinlik" defaultValue={query.etkinlik ?? ""} aria-label="Etkinlik" className="input">
          <option value="">Bütün etkinlikler</option>
          {events.map((e) => (
            <option key={e.id} value={e.slug}>
              {e.name} {e.year}
            </option>
          ))}
        </select>
        <select name="odul" defaultValue={query.odul ?? ""} aria-label="Ödül" className="input">
          <option value="">Bütün oyunlar</option>
          <option value="1">Kazananlar</option>
        </select>
        <button className="btn btn-primary">Ara</button>
      </form>
      {games.rows.length === 0 ? (
        <Empty>
          {Object.keys(query).length
            ? "Aramanızla eşleşen oyun yok."
            : "Henüz yayımlanmış oyun yok. Yarışma bitince burada göreceksiniz."}
        </Empty>
      ) : (
        <ul className="grid gap-5 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {games.rows.map((g) => (
            <li key={g.id}>
              <GameCardView g={g} />
            </li>
          ))}
        </ul>
      )}
      {games.total > games.pageSize && (
        <Pager page={page} total={games.total} pageSize={games.pageSize} query={query} />
      )}
    </div>
  );
}
