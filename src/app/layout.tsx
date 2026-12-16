import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/instrument-sans";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Icon, Mark } from "@/components/icons";
import { getActor } from "@/server/auth/session";
import { logoutAction, toggleThemeAction } from "./actions";

export const metadata: Metadata = {
  title: { default: "BAÜN Game Jam", template: "%s | BAÜN Game Jam" },
  description: "Balıkesir Üniversitesi oyun geliştirme kampları ve Game Jam etkinlikleri.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const dark = (await cookies()).get("tema")?.value === "dark";
  const actor = await getActor();
  return (
    <html lang="tr" data-theme={dark ? "dark" : "light"}>
      <body className="min-h-dvh flex flex-col">
        <a href="#icerik" className="sr-only focus:not-sr-only focus:p-3">İçeriğe geç</a>
        <header className="bg-surface border-b border-line">
          <nav aria-label="Ana menü" className="wrap flex items-center gap-1 sm:gap-3 h-16">
            <Link href="/" className="flex items-center gap-2.5 font-semibold mr-auto min-h-11"><Mark />BAÜN Game Jam</Link>
            <form action={toggleThemeAction}><button className="grid place-items-center size-11 rounded-lg text-muted hover:bg-raised hover:text-ink" aria-label={dark ? "Açık tema" : "Koyu tema"} title={dark ? "Açık tema" : "Koyu tema"}><Icon name={dark ? "sun" : "moon"} /></button></form>
            {actor ? (
              <>
                <Link href="/panel" className="px-2 sm:px-3 min-h-11 inline-flex items-center rounded-lg font-semibold hover:bg-raised">Panel</Link>
                <form action={logoutAction}><button className="px-2 sm:px-3 min-h-11 rounded-lg font-semibold text-muted hover:bg-raised hover:text-ink">Çıkış<span className="max-sm:sr-only"> yap</span></button></form>
              </>
            ) : <Link href="/giris" className="btn btn-primary">Giriş yap</Link>}
          </nav>
        </header>
        <main id="icerik" className="flex-1 flex flex-col">{children}</main>
        <footer className="bg-surface border-t border-line">
          <div className="wrap py-6 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p>Balıkesir Üniversitesi oyun geliştirme kampları ve Game Jam etkinlikleri</p>
            <p>İleri İnternet Programlama dönem projesi</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
