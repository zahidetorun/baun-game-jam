export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
/** Adres çubuğundan yalnızca beklenen, tek değerli anahtarları alır. */
export async function pick<K extends string>(params: SearchParams, ...keys: K[]) {
  const raw = await params;
  return Object.fromEntries(
    keys.flatMap((k) => (typeof raw[k] === "string" && raw[k] ? [[k, (raw[k] as string).slice(0, 100)]] : [])),
  ) as Partial<Record<K, string>>;
}
