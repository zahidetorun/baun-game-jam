"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName; count?: number };
type Menus = { names: Record<string, string>; byEvent: Record<string, NavItem[]>; all: NavItem[] | null };

/** Bir etkinliğin içindeyken o etkinliğin bölümleri kendi adıyla ayrı bir grupta açılır. */
export function SideNav({ main, system, menus }: { main: NavItem[]; system: NavItem[]; menus: Menus }) {
  const path = usePathname(),
    id = path.match(/^\/panel\/etkinlikler\/([0-9a-f-]{36})/)?.[1];
  const sub = id ? (menus.byEvent[id] ?? menus.all) : null,
    base = `/panel/etkinlikler/${id}`;
  return (
    <div className="grid gap-5">
      <Items items={main} path={path} inEvent={!!sub} />
      {sub && (
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-semibold text-muted truncate">{menus.names[id!] ?? "Bu etkinlik"}</p>
          <Items items={sub.map((s) => ({ ...s, href: base + s.href }))} path={path} exact={base} />
        </div>
      )}
      {system.length > 0 && (
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-semibold text-muted">Sistem</p>
          <Items items={system} path={path} />
        </div>
      )}
    </div>
  );
}
function Items({ items, path, exact, inEvent }: { items: NavItem[]; path: string; exact?: string; inEvent?: boolean }) {
  return (
    <div className="grid gap-px">
      {items.map((i) => {
        const active =
          i.href === "/panel" || i.href === exact || (inEvent && i.href === "/panel/etkinlikler")
            ? path === i.href
            : path === i.href || path.startsWith(`${i.href}/`);
        return (
          <Link key={i.href} href={i.href} className="side-link" aria-current={active ? "page" : undefined}>
            <Icon name={i.icon} />
            <span className="flex-1">{i.label}</span>
            {!!i.count && (
              <span className="rounded bg-brand px-1.5 text-xs font-semibold text-on-brand tabular-nums">
                {i.count > 99 ? "99+" : i.count}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
