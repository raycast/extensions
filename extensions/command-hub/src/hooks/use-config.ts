import { useCallback, useEffect, useRef, useState } from "react";
import type { Catalog } from "../domain/catalog";
import { buildDefaultConfig } from "../domain/defaults";
import type { HubConfig } from "../domain/types";
import { applyConfigMutation } from "../storage/config-mutation";
import type { ConfigMutation } from "../storage/config-mutation";
import { loadConfig, saveConfig, saveConfigIfCurrent, saveRecoveredConfig } from "../storage/config-storage";
import { showError } from "../ui/toast";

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
  const recoveryTokenRef = useRef<string | undefined>(undefined);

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
        recoveryTokenRef.current = loaded.recoveryToken;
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
      void showError("Created defaults in memory only", error);
    });
  }, [catalog, catalogReady, config, isLoading, storageError]);

  const updateConfig = useCallback(async (mutation: ConfigMutation) => {
    const current = configRef.current;
    const next = applyConfigMutation(current, mutation);
    await saveConfigIfCurrent(next, current?.updatedAt);
    configRef.current = next;
    setConfig(next);
    setStorageError(undefined);
  }, []);

  const replaceConfig = useCallback(
    async (next: HubConfig) => {
      const recoveryToken = recoveryTokenRef.current;
      if (recoveryToken !== undefined) {
        await saveRecoveredConfig(next, recoveryToken);
        recoveryTokenRef.current = undefined;
        configRef.current = next;
        setConfig(next);
        setStorageError(undefined);
      } else {
        await updateConfig(next);
      }
      setWarnings([]);
      seededRef.current = true;
    },
    [updateConfig],
  );

  const resetToDefaults = useCallback(async () => {
    const defaults = buildDefaultConfig(catalog);
    await replaceConfig(defaults);
    return defaults;
  }, [catalog, replaceConfig]);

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
