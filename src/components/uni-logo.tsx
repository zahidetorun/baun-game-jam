import { existsSync } from "node:fs";
import path from "node:path";

// Üniversite logosu yalnızca resmî dosyadan gelir: public/baun-logo.svg veya .png. Dosya yoksa ad yazıyla gösterilir.
const file = ["baun-logo.svg", "baun-logo.png"].find((f) => existsSync(path.join(process.cwd(), "public", f)));

/** Logo renkleri değiştirilmez; koyu zeminde okunması için açık bir plaka üzerinde durur. */
export function UniLogo({ size = "md" }: { size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-20 px-4 py-2.5" : "h-10 px-2 py-1";
  if (!file) return <span className={`inline-flex items-center rounded-md border border-line font-semibold leading-tight text-muted ${size === "lg" ? "h-20 px-5 text-base" : "h-10 px-3 text-xs"}`}><span>Balıkesir<br />Üniversitesi</span></span>;
  return <span className={`inline-flex items-center rounded-md bg-white ${box}`}><img src={`/${file}`} alt="Balıkesir Üniversitesi" className="h-full w-auto" /></span>;
}
