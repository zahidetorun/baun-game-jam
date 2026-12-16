"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName };

export function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return items.map((i) => {
    const active = i.href === "/panel" ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
    return <Link key={i.href} href={i.href} className="side-link" aria-current={active ? "page" : undefined}><Icon name={i.icon} />{i.label}</Link>;
  });
}
export function Tabs({ tabs, label }: { tabs: [string, string][]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line">
      {tabs.map(([href, text], i) => <Link key={href} href={href} className="tab" aria-current={(i === 0 ? path === href : path.startsWith(href)) ? "page" : undefined}>{text}</Link>)}
    </nav>
  );
}
