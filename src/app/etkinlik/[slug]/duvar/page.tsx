import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { themeStyle } from "@/components/event";
import { FileImage } from "@/components/game";
import { Refresh } from "@/components/refresh";
import { Terrain } from "@/components/terrain";
import { env } from "@/server/env";
import { getPublicEvent } from "@/server/modules/events";
import { publicMedia } from "@/server/modules/media";

export const metadata = { title: "Canlı duvar" };
/** Salondaki büyük ekran için: herkese açık son paylaşımlar, on saniyede bir yenilenir. */
export default async function Wall({ params }: { params: Promise<{ slug: string }> }) {
  const event = await getPublicEvent((await params).slug);
  if (!event) notFound();
  const { rows } = await publicMedia({ eventId: event.id, limit: 12 }),
    [first, ...rest] = rows;
  const qr = await QRCode.toDataURL(`${env().APP_URL}/panel/etkinlikler/${event.id}/medya`, { margin: 1, width: 240 });
  const view = (p: (typeof rows)[number], big = false) =>
    p.kind === "image" ? (
      <FileImage
        id={p.file_id}
        small={!big}
        alt={p.caption || `${p.author} paylaştı`}
        className="absolute inset-0 w-full h-full object-cover"
      />
    ) : (
      <video
        autoPlay
        muted
        loop
        playsInline
        className="absolute inset-0 w-full h-full object-cover"
        src={`/dosya/${p.file_id}`}
      />
    );
  return (
    <div className="themed flex-1 flex flex-col gap-5 p-5 md:p-8" style={themeStyle(event.theme)}>
      <Refresh ms={10_000} />
      <Terrain seed={event.slug} />
      <header className="flex items-center justify-between gap-6">
        <h1 className="text-4xl md:text-6xl">
          {event.name} {event.year}
        </h1>
        <div className="hidden sm:flex items-center gap-4">
          <p className="text-right font-medium">
            Fotoğrafını paylaş,
            <br />
            burada görünsün
          </p>
          <img src={qr} alt="Paylaşım sayfasının QR kodu" className="size-24 rounded" />
        </div>
      </header>
      {!first ? (
        <p className="m-auto text-2xl md:text-4xl font-display">İlk fotoğraf sizden gelsin.</p>
      ) : (
        <ul className="flex-1 grid gap-4 grid-cols-2 lg:grid-cols-4 auto-rows-[minmax(11rem,1fr)]">
          {[first, ...rest].slice(0, 9).map((p, i) => (
            <li
              key={p.id}
              className={`relative overflow-hidden rounded ${i === 0 ? "col-span-2 row-span-2 min-h-72" : ""}`}
            >
              {view(p, i === 0)}
              <p className="absolute inset-x-0 bottom-0 bg-[var(--e-bg)] px-4 py-2">
                <span className={`block truncate font-medium ${i === 0 ? "md:text-2xl" : ""}`}>
                  {p.caption || p.author}
                </span>
                {p.caption && <span className="block text-sm opacity-80">{p.author}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
