"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName };

type Menus = { byEvent: Record<string, NavItem[]>; all: NavItem[] | null };

/** Bir etkinliğin içindeyken o etkinliğin bölümleri, "Etkinlikler"in altında açılır. */
export function SideNav({ items, menus }: { items: NavItem[]; menus: Menus }) {
  const path = usePathname();
  const id = path.match(/^\/panel\/etkinlikler\/([0-9a-f-]{36})/)?.[1];
  const sub = id ? menus.byEvent[id] ?? menus.all : null;
  return (
    <>
      <div className="flex md:flex-col gap-1 overflow-x-auto"><Items items={items} path={path} /></div>
      {id && sub && (
        <div className="mt-2 pt-2 md:mt-4 md:pt-4 border-t border-line">
          <p className="hidden md:block px-3 pb-2 text-sm font-semibold">Bu etkinlik</p>
          <div className="flex md:flex-col gap-1 overflow-x-auto"><Items items={sub.map((s) => ({ ...s, href: `/panel/etkinlikler/${id}${s.href}` }))} path={path} exact={`/panel/etkinlikler/${id}`} compact /></div>
        </div>
      )}
    </>
  );
}
function Items({ items, path, exact, compact }: { items: NavItem[]; path: string; exact?: string; compact?: boolean }) {
  return items.map((i) => {
    const active = i.href === "/panel" || i.href === exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
    return <Link key={i.href} href={i.href} className={`side-link ${compact ? "md:min-h-9 md:text-[.9375rem]" : ""}`} aria-current={active ? "page" : undefined}><Icon name={i.icon} />{i.label}</Link>;
  });
}
