import { isMap, isSeq } from "yaml";
import type { YAMLMap, YAMLSeq } from "yaml";
import { normalizeBaseUrl } from "./providers";

export function findProviderByBaseUrl(providers: YAMLSeq, baseUrl: string): { id: string; node: YAMLMap } | undefined {
  for (const item of providers.items) {
    if (!isMap(item)) {
      continue;
    }
    const raw = item.get("base_url");
    if (typeof raw !== "string" || !raw.trim()) {
      continue;
    }
    if (normalizeBaseUrl(raw) !== baseUrl) {
      continue;
    }
    const idValue = item.get("id");
    const id = typeof idValue === "string" && idValue.trim() ? idValue.trim() : "";
    if (id) {
      return { id, node: item };
    }
  }
  return undefined;
}

/** Compare a YAML node id to a catalog id, both of which may differ by surrounding whitespace. */
export function nodeIdEquals(item: unknown, id: string): boolean {
  if (!isMap(item)) {
    return false;
  }
  const raw = item.get("id");
  const value = typeof raw === "string" ? raw : undefined;
  return value?.trim() === id;
}

export function findProviderIndex(providers: YAMLSeq, providerId: string): number {
  return providers.items.findIndex((item) => nodeIdEquals(item, providerId));
}

export function findProviderNode(providers: YAMLSeq, providerId: string): YAMLMap | undefined {
  const index = findProviderIndex(providers, providerId);
  const item = index >= 0 ? providers.items[index] : undefined;
  return isMap(item) ? item : undefined;
}

export function uniqueProviderId(providers: YAMLSeq, baseId: string): string {
  let id = baseId;
  let suffix = 2;
  while (findProviderIndex(providers, id) >= 0) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }
  return id;
}

/** Find a provider by id, throwing the same errors used across CRUD operations. */
export function requireProvider(providers: YAMLSeq, providerId: string): { node: YAMLMap; index: number } {
  const index = findProviderIndex(providers, providerId);
  if (index < 0) {
    throw new Error(`Provider "${providerId}" not found`);
  }
  const node = providers.items[index];
  if (!isMap(node)) {
    throw new Error(`Provider "${providerId}" has an invalid format`);
  }
  return { node, index };
}

/** Get a provider's models array, throwing if absent or malformed. */
export function requireModels(provider: YAMLMap, providerId: string): YAMLSeq {
  const models = provider.get("models");
  if (!isSeq(models)) {
    throw new Error(`Provider "${providerId}" has models that are not an array`);
  }
  return models;
}

/** Find a model by id within a provider, throwing if missing. */
export function requireModel(models: YAMLSeq, modelId: string, providerId: string): { node: unknown; index: number } {
  const index = models.items.findIndex((item) => nodeIdEquals(item, modelId));
  if (index < 0) {
    throw new Error(`Model "${modelId}" not found in provider "${providerId}"`);
  }
  return { node: models.items[index], index };
}
