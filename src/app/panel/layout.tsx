import { redirect } from "next/navigation";
import { SideNav, type NavItem } from "@/components/nav";
import { can, isAdmin } from "@/server/auth/permissions";
import { getActor } from "@/server/auth/session";
import { eventMenu } from "@/server/event-menu";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  const items: NavItem[] = actor.mustChangePassword ? [] : [
    { href: "/panel", label: "Genel bakış", icon: "home" }, { href: "/panel/etkinlikler", label: "Etkinlikler", icon: "calendar" },
    ...(can(actor, "user.manage") ? [{ href: "/panel/kullanicilar", label: "Kullanıcılar", icon: "users" } as const] : []),
    ...(can(actor, "catalog.manage") ? [{ href: "/panel/fakulteler", label: "Fakülteler", icon: "school" } as const] : []),
    ...(can(actor, "email.manage") ? [{ href: "/panel/epostalar", label: "E-postalar", icon: "mail" } as const] : []),
    ...(can(actor, "audit.view") ? [{ href: "/panel/denetim", label: "İşlem geçmişi", icon: "history" } as const] : []),
    ...(can(actor, "email.manage") ? [{ href: "/panel/sablonlar", label: "E-posta şablonları", icon: "form" } as const] : []),
    { href: "/panel/bildirimler", label: "Bildirimler", icon: "bell" },
    { href: "/panel/profil", label: "Profilim", icon: "user" },
  ];
  const menus = {
    byEvent: Object.fromEntries([...new Set(actor.roles.flatMap((r) => r.eventId ?? []))].map((id) => [id, eventMenu(actor, id)])),
    all: isAdmin(actor) ? eventMenu(actor, "") : null,
  };
  return (
    <div className="flex-1 grid content-start md:content-stretch md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-surface border-b md:border-b-0 md:border-r border-line min-w-0">
        <div className="md:sticky md:top-0 md:max-h-dvh md:overflow-y-auto p-2 md:p-4">
          <div className="hidden md:block px-3 pt-1 pb-4 mb-3 border-b border-line"><p className="font-semibold truncate">{actor.name}</p><p className="text-sm text-muted truncate">{actor.email}</p></div>
          <nav aria-label="Panel"><SideNav items={items} menus={menus} /></nav>
        </div>
      </aside>
      <div className="min-w-0 px-4 py-6 md:px-10 md:py-8"><div className="max-w-5xl">{children}</div></div>
    </div>
  );
}
