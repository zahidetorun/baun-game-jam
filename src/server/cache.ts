import "server-only";

const store = new Map<string, { until: number; value: Promise<unknown> }>();
/**
 * Herkese açık, kişiye özel olmayan verinin kısa ömürlü süreç içi önbelleği. Aynı anda gelen istekler tek sorguyu paylaşır.
 * Panelde yapılan her değişiklik önbelleği boşaltır (act); işçinin değişiklikleri en geç süre dolunca görünür.
 */
export function cached<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
  const value = load();
  store.set(key, { until: Date.now() + seconds * 1000, value });
  value.catch(() => store.delete(key));
  if (store.size > 200) store.delete(store.keys().next().value!);
  return value;
}
export const clearCache = () => store.clear();
