import type { AI } from "@raycast/api";
import type { ModelCost, ModelInfo, ModelVariant, ProviderInfo } from "@opencode/client";
import { OpenCodeModelsError } from "./errors.ts";
import type { CurationState } from "./storage.ts";

const LOCAL_PROVIDER_IDS = new Set([
  "ollama",
  "lmstudio",
  "osaurus",
  "mlx",
  "vllm",
  "llama-cpp",
  "jan",
  "koboldcpp",
  "localai",
]);

export interface ParsedModelRef {
  providerID: string;
  id: string;
}

export interface CatalogEntry {
  id: string;
  modelId: string;
  providerID: string;
  providerName: string;
  name: string;
  title: string;
  description: string;
  isDefault: boolean;
  isLocal: boolean;
  isProviderDisabled: boolean;
  isModelDisabled: boolean;
  isEnabledInRaycast: boolean;
  contextWindow?: number;
  maxOutputTokens?: number;
  capabilities: NonNullable<AI.RegisteredModel["capabilities"]>;
  variants: ReadonlyArray<ModelVariant>;
  cost: ReadonlyArray<ModelCost>;
  status: ModelInfo["status"];
  releasedAt: number;
  modalitiesInput: ReadonlyArray<string>;
  modalitiesOutput: ReadonlyArray<string>;
}

/**
 * Splits a registered Raycast model ID (`providerID/modelID`) into OpenCode's Model.Ref fields.
 */
export function parseModelId(registeredId: string): ParsedModelRef {
  const slashIndex = registeredId.indexOf("/");
  if (slashIndex <= 0 || slashIndex >= registeredId.length - 1) {
    throw new OpenCodeModelsError(
      "invalid_model",
      `Invalid OpenCode model identifier "${registeredId}". Expected "provider/model".`,
    );
  }
  return {
    providerID: registeredId.slice(0, slashIndex),
    id: registeredId.slice(slashIndex + 1),
  };
}

/**
 * Formats Raycast model picker titles consistently as `Model Name (Provider)`.
 */
export function formatModelTitle(modelName: string, providerName: string): string {
  return `${modelName.trim()} (${providerName.trim()})`;
}

function isLoopbackUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

/**
 * Determines whether a model is hosted locally via provider ID or loopback baseURL.
 */
export function isLocalModel(model: ModelInfo, provider?: ProviderInfo): boolean {
  if (LOCAL_PROVIDER_IDS.has(model.providerID.toLowerCase())) {
    return true;
  }
  const modelSettings = model.settings as Record<string, unknown> | undefined;
  if (modelSettings && isLoopbackUrl(modelSettings.baseURL)) {
    return true;
  }
  const providerSettings = provider?.settings as Record<string, unknown> | undefined;
  if (providerSettings && isLoopbackUrl(providerSettings.baseURL)) {
    return true;
  }
  return false;
}

function formatUsdAmount(amount: number): string {
  if (Number.isInteger(amount)) return `$${amount}`;
  const formatted = Number(amount.toFixed(4));
  return `$${formatted}`;
}

/**
 * Formats a compact Raycast model description with pricing/local/free and default state.
 */
export function formatModelDescription(model: ModelInfo, isDefault: boolean, isLocal: boolean): string {
  const primaryTier = model.cost[0];
  let base: string;
  if (primaryTier && (primaryTier.input > 0 || primaryTier.output > 0)) {
    base = `${formatUsdAmount(primaryTier.input)} in · ${formatUsdAmount(primaryTier.output)} out / 1M`;
  } else {
    base = isLocal ? "Local" : "Free";
  }
  return isDefault ? `${base} · Default` : base;
}

/**
 * Picks the default reasoning effort variant from OpenCode's configured model variants.
 */
export function pickDefaultVariant(variants: ReadonlyArray<ModelVariant>): string {
  const medium = variants.find((v) => v.id === "medium");
  if (medium) return medium.id;
  const def = variants.find((v) => v.id === "default");
  if (def) return def.id;
  return variants[0]?.id ?? "medium";
}

