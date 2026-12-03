import { useCallback, useEffect, useRef, useState } from "react";
import { showToast, Toast } from "@raycast/api";
import type { Catalog } from "../domain/catalog";
import { buildDefaultConfig } from "../domain/defaults";
import type { HubConfig } from "../domain/types";
import { ConfigConflictError, loadConfig, saveConfig, saveConfigIfCurrent } from "../storage/config-storage";

export interface UseCommandHubConfigResult {
  config?: HubConfig;
  isLoading: boolean;
  storageError?: string;
  warnings: string[];
  updateConfig: (next: ConfigMutation) => Promise<void>;
  resetToDefaults: () => Promise<HubConfig>;
  replaceConfig: (next: HubConfig) => Promise<void>;
}

interface UseCommandHubConfigOptions {
  catalog: Catalog;
  catalogReady: boolean;
}

export function useCommandHubConfig({ catalog, catalogReady }: UseCommandHubConfigOptions): UseCommandHubConfigResult {
  const [config, setConfig] = useState<HubConfig>();
  const [storageError, setStorageError] = useState<string>();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const seededRef = useRef(false);
  const configRef = useRef<HubConfig | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadConfig();
      if (cancelled) return;
      if (loaded.status === "ok" && loaded.config) {
        configRef.current = loaded.config;
        setConfig(loaded.config);
        setWarnings(loaded.warnings);
      } else if (loaded.status === "error") {
        setStorageError(loaded.error ?? "The stored configuration is invalid.");
        setWarnings(loaded.warnings);
      }
      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isLoading || config || storageError || !catalogReady || seededRef.current) return;
    seededRef.current = true;
    const defaults = buildDefaultConfig(catalog);
    configRef.current = defaults;
    setConfig(defaults);
    void saveConfig(defaults).catch((error: unknown) => {
      void showToast({
        style: Toast.Style.Failure,
        title: "Created defaults in memory only",
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }, [catalog, catalogReady, config, isLoading, storageError]);

  const updateConfig = useCallback(async (mutation: ConfigMutation) => {
    const current = configRef.current;
    if (!current) throw new Error("The configuration is not loaded.");
    const next = typeof mutation === "function" ? mutation(current) : mutation;
    try {
      await saveConfigIfCurrent(next, configRef.current?.updatedAt);
      configRef.current = next;
      setConfig(next);
      setStorageError(undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await showToast({
        style: Toast.Style.Failure,
        title: error instanceof ConfigConflictError ? "Command Hub changed elsewhere" : "Could not save Command Hub",
        message,
      });
      throw error;
    }
  }, []);

  const replaceConfig = useCallback(
    async (next: HubConfig) => {
      await updateConfig(next);
      setWarnings([]);
      seededRef.current = true;
    },
    [updateConfig],
  );

  const resetToDefaults = useCallback(async () => {
    const defaults = buildDefaultConfig(catalog);
    await updateConfig(defaults);
    setWarnings([]);
    seededRef.current = true;
    return defaults;
  }, [catalog, updateConfig]);

  return {
    config,
    isLoading: isLoading || (!config && !storageError && !catalogReady),
    storageError,
    warnings,
    updateConfig,
    resetToDefaults,
    replaceConfig,
  };
}
export type ConfigMutation = HubConfig | ((current: HubConfig) => HubConfig);

