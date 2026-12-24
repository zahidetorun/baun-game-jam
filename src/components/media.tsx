import Link from "next/link";
import { FileImage } from "./game";
import { Badge } from "./ui";
import type { MediaCard } from "@/server/modules/media";

/** Panelde paylaşım sayfasına, herkese açık sayfada dosyanın kendisine gider. */
export function MediaGrid({ rows, base, showEvent }: { rows: MediaCard[]; base?: string; showEvent?: boolean }) {
  return (
    <ul className="grid gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
      {rows.map((p) => {
        const alt = p.caption || `${p.author} tarafından paylaşılan ${p.kind === "image" ? "fotoğraf" : "video"}`,
          view =
            p.kind === "image" ? (
              <FileImage id={p.file_id} small alt={alt} className="w-full aspect-[4/3] object-cover bg-raised" />
            ) : (
              <video
                muted
                preload="metadata"
                controls={!base}
                className="w-full aspect-[4/3] object-cover bg-raised"
                src={`/dosya/${p.file_id}#t=0.1`}
                aria-label={alt}
              />
            );
        const image = base ? (
          <Link href={`${base}/${p.id}`}>{view}</Link>
        ) : p.kind === "image" ? (
          <a href={`/dosya/${p.file_id}`} target="_blank" rel="noopener">
            {view}
          </a>
        ) : (
          view
        );
        return (
          <li key={p.id} className="cover flex flex-col">
            {image}
            <div className="p-3 text-sm flex-1 flex flex-col gap-1.5">
              {p.caption && <p className="break-words line-clamp-3">{p.caption}</p>}
              <p className="text-muted mt-auto">
                {p.author}, {p.at.slice(0, 10)}
                {showEvent && <span className="block">{p.event}</span>}
              </p>
              {base && (
                <p className="flex flex-wrap gap-1.5">
                  {p.status !== "visible" && (
                    <Badge tone={p.status === "pending" ? "warn" : "danger"}>
                      {p.status === "pending" ? "Onay bekliyor" : "Gizli"}
                    </Badge>
                  )}
                  {p.reports > 0 && <Badge tone="danger">{p.reports} bildirim</Badge>}
                  {p.kind === "video" && <Badge tone="quiet">Video</Badge>}
                  <Badge tone="quiet">{p.likes} beğeni</Badge>
                  {p.comments > 0 && <Badge tone="quiet">{p.comments} yorum</Badge>}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
export const MediaFilter = ({
  albums,
  events,
  values,
}: {
  albums?: { id: string; title: string }[];
  events?: { slug: string; label: string }[];
  values: Record<string, string>;
}) => (
  <form role="search" className="flex flex-wrap items-end gap-3">
    {events && (
      <label className="grid gap-1 text-sm font-semibold">
        Etkinlik
        <select name="etkinlik" defaultValue={values.etkinlik ?? ""} className="input">
          <option value="">Bütün etkinlikler</option>
          {events.map((e) => (
            <option key={e.slug} value={e.slug}>
              {e.label}
            </option>
          ))}
        </select>
      </label>
    )}
    {albums && albums.length > 0 && (
      <label className="grid gap-1 text-sm font-semibold">
        Albüm
        <select name="album" defaultValue={values.album ?? ""} className="input">
          <option value="">Bütün albümler</option>
          {albums.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </label>
    )}
    <label className="grid gap-1 text-sm font-semibold">
      Tarih
      <input type="date" name="tarih" defaultValue={values.tarih} className="input" />
    </label>
    <button className="btn btn-plain">Filtrele</button>
  </form>
);
