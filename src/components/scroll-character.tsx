"use client";
import { useEffect, useRef } from "react";

const COUNT = 36, W = 880, H = 985, src = (i: number) => `/karakter/${String(i).padStart(2, "0")}.webp`;

/**
 * Bölüm kaydırıldıkça karakterin önceden çizilmiş karelerini tuvale basar ve ilerlemeyi --p değişkeniyle CSS'e verir.
 * Kareler bölüme yaklaşınca yüklenir. JavaScript yoksa veya hareket azaltma açıksa tek kare görünür.
 */
export function ScrollCharacter({ children }: { children: React.ReactNode }) {
  const section = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = section.current!, g = canvas.current!.getContext("2d")!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const images: HTMLImageElement[] = []; let frame = 0, shown = -1, smooth = 0;
    const target = () => { const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, (innerHeight * 0.35 - r.top) / Math.max(1, r.height - innerHeight * 0.75))); };
    const ready = (i: number) => !!images[i]?.complete && images[i].naturalWidth > 0;
    const draw = () => {
      const goal = target(); smooth += (goal - smooth) * 0.16; if (Math.abs(goal - smooth) < 0.0008) smooth = goal;
      el.style.setProperty("--p", smooth.toFixed(4));
      let i = Math.round(smooth * (COUNT - 1)); while (i > 0 && !ready(i)) i--;
      if (ready(i) && i !== shown) { g.clearRect(0, 0, W, H); g.drawImage(images[i]!, 0, 0, W, H); shown = i; el.dataset.canli = "1"; }
      frame = smooth === goal && images.length && images.every((m) => m.complete) ? 0 : requestAnimationFrame(draw);
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const near = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return;
      near.disconnect();
      for (let i = 0; i < COUNT; i++) { const m = new Image(); m.decoding = "async"; m.onload = m.onerror = wake; m.src = src(i); images.push(m); }
      addEventListener("scroll", wake, { passive: true }); addEventListener("resize", wake); wake();
    }, { rootMargin: "900px" });
    near.observe(el);
    return () => { near.disconnect(); cancelAnimationFrame(frame); removeEventListener("scroll", wake); removeEventListener("resize", wake); };
  }, []);
  return (
    <section ref={section} id="tanitim" aria-labelledby="tanitim-b" className="stage">
      <div className="stage-pin"><div className="wrap max-w-[82rem]! grid lg:grid-cols-[1.2fr_1fr] items-center gap-8 lg:gap-12">
        <div className="stage-art" aria-hidden="true">
          <img src="/karakter/kol.webp" alt="" width={1000} height={800} loading="lazy" className="stage-pad" />
          <div className="stage-panel"><span className="stage-word">GAME JAM</span><i /><i /></div>
          <div className="stage-hero"><img src={src(18)} alt="" width={W} height={H} loading="lazy" /><canvas ref={canvas} width={W} height={H} /></div>
        </div>
        {children}
      </div></div>
    </section>
  );
}
