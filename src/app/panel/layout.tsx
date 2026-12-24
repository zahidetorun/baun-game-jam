import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/actions";
import { Icon } from "@/components/icons";
import { SideNav, type NavItem } from "@/components/nav";
import { Drawer } from "@/components/shell";
import { ThemeToggle } from "@/components/theme-toggle";
import { Brand } from "@/components/uni-logo";
import { can, isAdmin } from "@/server/auth/permissions";
import { getActor } from "@/server/auth/session";
import { eventMenu } from "@/server/event-menu";
import { listManagedEvents } from "@/server/modules/events";
import { unreadCount } from "@/server/modules/notifications";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  const [unread, events, jar] = await Promise.all([unreadCount(actor), listManagedEvents(actor), cookies()]);
  const main: NavItem[] = actor.mustChangePassword
    ? []
    : [
        { href: "/panel", label: "Genel bakış", icon: "home" },
        { href: "/panel/etkinlikler", label: "Etkinlikler", icon: "calendar" },
        { href: "/panel/bildirimler", label: "Bildirimler", icon: "bell", count: unread },
        { href: "/panel/belgelerim", label: "Belgelerim", icon: "award" },
        { href: "/panel/profil", label: "Profilim", icon: "user" },
      ];
  const system: NavItem[] = actor.mustChangePassword
    ? []
    : [
        ...(isAdmin(actor) || actor.roles.some((r) => r.role === "organizer")
          ? [{ href: "/panel/karsilastirma", label: "Yıllar arası rapor", icon: "chart" } as const]
          : []),
        ...(can(actor, "user.manage")
          ? [{ href: "/panel/kullanicilar", label: "Kullanıcılar", icon: "users" } as const]
          : []),
        ...(can(actor, "catalog.manage")
          ? [{ href: "/panel/fakulteler", label: "Fakülteler", icon: "school" } as const]
          : []),
        ...(can(actor, "email.manage")
          ? [
              { href: "/panel/epostalar", label: "E-postalar", icon: "mail" } as const,
              { href: "/panel/sablonlar", label: "E-posta şablonları", icon: "form" } as const,
            ]
          : []),
        ...(can(actor, "audit.view")
          ? [{ href: "/panel/denetim", label: "İşlem geçmişi", icon: "history" } as const]
          : []),
      ];
  const menus = {
    names: Object.fromEntries(events.map((e) => [e.id, `${e.name} ${e.year}`])),
    byEvent: Object.fromEntries(
      [...new Set(actor.roles.flatMap((r) => r.eventId ?? []))].map((id) => [id, eventMenu(actor, id)]),
    ),
    all: isAdmin(actor) ? eventMenu(actor, "") : null,
  };
  const initials = actor.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  const side = (
    <div className="flex flex-col min-h-full gap-5">
      <nav aria-label="Panel">
        <SideNav main={main} system={system} menus={menus} />
      </nav>
      <div className="mt-auto pt-3 border-t border-line flex items-center gap-2">
        <span
          aria-hidden="true"
          className="grid place-items-center size-8 shrink-0 rounded bg-raised font-display text-xs font-semibold"
        >
          {initials}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-semibold truncate">{actor.name}</p>
          <p className="text-xs text-muted truncate">{actor.email}</p>
        </div>
        <ThemeToggle light={jar.get("tema")?.value === "light"} />
        <form action={logoutAction}>
          <button
            className="grid place-items-center size-11 lg:size-9 rounded-lg text-muted hover:bg-raised hover:text-ink"
            aria-label="Çıkış yap"
            title="Çıkış yap"
          >
            <Icon name="logout" />
          </button>
        </form>
      </div>
    </div>
  );
  const brand = (
    <Link href="/" className="flex items-center min-h-11">
      <Brand />
    </Link>
  );
  return (
    <div className="flex-1 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <header className="lg:hidden sticky top-0 z-20 bg-ground border-b border-line flex items-center gap-1 px-2 h-14">
        <Drawer label="Panel menüsünü aç">{side}</Drawer>
        <div className="mr-auto">{brand}</div>
        <Link
          href="/panel/bildirimler"
          aria-label={unread ? `Bildirimler, ${unread} okunmamış` : "Bildirimler"}
          className="relative grid place-items-center size-11"
        >
          <Icon name="bell" />
          {unread > 0 && <span className="absolute top-2.5 right-2.5 size-2 bg-brand" />}
        </Link>
      </header>
      <aside className="hidden lg:block border-r border-line">
        <div className="sticky top-0 h-dvh overflow-y-auto flex flex-col gap-3 p-3">
          <div className="px-1">{brand}</div>
          <div className="flex-1">{side}</div>
        </div>
      </aside>
      <div className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="max-w-6xl mx-auto">{children}</div>
      </div>
    </div>
  );
}
