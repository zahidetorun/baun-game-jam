import type { NavItem } from "@/components/nav";
import { can, type Actor } from "@/server/auth/permissions";

/** Etkinlik içi menü; yalnızca kişinin yetkisi olan bölümleri gösterir. Yetki yine serviste denetlenir. */
export function eventMenu(actor: Actor, eventId: string): NavItem[] {
  const has = (...roles: string[]) =>
    actor.roles.some((r) => r.role === "admin" || (r.eventId === eventId && roles.includes(r.role)));
  const items: [boolean, NavItem][] = [
    [true, { href: "", label: "Etkinlik", icon: "calendar" }],
    [can(actor, "application.review", eventId), { href: "/basvurular", label: "Başvurular", icon: "clipboard" }],
    [can(actor, "event.member", eventId), { href: "/duyurular", label: "Duyurular", icon: "megaphone" }],
    [true, { href: "/egitimler", label: "Eğitimler", icon: "book" }],
    [has("organizer", "participant"), { href: "/yoklama", label: "Devam durumu", icon: "check" }],
    [has("organizer", "instructor", "assistant"), { href: "/hakedis", label: "Hakediş", icon: "wallet" }],
    [has("organizer", "participant"), { href: "/girdiler", label: "Yaratıcı girdiler", icon: "bulb" }],
    [true, { href: "/takimlar", label: "Takımlar", icon: "users" }],
    [true, { href: "/yarisma", label: "Yarışma", icon: "gamepad" }],
    [can(actor, "jam.monitor", eventId), { href: "/oyunlar", label: "Oyunlar", icon: "flag" }],
    [has("organizer", "jury"), { href: "/juri", label: "Jüri ve sonuçlar", icon: "scale" }],
    [can(actor, "event.member", eventId), { href: "/medya", label: "Fotoğraf ve video", icon: "image" }],
    [can(actor, "certificate.manage", eventId), { href: "/belgeler", label: "Belgeler", icon: "award" }],
    [can(actor, "budget.manage", eventId), { href: "/organizasyon", label: "Organizasyon", icon: "box" }],
    [can(actor, "report.view", eventId), { href: "/raporlar", label: "Raporlar", icon: "chart" }],
    [can(actor, "event.update", eventId), { href: "/icerik", label: "Sayfa içeriği", icon: "form" }],
    [
      can(actor, "application.configure", eventId),
      { href: "/basvuru-ayarlari", label: "Başvuru ayarları", icon: "sliders" },
    ],
    [can(actor, "event.update", eventId), { href: "/kurallar", label: "Kurallar", icon: "sliders" }],
  ];
  return items.filter(([show]) => show).map(([, item]) => item);
}
