import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/instrument-sans";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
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
        <header className="bg-surface">
          <nav aria-label="Ana menü" className="mx-auto max-w-6xl px-4 py-2 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1 text-sm sm:text-base">
            <Link href="/" className="font-display font-bold text-base sm:text-lg mr-auto py-2">BAÜN Game Jam</Link>
            <form action={toggleThemeAction}><button className="py-2 font-semibold">{dark ? "Açık tema" : "Koyu tema"}</button></form>
            {actor ? (
              <>
                <Link href="/panel" className="py-2 font-semibold">Panel</Link>
                <form action={logoutAction}><button className="py-2 font-semibold">Çıkış yap</button></form>
              </>
            ) : <Link href="/giris" className="btn btn-primary">Giriş yap</Link>}
          </nav>
        </header>
        <main id="icerik" className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
