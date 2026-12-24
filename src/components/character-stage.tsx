"use client";
import { useEffect, useRef, useState } from "react";

const W = 800,
  H = 896;
const VERTEX = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
// Videonun üst yarısı renk, alt yarısı saydamlıktır; ikisi burada birleşir.
const FRAGMENT =
  "precision mediump float;uniform sampler2D t;varying vec2 v;void main(){float a=texture2D(t,vec2(v.x,.501+v.y*.498)).r;a=smoothstep(.03,.97,a);gl_FragColor=vec4(min(texture2D(t,vec2(v.x,v.y*.498)).rgb,vec3(1.))*a,a);}";

/**
 * Kendiliğinden sağa sola dönen karakter. Saydam videoyu her tarayıcı oynatamadığı için renk ve saydamlık
 * üst üste tek videoda gelir, WebGL ile birleştirilir. Ekran dışında durur.
 * Video veya WebGL yoksa, hareket azaltma açıksa duran görsel kalır.
 */
export function CharacterStage({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    video = useRef<HTMLVideoElement>(null),
    paused = useRef(false);
  const [live, setLive] = useState(false),
    [stopped, setStopped] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = video.current!,
      g = canvas.current!.getContext("webgl", { premultipliedAlpha: true, antialias: false });
    if (!g) return;
    const program = g.createProgram()!;
    for (const [type, source] of [
      [g.VERTEX_SHADER, VERTEX],
      [g.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const s = g.createShader(type)!;
      g.shaderSource(s, source);
      g.compileShader(s);
      g.attachShader(program, s);
    }
    g.linkProgram(program);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) return;
    g.useProgram(program);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.bindAttribLocation(program, 0, "p");
    g.vertexAttribPointer(g.getAttribLocation(program, "p"), 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    for (const [k, v] of [
      [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
      [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
      [g.TEXTURE_MIN_FILTER, g.LINEAR],
      [g.TEXTURE_MAG_FILTER, g.LINEAR],
    ] as const)
      g.texParameteri(g.TEXTURE_2D, k, v);
    let frame = 0,
      visible = false,
      shown = false;
    const draw = () => {
      if (el.readyState >= 2) {
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, el);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        if (!shown) {
          shown = true;
          setLive(true);
        }
      }
      frame = visible && !el.paused ? requestAnimationFrame(draw) : 0;
    };
    const go = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    el.addEventListener("playing", go);
    el.addEventListener("seeked", go);
    const seen = new IntersectionObserver(
      ([e]) => {
        visible = e!.isIntersecting;
        if (visible && !paused.current) el.play().catch(() => {});
        else if (!visible) el.pause();
      },
      { rootMargin: "300px" },
    );
    seen.observe(canvas.current!);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener("playing", go);
      el.removeEventListener("seeked", go);
      el.pause();
    };
  }, []);
  const toggle = () => {
    const el = video.current!;
    paused.current = !paused.current;
    setStopped(paused.current);
    if (paused.current) el.pause();
    else el.play().catch(() => {});
  };
  return (
    <section
      id="tanitim"
      aria-labelledby="tanitim-b"
      className="stage"
      data-canli={live || undefined}
      data-durdu={stopped || undefined}
    >
      <div className="wrap max-w-[82rem]! grid lg:grid-cols-[1.2fr_1fr] items-center gap-8 lg:gap-12">
        <div className="stage-art">
          <img src="/karakter/kol.webp" alt="" width={1000} height={800} loading="lazy" className="stage-pad" />
          <div className="stage-panel" aria-hidden="true">
            <span className="stage-word">GAME JAM</span>
            <i />
            <i />
          </div>
          <div className="stage-hero" aria-hidden="true">
            <img src="/karakter/karakter.webp" alt="" width={W} height={H} loading="lazy" />
            <canvas ref={canvas} width={W} height={H} />
          </div>
          <video
            ref={video}
            muted
            loop
            playsInline
            preload="none"
            aria-hidden="true"
            tabIndex={-1}
            className="stage-video"
          >
            <source src="/karakter/karakter.webm" type="video/webm" />
            <source src="/karakter/karakter.mp4" type="video/mp4" />
          </video>
          {live && (
            <button
              type="button"
              onClick={toggle}
              aria-label={stopped ? "Animasyonu oynat" : "Animasyonu durdur"}
              className="stage-toggle glass"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
                <path d={stopped ? "M8 5v14l11-7z" : "M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"} />
              </svg>
            </button>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}
