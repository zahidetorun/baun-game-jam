"use client";
import { useEffect, useRef } from "react";

/** 15×9 piksel oyun kolu; her harf bir küptür. 1 gövde, 2 tuş, 3 koyu ayrıntı. */
const PAD = [
  "...111...111...",
  "..11111111111..",
  ".1133111111221.",
  ".1333311112112.",
  "111331131131221",
  "111111111111111",
  "1111111...11111",
  "1111.......1111",
  ".11.........11.",
];
type V = [number, number, number];
const rotate = ([x, y, z]: V, a: number, b: number): V => {
  const X = x * Math.cos(a) + z * Math.sin(a),
    Z = -x * Math.sin(a) + z * Math.cos(a);
  return [X, y * Math.cos(b) - Z * Math.sin(b), y * Math.sin(b) + Z * Math.cos(b)];
};
const FACES: [V, V[]][] = [
  [
    [0, 0, -1],
    [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
    ],
  ],
  [
    [0, 0, 1],
    [
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
  ],
  [
    [-1, 0, 0],
    [
      [-1, -1, -1],
      [-1, 1, -1],
      [-1, 1, 1],
      [-1, -1, 1],
    ],
  ],
  [
    [1, 0, 0],
    [
      [1, -1, -1],
      [1, 1, -1],
      [1, 1, 1],
      [1, -1, 1],
    ],
  ],
  [
    [0, -1, 0],
    [
      [-1, -1, -1],
      [1, -1, -1],
      [1, -1, 1],
      [-1, -1, 1],
    ],
  ],
  [
    [0, 1, 0],
    [
      [-1, 1, -1],
      [1, 1, -1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
  ],
];
const rgb = (hex: string): V => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as V;
const shade = (c: V, k: number) => `rgb(${c.map((v) => Math.round(Math.min(255, v * k))).join(",")})`;

/**
 * Çerçeve küpün içinde duran, küplerden kurulu oyun kolu. Kütüphanesiz, 2B tuvale çizilir.
 * İmleci izler, tıklanınca dağılıp toplanır. Ekran dışında durur; hareket azaltma açıksa tek kare çizer.
 */
export function VoxelCube({ accent, ink, className = "" }: { accent: string; ink: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!,
      g = el.getContext("2d")!,
      still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const main = rgb(accent),
      light = rgb(ink),
      dark: V = [38, 43, 58];
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const voxels = PAD.flatMap((row, y) =>
      [...row].flatMap((c, x) =>
        c === "."
          ? []
          : [-1, 0, 1].flatMap((z) =>
              (z && c !== "1" && z < 0) || (z === 0 && c === "1" && y > 0 && y < 6 && x > 0 && x < 14)
                ? []
                : [
                    {
                      p: [x - 7, y - 4, z + (c !== "1" ? -0.45 : 0)] as V,
                      d: [random() * 9, random() * 9, random() * 9] as V,
                      c: c === "3" ? dark : c === "2" ? light : main,
                    },
                  ],
            ),
      ),
    );
    // Hücre boşaltılan ön yüz, tuşların yeri: koyu ve açık küpler z=-1 yerine bir tık önde durur.
    for (const [y, row] of PAD.entries())
      for (const [x, c] of [...row].entries())
        if (c !== "." && c !== "1")
          voxels.push({
            p: [x - 7, y - 4, -1.25],
            d: [random() * 9, random() * 9, random() * 9],
            c: c === "3" ? dark : light,
          });
    const dust = Array.from({ length: 34 }, () => ({
      r: 9 + Math.abs(random()) * 6,
      a: random() * Math.PI,
      y: random() * 9,
      s: 0.16 + Math.abs(random()) * 0.42,
      v: 0.1 + Math.abs(random()) * 0.2,
    }));
    const S = 9,
      T = 0.42,
      beams = [0, 1, 2].flatMap((axis) =>
        [-1, 1].flatMap((i) =>
          [-1, 1].map((j) => {
            const p: V = [0, 0, 0],
              h: V = [T, T, T];
            p[(axis + 1) % 3] = i * S;
            p[(axis + 2) % 3] = j * S;
            h[axis] = S + T;
            return { p, h };
          }),
        ),
      );
    let burst = still ? 0 : 1,
      goal = 0,
      tx = 0,
      ty = 0,
      mx = 0,
      my = 0,
      frame = 0,
      visible = true,
      last = 0,
      time = 0;
    const resize = () => {
      const d = Math.min(2, devicePixelRatio || 1);
      el.width = el.clientWidth * d;
      el.height = el.clientHeight * d;
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      if (!still) time += dt;
      burst += (goal - burst) * Math.min(1, dt * 3.2);
      if (goal && burst > 0.6) goal = 0;
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const W = el.width,
        H = el.height,
        k = Math.min(W, H) / 37,
        a = -0.46 + Math.sin(time * 0.45) * 0.28 + mx * 0.5,
        b = 0.36 + Math.sin(time * 0.3) * 0.06 + my * 0.25,
        bob = Math.sin(time * 1.1) * 0.35;
      g.clearRect(0, 0, W, H);
      const project = (p: V) => {
        const s = k * (52 / (52 + p[2]));
        return [W / 2 + p[0] * s, H / 2 + p[1] * s] as const;
      };
      const normals = FACES.map(([n]) => rotate(n, a, b)),
        lit = normals.map((n) => 0.58 + 0.5 * Math.max(0, -n[1] * 0.62 - n[2] * 0.72 - n[0] * 0.3));
      type Item = { z: number; path: (readonly [number, number])[]; fill: string };
      const box = (center: V, half: V, color: V, out: Item[]) => {
        for (const [i, [, corners]] of FACES.entries()) {
          const pts = corners.map((c) =>
            rotate([center[0] + c[0] * half[0], center[1] + c[1] * half[1], center[2] + c[2] * half[2]], a, b),
          );
          const q = pts.map(project),
            area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]);
          if (normals[i]![2] > 0.12 || Math.abs(area) < 0.4) continue;
          out.push({ z: pts.reduce((s, p) => s + p[2], 0) / 4, path: q, fill: shade(color, lit[i]!) });
        }
      };
      const paint = (items: Item[]) => {
        items.sort((x, y) => y.z - x.z);
        for (const f of items) {
          g.fillStyle = g.strokeStyle = f.fill;
          g.lineWidth = 0.7;
          g.beginPath();
          f.path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.closePath();
          g.fill();
          g.stroke();
        }
      };
      const back: Item[] = [],
        front: Item[] = [],
        middle: Item[] = [];
      for (const { p, h } of beams) box(p, h, [58, 64, 84], rotate(p, a, b)[2] > 0 ? back : front);
      for (const v of voxels)
        box(
          [v.p[0] * 1.14 + v.d[0] * burst, v.p[1] * 1.14 + v.d[1] * burst + bob + 0.3, v.p[2] * 1.14 + v.d[2] * burst],
          [0.56, 0.56, 0.56],
          v.c,
          middle,
        );
      for (const d of dust) {
        const t = d.a + time * d.v;
        box(
          [Math.cos(t) * d.r, d.y + Math.sin(time * d.v * 3 + d.a) * 1.2, Math.sin(t) * d.r],
          [d.s, d.s, d.s],
          main,
          middle,
        );
      }
      paint(back);
      paint(middle);
      paint(front);
      if (!still && visible) frame = requestAnimationFrame(draw);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => {
      resize();
      if (still) draw(0);
    });
    size.observe(el);
    const seen = new IntersectionObserver(([e]) => {
      visible = e!.isIntersecting;
      if (visible) start();
    });
    seen.observe(el);
    const move = (e: PointerEvent) => {
      tx = (e.clientX / innerWidth) * 2 - 1;
      ty = (e.clientY / innerHeight) * 2 - 1;
    };
    const pop = () => {
      if (!still) goal = 1;
    };
    addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerdown", pop);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", pop);
    };
  }, [accent, ink]);
  return <canvas ref={canvas} aria-hidden="true" className={`cursor-pointer ${className}`} />;
}
