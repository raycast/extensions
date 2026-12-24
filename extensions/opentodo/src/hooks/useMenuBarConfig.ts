import { Cache, LocalStorage, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import {
  getDefaultMenuBarConfig,
  MenuBarConfig,
  normalizeMenuBarConfig,
} from "../lib/menu-bar-config";

const STORAGE_KEY = "opentodo:menu-bar-config-v1";
const CACHE_KEY = "menu-bar-config-v1";
const cache = new Cache({ namespace: "opentodo-v2" });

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
  const cachedConfig = useMemo(() => readCachedMenuBarConfig(), []);
  const { data, mutate } = usePromise(loadMenuBarConfig, []);
  const config = data ?? cachedConfig;

  const updateConfig = useCallback(
    async (next: MenuBarConfig) => {
      await mutate(saveMenuBarConfig(next), {
        optimisticUpdate: () => next,
        shouldRevalidateAfter: false,
      });
    },
    [mutate],
  );

  return { config, updateConfig };
}

export function triggerMenuBarRefresh(): void {
  if (process.platform !== "darwin") return;
  void launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(
    () => {},
  );
}
