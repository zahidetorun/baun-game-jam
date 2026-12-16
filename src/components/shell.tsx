"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "./icons";

/** Panelin kendi çerçevesi vardır; site üst ve alt bilgisi orada gösterilmez. */
export function HideInPanel({ children }: { children: React.ReactNode }) {
  return usePathname().startsWith("/panel") ? null : children;
}
/** Küçük ekranda menüyü yan çekmecede açar; sayfa değişince kapanır. */
export function Drawer({ label, children }: { label: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), path = usePathname();
  useEffect(() => dialog.current?.close(), [path]);
  return (
    <>
      <button type="button" aria-label={label} aria-haspopup="dialog" className="grid place-items-center size-11 rounded-lg hover:bg-raised" onClick={() => dialog.current?.showModal()}><Icon name="menu" /></button>
      <dialog ref={dialog} className="drawer" aria-label={label} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="flex justify-end"><button type="button" aria-label="Menüyü kapat" className="grid place-items-center size-11 rounded-lg hover:bg-raised" onClick={() => dialog.current?.close()}><Icon name="close" /></button></div>
        {children}
      </dialog>
    </>
  );
}
