import { Color, LocalStorage, environment, getPreferenceValues, type Image } from "@raycast/api";
import type { OpenCodePreferences } from "./service.ts";
import type { StorageAdapter } from "./storage.ts";

export const MODEL_ICON: Image.ImageLike = {
  source: "model-icon.svg",
  tintColor: Color.PrimaryText,
};

/**
 * Adapts Raycast LocalStorage to the pure StorageAdapter interface used by core modules.
 */
export function createRaycastStorage(): StorageAdapter {
  return {
    getItem<T extends string>(key: string): Promise<T | undefined> {
      return LocalStorage.getItem<T>(key);
    },
    setItem(key: string, value: string): Promise<void> {
      return LocalStorage.setItem(key, value);
    },
    removeItem(key: string): Promise<void> {
      return LocalStorage.removeItem(key);
    },
    allItems(): Promise<Record<string, unknown>> {
      return LocalStorage.allItems();
    },
  };
}

/**
 * Reads extension preferences from Raycast runtime.
 */
export function readPreferences(): OpenCodePreferences {
  const raw = getPreferenceValues<Preferences>();
  return {
    opencodePath: raw.opencodePath?.trim() || undefined,
    serverUrl: raw.serverUrl?.trim() || undefined,
    serverPassword: raw.serverPassword || undefined,
    autoStartService: raw.autoStartService ?? true,
  };
}

/**
 * Returns the persistent support directory allocated to the Raycast extension.
 */
export function getSupportPath(): string {
  return environment.supportPath;
}
