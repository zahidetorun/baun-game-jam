import type { Metadata } from "next";
import { MediaFilter, MediaGrid } from "@/components/media";
import { Empty, pageNumber, Pager } from "@/components/ui";
import { pick, type SearchParams } from "@/lib/query";
import { listPublicEvents } from "@/server/modules/events";
import { listAlbums, publicMedia } from "@/server/modules/media";

export const metadata: Metadata = {
  title: "Fotoğraflar",
  description: "BAÜN Game Jam etkinliklerinden fotoğraf ve videolar.",
};
export default async function PublicMediaPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await pick(searchParams, "etkinlik", "album", "tarih", "sayfa"),
    page = pageNumber(q.sayfa),
    events = await listPublicEvents(),
    event = events.find((e) => e.slug === q.etkinlik);
  const [list, albums] = await Promise.all([
    publicMedia({ slug: q.etkinlik, album: q.album, date: q.tarih, page }),
    event ? listAlbums(event.id) : [],
  ]);
  return (
    <div className="wrap py-10 md:py-14 grid gap-8">
      <div>
        <h1 className="headline text-3xl md:text-5xl">Fotoğraflar</h1>
        <p className="mt-3 text-muted text-lg max-w-[52ch]">Katılımcıların ve ekibin herkese açık paylaşımları.</p>
      </div>
      <MediaFilter
        events={events.map((e) => ({ slug: e.slug, label: `${e.name} ${e.year}` }))}
        albums={albums}
        values={q as Record<string, string>}
      />
      {list.rows.length === 0 ? (
        <Empty>Bu ölçütlerle herkese açık paylaşım yok.</Empty>
      ) : (
        <MediaGrid rows={list.rows} showEvent />
      )}
      {list.total > list.pageSize && (
        <Pager page={page} total={list.total} pageSize={list.pageSize} query={q as Record<string, string>} />
      )}
    </div>
  );
}
