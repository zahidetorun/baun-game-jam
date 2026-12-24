const ART = {
  pad: [
    "..111......111..",
    ".11111111111111.",
    "1113111111112211",
    "1133311111121121",
    "1113111331112211",
    "1111111111111111",
    "11111111111111111",
    "1111111..1111111",
    "11111......11111",
    ".111........111.",
  ],
  brush: [
    "............33..",
    "...........333..",
    "..........333...",
    ".........222....",
    "........222.....",
    ".......222......",
    "......222.......",
    ".1111122........",
    "111111111.......",
    "11111111111.....",
    "111111111111....",
    ".1111111111.....",
  ],
};
/** Fosforlu kartların üzerindeki koyu piksel çizimler. */
export const PixelArt = ({ kind, className = "" }: { kind: keyof typeof ART; className?: string }) => (
  <svg viewBox="0 0 17 12" aria-hidden="true" shapeRendering="crispEdges" className={className}>
    {ART[kind].flatMap((row, y) =>
      [...row].map((c, x) =>
        c === "." ? null : (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="1.02"
            height="1.02"
            fill={c === "1" ? "#0B0D16" : c === "2" ? "#5E7F00" : "#F8FAFC"}
          />
        ),
      ),
    )}
  </svg>
);