/**
 * Maps OpenCode Model.Info capabilities to Raycast AI.RegisteredModel capabilities.
 */
export function mapCapabilities(model: ModelInfo): NonNullable<AI.RegisteredModel["capabilities"]> {
  const capabilities: NonNullable<AI.RegisteredModel["capabilities"]> = {
    systemMessage: { supported: true },
    streaming: { supported: true },
    temperature: {
      supported: model.capabilities.temperature !== false && model.variants.length === 0,
    },
    tools: {
      supported: Boolean(model.capabilities.tools),
    },
  };

  if (model.capabilities.input.includes("image")) {
    capabilities.vision = {
      mediaTypes:
        model.providerID === "xai"
          ? ["image/png", "image/jpeg", "image/webp"]
          : ["image/png", "image/jpeg", "image/webp", "image/gif"],
    };
  }

  if (model.variants.length > 0) {
    capabilities.reasoningEffort = {
      supported: true,
      options: model.variants.map((v) => v.id),
      default: pickDefaultVariant(model.variants),
    };
  }

  return capabilities;
}

/**
 * Combines OpenCode models, providers, default model, and local curation into sorted catalog entries.
 */
export function buildCatalogEntries(
  models: ReadonlyArray<ModelInfo>,
  providers: ReadonlyArray<ProviderInfo>,
  defaultModel?: ParsedModelRef,
  curation: CurationState = { disabledProviders: [], disabledModels: [] },
): CatalogEntry[] {
  const providerById = new Map<string, ProviderInfo>();
  for (const p of providers) {
    providerById.set(p.id, p);
  }
  const disabledProviders = new Set(curation.disabledProviders);
  const disabledModels = new Set(curation.disabledModels);

  const entries: CatalogEntry[] = [];
  for (const model of models) {
    if (!model.enabled) continue;
    if (model.status === "deprecated") continue;
    if (model.type && model.type !== "chat") continue;

    const id = `${model.providerID}/${model.id}`;
    const provider = providerById.get(model.providerID);
    const providerName = provider?.name?.trim() || model.providerID;
    const isDefault = Boolean(
      defaultModel && defaultModel.providerID === model.providerID && defaultModel.id === model.id,
    );
    const isLocal = isLocalModel(model, provider);
    const isProviderDisabled = disabledProviders.has(model.providerID);
    const isModelDisabled = disabledModels.has(id);

    entries.push({
      id,
      modelId: model.id,
      providerID: model.providerID,
      providerName,
      name: model.name,
      title: formatModelTitle(model.name, providerName),
      description: formatModelDescription(model, isDefault, isLocal),
      isDefault,
      isLocal,
      isProviderDisabled,
      isModelDisabled,
      isEnabledInRaycast: !isProviderDisabled && !isModelDisabled,
      contextWindow: model.limit.context > 0 ? model.limit.context : undefined,
      maxOutputTokens: model.limit.output > 0 ? model.limit.output : undefined,
      capabilities: mapCapabilities(model),
      variants: model.variants,
      cost: model.cost,
      status: model.status,
      releasedAt: model.time?.released ?? 0,
      modalitiesInput: model.capabilities.input,
      modalitiesOutput: model.capabilities.output,
    });
  }

  entries.sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (b.releasedAt !== a.releasedAt) return b.releasedAt - a.releasedAt;
    return a.title.localeCompare(b.title);
  });

  return entries;
}

/**
 * Converts enabled catalog entries into Raycast AI.RegisteredModel payloads.
 */
export function buildRegisteredModels(
  entries: ReadonlyArray<CatalogEntry>,
  icon?: AI.RegisteredModel["icon"],
): AI.RegisteredModel[] {
  return entries
    .filter((entry) => entry.isEnabledInRaycast)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      icon,
      description: entry.description,
      isLocal: entry.isLocal,
      contextWindow: entry.contextWindow,
      capabilities: entry.capabilities,
    }));
}
