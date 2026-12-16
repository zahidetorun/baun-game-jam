import { redirect } from "next/navigation";
import { SideNav, type NavItem } from "@/components/nav";
import { can } from "@/server/auth/permissions";
import { getActor } from "@/server/auth/session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  const items: NavItem[] = actor.mustChangePassword ? [] : [
    { href: "/panel", label: "Genel bakış", icon: "home" }, { href: "/panel/etkinlikler", label: "Etkinlikler", icon: "calendar" },
    ...(can(actor, "user.manage") ? [{ href: "/panel/kullanicilar", label: "Kullanıcılar", icon: "users" } as const] : []),
    ...(can(actor, "catalog.manage") ? [{ href: "/panel/fakulteler", label: "Fakülteler", icon: "school" } as const] : []),
    ...(can(actor, "email.manage") ? [{ href: "/panel/epostalar", label: "E-postalar", icon: "mail" } as const] : []),
    ...(can(actor, "audit.view") ? [{ href: "/panel/denetim", label: "İşlem geçmişi", icon: "history" } as const] : []),
    { href: "/panel/profil", label: "Profilim", icon: "user" },
  ];
  return (
    <div className="flex-1 grid content-start md:content-stretch md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-surface border-b md:border-b-0 md:border-r border-line min-w-0">
        <div className="md:sticky md:top-0 p-2 md:p-4">
          <div className="hidden md:block px-3 pt-1 pb-4 mb-3 border-b border-line"><p className="font-semibold truncate">{actor.name}</p><p className="text-sm text-muted truncate">{actor.email}</p></div>
          <nav aria-label="Panel" className="flex md:flex-col gap-1 overflow-x-auto"><SideNav items={items} /></nav>
        </div>
      </aside>
      <div className="min-w-0 px-4 py-6 md:px-10 md:py-8"><div className="max-w-5xl">{children}</div></div>
    </div>
  );
}
