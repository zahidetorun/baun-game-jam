"use client";
import { useEffect, useState } from "react";

export function Countdown({ label, at, now }: { label: string; at: string; now: string }) {
  // İlk değer sunucudan gelir; istemci ve sunucu çıktısı aynı olur.
  const [left, setLeft] = useState(() => Date.parse(at) - Date.parse(now));
  useEffect(() => {
    const tick = () => setLeft(Date.parse(at) - Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [at]);
  const s = Math.max(0, Math.floor(left / 1000));
  const parts: [number, string][] = [[Math.floor(s / 86400), "gün"], [Math.floor(s / 3600) % 24, "saat"], [Math.floor(s / 60) % 60, "dakika"], [s % 60, "saniye"]];
  return (
    <div role="timer" aria-live="off">
      <p className="font-semibold">{label} kalan süre</p>
      <p className="mt-3 grid grid-cols-4 gap-4 max-w-xs">
        {parts.map(([n, unit]) => <span key={unit}><span className="block text-3xl font-semibold tabular-nums leading-none">{String(n).padStart(2, "0")}</span><span className="block mt-1.5 text-sm opacity-80">{unit}</span></span>)}
      </p>
    </div>
  );
}
