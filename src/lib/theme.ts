import { z } from "zod";

export const FONTS = {
  archivo: { label: "Archivo Geniş", css: "'Archivo Variable', sans-serif" },
  grotesk: { label: "Space Grotesk", css: "'Space Grotesk Variable', sans-serif" },
  inter: { label: "Inter", css: "'Inter Variable', sans-serif" },
  bricolage: { label: "Bricolage Grotesque", css: "'Bricolage Grotesque Variable', sans-serif" },
  instrument: { label: "Instrument Sans", css: "'Instrument Sans Variable', sans-serif" },
  fraunces: { label: "Fraunces", css: "'Fraunces Variable', serif" },
  space: { label: "Space Mono", css: "'Space Mono', monospace" },
} as const;

export const LAYOUTS = {
  map: "Takvim önde",
  poster: "Afiş (büyük başlık)",
  compact: "Sade",
} as const;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG kontrast oranı (1–21). */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Verilen zeminde daha okunur olan yazı rengi. */
export const readableOn = (hex: string) =>
  contrast(hex, "#FFFFFF") >= contrast(hex, "#0B0D16") ? "#FFFFFF" : "#0B0D16";

// Renkler CSS'e yazıldığı için yalnızca #RRGGBB kabul edilir (CSS enjeksiyonuna karşı).
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Renk #RRGGBB biçiminde olmalı.");

export const themeSchema = z
  .object({
    background: hex,
    ink: hex,
    accent: hex,
    font: z.enum(Object.keys(FONTS) as [keyof typeof FONTS, ...(keyof typeof FONTS)[]]),
    layout: z.enum(Object.keys(LAYOUTS) as [keyof typeof LAYOUTS, ...(keyof typeof LAYOUTS)[]]),
    showCountdown: z.boolean(),
    showQuotas: z.boolean(),
  })
  .refine((t) => contrast(t.background, t.ink) >= 4.5, {
    path: ["ink"],
    message: "Yazı rengi arka planda okunmuyor; daha koyu ya da daha açık bir renk seçin.",
  });

export type EventTheme = z.infer<typeof themeSchema>;

export const DEFAULT_THEME: EventTheme = {
  background: "#0B0D16",
  ink: "#F8FAFC",
  accent: "#C8FA2C",
  font: "archivo",
  layout: "map",
  showCountdown: true,
  showQuotas: true,
};
