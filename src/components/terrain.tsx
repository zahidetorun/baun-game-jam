import { rng } from "@/lib/team-builder";

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
};

/**
 * Etkinliğin veya oyunun adından üretilen piksel manzara. Aynı ad hep aynı araziyi verir;
 * böylece her etkinliğin görsel yüklenmeden de kendine ait bir kapağı olur.
 */
export function Terrain({
  seed,
  columns = 96,
  rows = 34,
  height = 0.62,
}: {
  seed: string;
  columns?: number;
  rows?: number;
  height?: number;
}) {
  const random = rng(hash(seed)),
    layers = [0, 1, 2].map((layer) => {
      const phase = random() * 6,
        wave = 0.05 + random() * 0.05,
        second = 0.13 + random() * 0.08,
        top = rows * height * (1 - layer * 0.27);
      let drift = 0;
      return Array.from({ length: columns }, (_, x) => {
        drift += (random() - 0.5) * 1.6;
        drift *= 0.86;
        return Math.max(
          1,
          Math.round(
            top * (0.55 + 0.28 * Math.sin(x * wave + phase) + 0.14 * Math.sin(x * second + phase * 2)) + drift,
          ),
        );
      });
    });
  const path = (line: number[]) => `M0 ${rows}${line.map((h, x) => `V${rows - h}H${x + 1}`).join("")}V${rows}z`;
  const near = layers[2]!,
    lights: [number, number][] = [],
    stars: [number, number][] = [];
  for (let x = 3; x < columns - 2; x++)
    if (near[x]! > 4 && random() < 0.07) lights.push([x, rows - 2 - Math.floor(random() * (near[x]! - 3))]);
  for (let i = 0; i < columns / 7; i++) {
    const x = Math.floor(columns * (0.5 + random() / 2)),
      y = Math.floor(random() * rows * 0.45);
    if (y < rows - layers[0]![x]! - 2) stars.push([x, y]);
  }
  return (
    <svg className="terrain" viewBox={`0 0 ${columns} ${rows}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g>
        {stars.map(([x, y], i) => (
          <rect key={i} className="terrain-star" x={x} y={y} width=".5" height=".5" />
        ))}
      </g>
      {layers.map((l, i) => (
        <path key={i} className={`terrain-${i + 1}`} d={path(l)} />
      ))}
      <g>
        {lights.map(([x, y], i) => (
          <rect key={i} className="terrain-light" x={x} y={y} width="1" height="1" />
        ))}
      </g>
    </svg>
  );
}
