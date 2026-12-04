import { Cache } from "@raycast/api";

const cache = new Cache();

const CACHE_KEYS = {
  installed: "choco:installed:v1",
  outdated: "choco:outdated:v1",
  sources: "choco:sources:v1",
} as const;

export function invalidatePackageCaches(): void {
  cache.remove(CACHE_KEYS.installed);
  cache.remove(CACHE_KEYS.outdated);
}

export function invalidateSourceCache(): void {
  cache.remove(CACHE_KEYS.sources);
}

export { CACHE_KEYS };
