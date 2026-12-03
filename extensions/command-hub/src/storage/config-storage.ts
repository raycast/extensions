import { LocalStorage } from "@raycast/api";
import { parseConfigJson, serializeConfig } from "../domain/schema";
import type { HubConfig } from "../domain/types";

export const CONFIG_STORAGE_KEY = "command-hub.config";

export class ConfigConflictError extends Error {
  override name = "ConfigConflictError";
}

let writeQueue: Promise<void> = Promise.resolve();

export interface LoadedConfig {
  status: "ok" | "missing" | "error";
  config?: HubConfig;
  error?: string;
  warnings: string[];
}

export async function loadConfig(): Promise<LoadedConfig> {
  let raw: string | undefined;
  try {
    raw = await LocalStorage.getItem<string>(CONFIG_STORAGE_KEY);
  } catch (error) {
    return {
      status: "error",
      error: `Local storage could not be read: ${error instanceof Error ? error.message : String(error)}`,
      warnings: [],
    };
  }

  if (!raw) return { status: "missing", warnings: [] };
  const parsed = parseConfigJson(raw);
  if (!parsed.ok) {
    return {
      status: "error",
      error: parsed.error,
      warnings: parsed.warnings,
    };
  }
  return { status: "ok", config: parsed.config, warnings: parsed.warnings };
}

export async function saveConfig(config: HubConfig): Promise<void> {
  if (config.sections.length > 100 || config.items.length > 5_000) {
    throw new Error("The configuration exceeds the supported section or item limit.");
  }
  const serialized = serializeConfig(config);
  if (new TextEncoder().encode(serialized).byteLength > 1_000_000) {
    throw new Error("The configuration is too large to save. Remove some items or shorten their descriptions.");
  }
  await LocalStorage.setItem(CONFIG_STORAGE_KEY, serialized);
}

/**
 * Prevents an instance from overwriting a configuration it did not read.
 * LocalStorage has no compare-and-swap primitive, so this is conflict
 * detection, not an atomic cross-process transaction.
 */
export async function saveConfigIfCurrent(config: HubConfig, expectedUpdatedAt?: string): Promise<void> {
  const operation = writeQueue.then(async () => {
    const current = await loadConfig();
    if (expectedUpdatedAt && current.status === "ok" && current.config?.updatedAt !== expectedUpdatedAt) {
      throw new ConfigConflictError("Command Hub changed in another window. Reload before saving your change.");
    }
    if (expectedUpdatedAt && current.status === "error") {
      throw new ConfigConflictError("Command Hub storage changed and is no longer readable. Reload before saving.");
    }
    await saveConfig(config);
  });
  writeQueue = operation.catch(() => undefined);
  return operation;
}

export async function clearConfig(): Promise<void> {
  await LocalStorage.removeItem(CONFIG_STORAGE_KEY);
}
