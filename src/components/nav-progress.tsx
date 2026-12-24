"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Bağlantıya tıklanınca üstte ince bir çubuk belirir, yeni sayfa gelince kaybolur. Çabuk açılan sayfada hiç görünmez. */
export function NavProgress() {
  const here = `${usePathname()}?${useSearchParams()}`,
    [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (
        !a ||
        (e.defaultPrevented && !a.href) ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        a.target ||
        a.hasAttribute("download")
      )
        return;
      const url = new URL(a.href, location.href);
      // Dosya uçları sayfa değiştirmez; çubuk takılı kalmasın.
      if (
        url.origin !== location.origin ||
        /^\/(dosya|belge\/[^/]+\/pdf)|\/(rapor|disa-aktar|transkript|excel)$/.test(url.pathname) ||
        (url.pathname === location.pathname && url.search === location.search)
      )
        return;
      setFrom(`${location.pathname}?${new URLSearchParams(location.search)}`);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  return from === here ? (
    <div role="status" className="nav-progress">
      <span className="sr-only">Sayfa yükleniyor</span>
    </div>
  ) : null;
}
