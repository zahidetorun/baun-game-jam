"use client";
import { useRef } from "react";
import { Icon } from "./icons";

/** Yatay kaydırmalı şerit. Klavye ve dokunmayla da kayar; oklar yalnızca kolaylıktır. */
export function Carousel({
  label,
  children,
  action,
}: {
  label: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const go = (way: number) =>
    list.current?.scrollBy({
      left: way * list.current.clientWidth * 0.8,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  return (
    <div>
      <ul ref={list} tabIndex={0} aria-label={label} className="carousel">
        {children}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="flex gap-2">
          <button type="button" aria-label="Önceki oyunlar" className="round-btn rotate-180" onClick={() => go(-1)}>
            <Icon name="arrow" />
          </button>
          <button type="button" aria-label="Sonraki oyunlar" className="round-btn" onClick={() => go(1)}>
            <Icon name="arrow" />
          </button>
        </div>
        {action}
      </div>
    </div>
  );
}
