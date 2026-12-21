import { Cache } from "@raycast/api";

/** Data that no longer changes, such as final box scores, kept so it isn't downloaded again. Raycast drops the oldest entries when it fills up. */
const cache = new Cache({ namespace: "finished-v1" });

export function getSaved<T>(key: string): T | undefined {
  const raw = cache.get(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    cache.remove(key);
    return undefined;
  }
}

export function setSaved(key: string, value: unknown) {
  cache.set(key, JSON.stringify(value));
}

export function forgetSaved(key: string) {
  cache.remove(key);
}
