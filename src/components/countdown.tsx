"use client";
import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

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
  return (
    <p role="timer" aria-live="off" className="text-lg">
      {label}{" "}
      <span className="block font-bold text-3xl tabular-nums">
        {Math.floor(s / 86400)} gün {pad(Math.floor(s / 3600) % 24)}.{pad(Math.floor(s / 60) % 60)}.{pad(s % 60)}
      </span>
    </p>
  );
}
