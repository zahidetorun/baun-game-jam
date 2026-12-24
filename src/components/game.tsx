import Image from "next/image";
import { Player } from "./player";
import { Facts } from "./ui";
import { CATEGORY_LABELS } from "@/lib/application";
import { formatDateTime, formatSize } from "@/lib/dates";
import { playUrl, youtubeId, type GameDetails } from "@/server/modules/games";

/** Yetki denetimi /dosya ucunda yapılır; next/image yeniden sıkıştırmaz, dosya zaten WebP'dir. */
export const FileImage = ({
  id,
  alt,
  small,
  className = "",
}: {
  id: string;
  alt: string;
  small?: boolean;
  className?: string;
}) => (
  <Image
    unoptimized
    src={`/dosya/${id}${small ? "?k=1" : ""}`}
    alt={alt}
    width={960}
    height={540}
    className={className}
  />
);

export function GameView({ d, showPeople = true }: { d: GameDetails; showPeople?: boolean }) {
  const { game: g, final } = d,
    play = playUrl(final),
    video = youtubeId(g.videoUrl);
  return (
    <div className="grid gap-6">
      {play && <Player src={play} title={g.title} />}
      <div className="grid gap-6 md:grid-cols-[1fr_19rem] items-start">
        <div className="sheet grid gap-6">
          <section>
            <h2 className="mb-2">Oyun hakkında</h2>
            <p className="whitespace-pre-line max-w-[68ch] break-words">{g.description}</p>
          </section>
          <section>
            <h2 className="mb-2">Nasıl oynanır</h2>
            <p className="whitespace-pre-line max-w-[68ch] break-words">{g.instructions}</p>
          </section>
          {d.shots.length > 0 && (
            <section>
              <h2 className="mb-3">Ekran görüntüleri</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {d.shots.map((s, i) => (
                  <li key={s}>
                    <a href={`/dosya/${s}`} target="_blank" rel="noopener">
                      <FileImage
                        id={s}
                        small
                        alt={`${g.title}, ekran görüntüsü ${i + 1}`}
                        className="w-full aspect-video object-cover rounded-lg border border-line"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(video || g.videoId) && (
            <section>
              <h2 className="mb-3">Tanıtım videosu</h2>
              {video ? (
                <iframe
                  className="w-full aspect-video rounded-lg"
                  src={`https://www.youtube-nocookie.com/embed/${video}`}
                  title={`${g.title} tanıtım videosu`}
                  loading="lazy"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <video controls preload="metadata" className="w-full rounded-lg" src={`/dosya/${g.videoId}`} />
              )}
            </section>
          )}
        </div>
        <div className="grid gap-6">
          <div className="sheet grid gap-4">
            <dl className="grid gap-3">
              {(
                [
                  ["Takım", d.team.name],
                  ["Tür", g.genre],
                  ["Oyun motoru", g.engine],
                  ["Teknolojiler", g.technologies],
                ] as [string, string][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-sm text-muted">{k}</dt>
                    <dd className="font-medium break-words">{v}</dd>
                  </div>
                ))}
            </dl>
            {final?.fileId && (
              <a className="btn btn-primary" href={`/dosya/${final.fileId}`}>
                Oyunu indir ({formatSize(final.size ?? 0)})
              </a>
            )}
            {final?.downloadUrl && (
              <a className="btn btn-plain" href={final.downloadUrl} target="_blank" rel="noopener noreferrer nofollow">
                İndirme sayfası
              </a>
            )}
            {g.repoUrl && (
              <a className="link break-all" href={g.repoUrl} target="_blank" rel="noopener noreferrer nofollow">
                Kaynak kodu
              </a>
            )}
            {final && (
              <p className="text-sm text-muted">
                Sürüm {final.number}, {formatDateTime(final.createdAt)}
              </p>
            )}
          </div>
          {showPeople && (
            <div className="sheet">
              <h2 className="mb-3">Ekip</h2>
              <Facts items={d.members.map((m) => [m.name, m.duty || CATEGORY_LABELS[m.category]])} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
