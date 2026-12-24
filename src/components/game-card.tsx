import Link from "next/link";
import { FileImage } from "./game";
import { Icon } from "./icons";
import { Badge } from "./ui";
import { Terrain } from "./terrain";
import type { GameCard } from "@/server/modules/showcase";

export function GameCardView({ g, showEvent = true }: { g: GameCard; showEvent?: boolean }) {
  return (
    <Link href={`/oyun/${g.slug}`} className="cover h-full">
      <span className="relative block aspect-[5/4] overflow-hidden bg-raised">
        {g.cover_id ? (
          <FileImage id={g.cover_id} small alt="" className="w-full h-full object-cover" />
        ) : (
          <span
            className="themed absolute inset-0"
            style={
              {
                "--e-bg": "var(--surface)",
                "--e-ink": "var(--ink)",
                "--e-accent": "var(--brand)",
              } as React.CSSProperties
            }
          >
            <Terrain seed={g.slug} columns={40} rows={32} />
          </span>
        )}
        {g.awards[0] && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded bg-ground text-ink px-2 py-1 text-xs font-semibold">
            <Icon name="trophy" className="size-3.5! text-brand" />
            {g.awards[0]}
          </span>
        )}
      </span>
      <span className="block p-3.5">
        <span className="block font-display font-semibold text-[1.0625rem] leading-snug">{g.title}</span>
        <span className="block text-sm text-muted">{g.team}</span>
        <span className="mt-2.5 flex flex-wrap gap-1.5">
          <Badge tone="quiet">{g.genre}</Badge>
          {g.playable && <Badge tone="info">Tarayıcıda</Badge>}
          {showEvent && (
            <Badge tone="quiet">
              {g.event} {g.year}
            </Badge>
          )}
        </span>
      </span>
    </Link>
  );
}
