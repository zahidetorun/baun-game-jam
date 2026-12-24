import { existsSync } from "node:fs";
import path from "node:path";
import { Mark } from "./icons";

// Üniversite mührü yalnızca resmî dosyadan gelir: public/baun-logo.svg veya .png. Dosya yoksa etkinliğin kendi işareti görünür.
const file = ["baun-logo.svg", "baun-logo.png"].find((f) => existsSync(path.join(process.cwd(), "public", f)));

/** Mührün rengi ve oranı değiştirilmez. İçindeki yazı küçük boyda okunmadığı için üniversitenin adı hep yanında yazar. */
export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className={`inline-flex items-center ${big ? "gap-4" : "gap-2 sm:gap-3"}`}>
      {file ? (
        <img
          src={`/${file}`}
          alt=""
          width={big ? 72 : 44}
          height={big ? 72 : 44}
          className={`shrink-0 ${big ? "size-18" : "size-11"}`}
        />
      ) : (
        <Mark className={big ? "size-14" : "size-8"} />
      )}
      <span className="leading-tight whitespace-nowrap">
        <span className={`block font-display font-bold ${big ? "text-xl" : "text-sm sm:text-[.9375rem]"}`}>
          BAÜN Game Jam
        </span>
        <span className={`block font-sans font-medium text-muted ${big ? "text-base" : "text-xs"}`}>
          Balıkesir Üniversitesi
        </span>
      </span>
    </span>
  );
}
