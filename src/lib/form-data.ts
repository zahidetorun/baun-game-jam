type Nested = { [key: string]: string | Nested };

/** "scores.abc" gibi adları iç içe nesneye çevirir. Dosyalar atlanır. */
export function nest(data: FormData): Nested {
  const root: Nested = Object.create(null);
  for (const [name, value] of data) {
    const path = name.split(".");
    if (typeof value !== "string" || path.some((p) => p === "__proto__" || p === "constructor" || p === "prototype"))
      continue;
    let target = root;
    for (const key of path.slice(0, -1)) {
      const next = target[key];
      target = typeof next === "object" ? next : (target[key] = Object.create(null) as Nested);
    }
    target[path.at(-1)!] = value;
  }
  return root;
}
export const rows = (value: unknown): Record<string, string>[] =>
  value && typeof value === "object"
    ? Object.keys(value)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => (value as Record<string, Record<string, string>>)[k]!)
    : [];
