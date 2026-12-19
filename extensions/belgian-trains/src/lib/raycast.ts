import { Cache, getPreferenceValues, LocalStorage } from "@raycast/api";
import { createApi } from "./api";
import type { AsyncStore } from "./favorites";
import type { Language } from "./types";

export const cache = new Cache();

// The cooldown is persisted so every command respects a 429 received by another one.
export const api = createApi({
  cooldown: {
    get: () => Number(cache.get("rate-limit-until") ?? 0),
    set: (until) => cache.set("rate-limit-until", String(until)),
  },
});

export const favoritesStore: AsyncStore = {
  getItem: (key) => LocalStorage.getItem<string>(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
};

export function language(): Language {
  return getPreferenceValues<Preferences>().language ?? "en";
}

export function homeStationInput(): string {
  return getPreferenceValues<Preferences>().homeStation?.trim() ?? "";
}
