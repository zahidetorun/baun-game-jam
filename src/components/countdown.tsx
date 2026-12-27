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
  const parts: [number, string][] = [
    [Math.floor(s / 86400), "gün"],
    [Math.floor(s / 3600) % 24, "saat"],
    [Math.floor(s / 60) % 60, "dk"],
    [s % 60, "sn"],
  ];
  return (
    <div role="timer" aria-live="off">
      <p className="text-sm font-medium opacity-85">{label} kalan süre</p>
      <p className="mt-3 flex gap-2">
        {parts.map(([n, unit]) => (
          <span
            key={unit}
            className="flex-1 min-w-0 max-w-[4.25rem] rounded-lg border border-current/20 py-2.5 text-center"
          >
            <span className="block font-display text-3xl font-semibold tabular-nums leading-none">
              {String(n).padStart(2, "0")}
            </span>
            <span className="block mt-1.5 text-xs opacity-80">{unit}</span>
          </span>
        ))}
      </p>
    </div>
  );
}
