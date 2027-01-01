import { LocalStorage } from "@raycast/api";
import { scopePrefix, settingCache, type SettingName } from "../lib/cache";

// Capture the connection before awaiting storage, including on cold starts.
export function connectionSetting(name: SettingName, scope = scopePrefix()) {
  const cache = settingCache(name, scope);
  return {
    read: cache.read,
    async load() {
      const before = cache.read();
      const stored = await LocalStorage.getItem<string>(cache.key);
      const current = cache.read();
      if (current !== before) return current;
      if (stored !== undefined) cache.write(stored);
      return stored ?? current;
    },
    async save(value: string | undefined) {
      if (value === undefined) await LocalStorage.removeItem(cache.key);
      else await LocalStorage.setItem(cache.key, value);
      cache.write(value);
    },
  };
}
