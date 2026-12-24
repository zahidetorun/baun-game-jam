"use client";
import { useRef, useState } from "react";

/** Oyun ayrı kökenden, allow-same-origin OLMADAN yüklenir: çerezlere, oturuma ve bu sayfaya erişemez. */
export function Player({ src, title }: { src: string; title: string }) {
  const [on, setOn] = useState(false),
    box = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={box} className="aspect-video w-full rounded-xl overflow-hidden bg-[#0E161D] grid place-items-center">
        {on ? (
          <iframe
            src={src}
            title={title}
            sandbox="allow-scripts allow-pointer-lock"
            allow="fullscreen; gamepad; autoplay"
            referrerPolicy="no-referrer"
            className="w-full h-full border-0"
          />
        ) : (
          <button type="button" className="btn btn-primary text-lg px-8" onClick={() => setOn(true)}>
            Tarayıcıda oyna
          </button>
        )}
      </div>
      {on && (
        <button type="button" className="link mt-2 py-1" onClick={() => box.current?.requestFullscreen?.()}>
          Tam ekran
        </button>
      )}
    </div>
  );
}
