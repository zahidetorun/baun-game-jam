import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/instrument-sans";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./globals.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { CursorTrail } from "@/components/cursor-trail";
import { NavProgress } from "@/components/nav-progress";
import { Drawer, HideInPanel } from "@/components/shell";
import { ThemeToggle } from "@/components/theme-toggle";
import { DirectUploadProvider } from "@/components/upload";
import { Brand } from "@/components/uni-logo";
import { getActor } from "@/server/auth/session";
import { kickJobs } from "@/server/kick";
import { usesBlob } from "@/server/storage";

export const metadata: Metadata = {
  title: { default: "BAÜN Game Jam", template: "%s | BAÜN Game Jam" },
  description: "Balıkesir Üniversitesi oyun geliştirme kampları ve Game Jam etkinlikleri.",
};
const LINKS = [
  ["/#etkinlikler", "Etkinlikler"],
  ["/oyunlar", "Oyunlar"],
  ["/medya", "Fotoğraflar"],
  ["/arsiv", "Arşiv"],
] as const;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const light = (await cookies()).get("tema")?.value === "light",
    actor = await getActor();
  kickJobs();
  const account = actor ? (
    <Link href="/panel" className="btn btn-plain px-2.5! sm:px-5! max-[22.4375rem]:hidden!">
      Panele git
    </Link>
  ) : (
    <>
      <Link href="/giris" className="btn btn-plain px-3.5! sm:px-5! hidden! sm:inline-flex!">
        Giriş yap
      </Link>
      <Link href="/kayit" className="btn btn-primary px-3! sm:px-5! max-[22.4375rem]:hidden!">
        Kayıt ol
      </Link>
    </>
  );
  return (
    <html lang="tr" data-theme={light ? "light" : "dark"}>
      <body className="min-h-dvh flex flex-col">
        <Suspense>
          <NavProgress />
        </Suspense>
        <a href="#icerik" className="sr-only focus:not-sr-only focus:p-3">
          İçeriğe geç
        </a>
        <HideInPanel>
          <header className="sticky top-0 z-20 px-3 pt-3">
            <div className="glass max-w-[72rem] mx-auto rounded-full flex items-center gap-1 sm:gap-2 h-16 pl-2.5 pr-2 sm:pr-2.5">
              <Link href="/" className="mr-auto flex items-center min-h-11">
                <Brand />
              </Link>
              <nav aria-label="Ana menü" className="hidden lg:flex items-center gap-1 mr-3">
                {LINKS.map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className="px-3 min-h-11 inline-flex items-center rounded-lg font-medium text-muted hover:text-ink"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="hidden lg:block">
                <ThemeToggle light={light} />
              </div>
              {account}
              <div className="lg:hidden">
                <Drawer label="Menü">
                  <nav aria-label="Site menüsü" className="grid gap-1 mt-2">
                    {LINKS.map(([href, label]) => (
                      <Link key={href} href={href} className="side-link text-base!">
                        {label}
                      </Link>
                    ))}
                    {(actor
                      ? [["/panel", "Panele git"]]
                      : [
                          ["/giris", "Giriş yap"],
                          ["/kayit", "Kayıt ol"],
                        ]
                    ).map(([href, label]) => (
                      <Link key={href} href={href!} className="side-link text-base!">
                        {label}
                      </Link>
                    ))}
                    <div className="pt-3 mt-3 border-t border-line">
                      <ThemeToggle light={light} />
                    </div>
                  </nav>
                </Drawer>
              </div>
            </div>
          </header>
        </HideInPanel>
        <main id="icerik" className="flex-1 flex flex-col">
          <DirectUploadProvider value={usesBlob()}>{children}</DirectUploadProvider>
        </main>
        <HideInPanel>
          <footer className="border-t border-line">
            <div className="wrap py-10 grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
              <div className="flex flex-wrap items-center gap-5">
                <Brand size="lg" />
                <p className="text-sm text-muted max-w-[46ch]">
                  Oyun geliştirme kampları ve Game Jam etkinlikleri. İleri İnternet Programlama dönem projesi.
                </p>
              </div>
              <nav aria-label="Alt menü" className="flex flex-wrap gap-x-5">
                {LINKS.map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className="inline-flex items-center min-h-11 text-sm font-medium text-muted hover:text-ink"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </footer>
          <CursorTrail />
        </HideInPanel>
      </body>
    </html>
  );
}
