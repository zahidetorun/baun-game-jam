import Link from "next/link";
import { redirect } from "next/navigation";
import { can } from "@/server/auth/permissions";
import { getActor } from "@/server/auth/session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  const links = actor.mustChangePassword ? [] : [
    ["/panel", "Genel bakış"], ["/panel/etkinlikler", "Etkinlikler"],
    ...(can(actor, "user.manage") ? [["/panel/kullanicilar", "Kullanıcılar"]] : []),
    ...(can(actor, "catalog.manage") ? [["/panel/fakulteler", "Fakülteler"]] : []),
    ...(can(actor, "email.manage") ? [["/panel/epostalar", "E-postalar"]] : []),
    ...(can(actor, "audit.view") ? [["/panel/denetim", "İşlem geçmişi"]] : []),
    ["/panel/profil", "Profilim"],
  ] as [string, string][];
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 grid gap-6 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-10">
      <nav aria-label="Panel" className="flex md:flex-col gap-x-5 overflow-x-auto md:pt-1">
        {links.map(([href, label]) => <Link key={href} href={href} className="py-2 font-semibold whitespace-nowrap hover:underline">{label}</Link>)}
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
