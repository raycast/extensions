import { launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { scopePrefix } from "../lib/cache";
import {
  getDefaultMenuBarConfig,
  MenuBarConfig,
  normalizeMenuBarConfig,
} from "../lib/menu-bar-config";
import { connectionSetting } from "./connectionSetting";

const menuBarSetting = (scope?: string) =>
  connectionSetting("menu-bar-config-v1", scope);

function parseConfig(raw: string | undefined): MenuBarConfig {
  if (!raw) return getDefaultMenuBarConfig();
  try {
    return normalizeMenuBarConfig(JSON.parse(raw) as Partial<MenuBarConfig>);
  } catch {
    return getDefaultMenuBarConfig();
  }
}

export function readCachedMenuBarConfig(scope?: string): MenuBarConfig {
  return parseConfig(menuBarSetting(scope).read());
}

export async function loadMenuBarConfig(
  scope?: string,
): Promise<MenuBarConfig> {
  return parseConfig(await menuBarSetting(scope).load());
}

export function saveMenuBarConfig(config: MenuBarConfig, scope?: string) {
  return menuBarSetting(scope).save(JSON.stringify(config));
}

export function useMenuBarConfig() {
  const scope = scopePrefix();
  const cachedConfig = useMemo(() => readCachedMenuBarConfig(scope), [scope]);
  const { data, mutate, isLoading } = usePromise(
    async (key: string) => ({
      scope: key,
      config: await loadMenuBarConfig(key),
    }),
    [scope],
  );
  // A previous render's custom query must never be sent to a new server.
  const config = data?.scope === scope ? data.config : cachedConfig;

  const updateConfig = useCallback(
    async (next: MenuBarConfig) => {
      await mutate(saveMenuBarConfig(next, scope), {
        optimisticUpdate: () => ({ scope, config: next }),
        rollbackOnError: true,
        shouldRevalidateAfter: false,
      });
    },
    [mutate, scope],
  );

  return { config, updateConfig, isLoading };
}

export function triggerMenuBarRefresh(): void {
  if (process.platform !== "darwin") return;
  void launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(
    () => {},
  );
}
