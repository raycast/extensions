import { Cache, LocalStorage } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  getDefaultMenuBarConfig,
  MenuBarConfig,
  normalizeMenuBarConfig,
} from "../lib/menu-bar-config";

const STORAGE_KEY = "opentodo:menu-bar-config-v1";
const CACHE_KEY = "menu-bar-config-v1";
const cache = new Cache({ namespace: "opentodo-v1" });

export function readCachedMenuBarConfig(): MenuBarConfig {
  const raw = cache.get(CACHE_KEY);
  if (!raw) return getDefaultMenuBarConfig();
  try {
    return normalizeMenuBarConfig(JSON.parse(raw) as Partial<MenuBarConfig>);
  } catch {
    return getDefaultMenuBarConfig();
  }
}

export async function loadMenuBarConfig(): Promise<MenuBarConfig> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (raw) {
    try {
      const normalized = normalizeMenuBarConfig(
        JSON.parse(raw) as Partial<MenuBarConfig>,
      );
      cache.set(CACHE_KEY, JSON.stringify(normalized));
      return normalized;
    } catch {
      return getDefaultMenuBarConfig();
    }
  }
  return readCachedMenuBarConfig();
}

export async function saveMenuBarConfig(config: MenuBarConfig): Promise<void> {
  const serialized = JSON.stringify(config);
  cache.set(CACHE_KEY, serialized);
  await LocalStorage.setItem(STORAGE_KEY, serialized);
}

export function useMenuBarConfig() {
  const [config, setConfig] = useState<MenuBarConfig>(() =>
    readCachedMenuBarConfig(),
  );

  useEffect(() => {
    let cancelled = false;
    loadMenuBarConfig().then((loaded) => {
      if (!cancelled) setConfig(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateConfig = useCallback(async (next: MenuBarConfig) => {
    setConfig(next);
    await saveMenuBarConfig(next);
  }, []);

  return { config, updateConfig };
}
