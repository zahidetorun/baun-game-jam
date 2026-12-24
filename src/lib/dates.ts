// Türkiye 2016'dan beri yıl boyu UTC+3 kullanır; sunucunun saat diliminden bağımsız çalışırız.
const OFFSET = "+03:00";
const TZ = "Europe/Istanbul";

/** <input type="datetime-local"> değerini Türkiye saati olarak yorumlar. */
export function parseLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${OFFSET}`);
  // "31 Şubat" gibi taşan tarihleri reddet.
  return !Number.isNaN(date.getTime()) && toLocalInput(date) === value ? date : null;
}

export function toLocalInput(date: Date | null): string {
  return date ? new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 16) : "";
}

export const formatDate = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }).format(d);
export const formatDateTime = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(d);
export const formatTime = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);
export const formatDay = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(d);
/** Türkiye takvimine göre YYYY-AA-GG. */
export const dayKey = (d: Date) => toLocalInput(d).slice(0, 10);
export const isoFromLocal = (v: string) => (v ? (parseLocal(v)?.toISOString() ?? "gecersiz") : null);
export const formatSize = (bytes: number) =>
  bytes >= 1048576
    ? `${(bytes / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
