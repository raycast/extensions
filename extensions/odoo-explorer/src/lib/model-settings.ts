import { ALL_MODEL_CONFIGS } from "../models/registry";
import { KeyValueStore } from "./storage";
import { ModelConfig } from "./types";

export const MODEL_SETTINGS_KEY = "odoo.modelSettings.v1";

/** Default priority order comes from the model registry. */
export const DEFAULT_MODEL_ORDER = ALL_MODEL_CONFIGS.map((config) => config.model);

/** The five most important models enabled on first run, in display order. */
export const DEFAULT_ENABLED_MODELS = DEFAULT_MODEL_ORDER.slice(0, 5);

export interface ModelSettings {
  enabled: string[];
  lastUsedModel?: string;
}

export function isKnownModel(model: string): boolean {
  return DEFAULT_MODEL_ORDER.includes(model);
}

export function defaultModelSettings(): ModelSettings {
  return { enabled: [...DEFAULT_ENABLED_MODELS] };
}

export function sanitizeModelSettings(raw: unknown): ModelSettings {
  if (typeof raw !== "object" || raw === null) {
    return defaultModelSettings();
  }
  const candidate = raw as { enabled?: unknown; lastUsedModel?: unknown };
  const enabled: string[] = [];
  if (Array.isArray(candidate.enabled)) {
    for (const item of candidate.enabled) {
      if (typeof item === "string" && isKnownModel(item) && !enabled.includes(item)) {
        enabled.push(item);
      }
    }
  }
  if (enabled.length === 0) {
    enabled.push(...DEFAULT_ENABLED_MODELS);
  }
  const lastUsedModel =
    typeof candidate.lastUsedModel === "string" && isKnownModel(candidate.lastUsedModel)
      ? candidate.lastUsedModel
      : undefined;
  return lastUsedModel ? { enabled, lastUsedModel } : { enabled };
}

export async function loadModelSettings(store: KeyValueStore): Promise<ModelSettings> {
  const raw = await store.getItem(MODEL_SETTINGS_KEY);
  if (!raw) {
    return defaultModelSettings();
  }
  try {
    return sanitizeModelSettings(JSON.parse(raw));
  } catch {
    return defaultModelSettings();
  }
}

export async function saveModelSettings(store: KeyValueStore, settings: ModelSettings): Promise<ModelSettings> {
  const sanitized = sanitizeModelSettings(settings);
  await store.setItem(MODEL_SETTINGS_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export function resolveEnabledModels(
  settings: ModelSettings,
  configs: ModelConfig[] = ALL_MODEL_CONFIGS,
): ModelConfig[] {
  const byModel = new Map(configs.map((config) => [config.model, config]));
  const resolved = settings.enabled
    .map((model) => byModel.get(model))
    .filter((config): config is ModelConfig => Boolean(config));
  if (resolved.length > 0) {
    return resolved;
  }
  return DEFAULT_ENABLED_MODELS.map((model) => byModel.get(model)).filter((config): config is ModelConfig =>
    Boolean(config),
  );
}

export function toggleModel(settings: ModelSettings, model: string): ModelSettings {
  if (!isKnownModel(model)) {
    throw new Error(`Unknown model: ${model}`);
  }
  const enabled = [...settings.enabled];
  const index = enabled.indexOf(model);
  if (index >= 0) {
    if (enabled.length <= 1) {
      throw new Error("At least one model must stay enabled");
    }
    enabled.splice(index, 1);
  } else {
    enabled.push(model);
  }
  return { ...settings, enabled };
}

export function moveModel(settings: ModelSettings, model: string, direction: "up" | "down"): ModelSettings {
  const enabled = [...settings.enabled];
  const index = enabled.indexOf(model);
  if (index < 0) {
    return settings;
  }
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= enabled.length) {
    return settings;
  }
  [enabled[index], enabled[target]] = [enabled[target], enabled[index]];
  return { ...settings, enabled };
}

export function setLastUsedModel(settings: ModelSettings, model: string): ModelSettings {
  if (!isKnownModel(model)) {
    return settings;
  }
  return { ...settings, lastUsedModel: model };
}
