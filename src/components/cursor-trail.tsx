"use client";
import { useEffect, useRef } from "react";

/** Herkese açık sayfalarda imlecin ardında kısa ömürlü pikseller bırakır. Dokunmatikte ve hareket azaltma açıkken çalışmaz. */
export function CursorTrail() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const el = canvas.current!,
      g = el.getContext("2d")!,
      dots: { x: number; y: number; life: number; size: number }[] = [];
    let frame = 0,
      px = 0,
      py = 0;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim();
    const resize = () => {
      el.width = innerWidth;
      el.height = innerHeight;
    };
    const draw = () => {
      g.clearRect(0, 0, el.width, el.height);
      g.fillStyle = color;
      for (const d of dots) {
        d.life -= 0.035;
        g.globalAlpha = Math.max(0, d.life) * 0.55;
        const s = d.size * (0.4 + d.life * 0.6);
        g.fillRect(Math.round(d.x / 4) * 4, Math.round(d.y / 4) * 4, s, s);
      }
      while (dots.length && dots[0]!.life <= 0) dots.shift();
      frame = dots.length ? requestAnimationFrame(draw) : 0;
    };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - px, e.clientY - py) < 14) return;
      px = e.clientX;
      py = e.clientY;
      dots.push({ x: px + 8, y: py + 10, life: 1, size: 8 + ((px + py) % 3) * 4 });
      if (dots.length > 40) dots.shift();
      if (!frame) frame = requestAnimationFrame(draw);
    };
    resize();
    addEventListener("resize", resize);
    addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", move);
    };
  }, []);
  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-30" />;
}
