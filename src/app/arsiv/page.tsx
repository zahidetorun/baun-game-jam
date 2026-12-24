import type { Metadata } from "next";
import Link from "next/link";
import { EventCard } from "@/components/event";
import { Empty } from "@/components/ui";
import { pick, type SearchParams } from "@/lib/query";
import { listPublicEvents } from "@/server/modules/events";
import { assetsOf, listArchive } from "@/server/modules/showcase";

export const metadata: Metadata = {
  title: "Arşiv",
  description: "Tamamlanan BAÜN Game Jam etkinlikleri, oyunlar ve kazananlar.",
};
export default async function ArchivePage({ searchParams }: { searchParams: SearchParams }) {
  const q = await pick(searchParams, "q", "yil"),
    year = /^\d{4}$/.test(q.yil ?? "") ? Number(q.yil) : undefined;
  const [{ rows, years }, events] = await Promise.all([listArchive({ q: q.q, year }), listPublicEvents()]),
    assets = await assetsOf(rows.map((r) => r.id));
  const list = rows.flatMap((r) => {
      const event = events.find((e) => e.id === r.id);
      return event ? [{ ...r, event }] : [];
    }),
    shown = [...new Set(list.map((r) => r.event.year))];
  return (
    <div className="wrap py-10 md:py-14 grid gap-8">
      <div>
        <h1 className="headline text-3xl md:text-5xl">Arşiv</h1>
        <p className="mt-3 text-muted text-lg max-w-[52ch]">
          Tamamlanan etkinlikler, geliştirilen oyunlar ve kazananlar. Her yıl kendi temasıyla saklanır.
        </p>
      </div>
      <form role="search" className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={q.q}
          aria-label="Etkinlik, oyun veya takım ara"
          placeholder="Etkinlik, oyun veya takım"
        />
        <select name="yil" aria-label="Yıl" defaultValue={q.yil ?? ""} className="input">
          <option value="">Bütün yıllar</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <button className="btn btn-primary">Ara</button>
      </form>
      {list.length === 0 ? (
        <Empty>{q.q || year ? "Aramanızla eşleşen etkinlik yok." : "Henüz tamamlanan etkinlik yok."}</Empty>
      ) : (
        shown.map((y) => (
          <section key={y} className="grid gap-5 md:grid-cols-[8rem_1fr] border-t border-line pt-6">
            <h2 className="text-3xl tabular-nums">{y}</h2>
            <ul className="grid gap-6">
              {list
                .filter((r) => r.event.year === y)
                .map((r) => (
                  <li key={r.id} className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-start">
                    <EventCard event={r.event} cover={assets(r.id).cover} />
                    <div>
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
                        {(
                          [
                            ["Tema", r.theme],
                            ["Birinci oyun", r.winner],
                            ["Katılımcı", r.participants],
                            ["Takım", r.teams],
                          ] as const
                        )
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <div key={k}>
                              <dt className="text-sm text-muted">{k}</dt>
                              <dd className="font-display text-xl font-semibold">{v}</dd>
                            </div>
                          ))}
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-x-5">
                        <Link className="link" href={`/etkinlik/${r.event.slug}`}>
                          Etkinlik sayfası
                        </Link>
                        <Link className="link" href={`/oyunlar?etkinlik=${r.event.slug}`}>
                          {r.games} oyun
                        </Link>
                        <Link className="link" href={`/medya?etkinlik=${r.event.slug}`}>
                          Fotoğraflar
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
