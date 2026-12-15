import { isMap, isScalar, isSeq } from "yaml";
import type { Document, YAMLMap } from "yaml";
import { slugify } from "./providers-identity";

/** YAMLMap keys can be Scalar nodes (parsed from disk) or plain strings (created via set()). */
function getAliasFromKey(key: unknown): string | undefined {
  if (typeof key === "string") {
    return key;
  }
  if (isScalar(key) && typeof key.value === "string") {
    return key.value;
  }
  return undefined;
}

function getApiKeyAliases(provider: YAMLMap): string[] {
  const raw = provider.get("api_keys");
  if (!isMap(raw)) {
    return [];
  }
  return raw.items.map((pair) => getAliasFromKey(pair.key)).filter((key): key is string => !!key && key.length > 0);
}

function isEmptyApiKeyValue(value: unknown): boolean {
  if (typeof value === "string") {
    return value.length === 0;
  }
  return isScalar(value) && (value.value === "" || value.value === null);
}

function getAliasValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  return isScalar(value) && typeof value.value === "string" ? value.value : undefined;
}

export function getApiKeyValue(provider: YAMLMap, alias: string): string | undefined {
  const raw = provider.get("api_keys");
  if (!isMap(raw)) {
    return undefined;
  }
  const pair = raw.items.find((item) => getAliasFromKey(item.key) === alias);
  if (!pair || isEmptyApiKeyValue(pair.value)) {
    return undefined;
  }
  return getAliasValue(pair.value);
}

export function hasApiKeyValue(provider: YAMLMap, alias: string): boolean {
  return getApiKeyValue(provider, alias) !== undefined;
}

export function createDedicatedAlias(
  document: Document.Parsed,
  provider: YAMLMap,
  modelId: string,
  value = "",
): string {
  const base = `model-${slugify(modelId, "key")}`;
  const aliases = getApiKeyAliases(provider);
  let alias = base;
  let suffix = 2;
  while (aliases.includes(alias)) {
    alias = `${base}-${suffix}`;
    suffix += 1;
  }
  const existing = provider.get("api_keys");
  if (isMap(existing)) {
    existing.set(alias, value);
  } else {
    provider.set("api_keys", document.createNode({ [alias]: value }));
  }
  return alias;
}

/**
 * Remove orphaned `model-*` aliases that no model references anymore.
 * Only dedicated aliases are pruned; user-defined/shared aliases are left intact.
 */
export function pruneUnusedDedicatedAliases(provider: YAMLMap): void {
  const apiKeys = provider.get("api_keys");
  if (!isMap(apiKeys)) {
    return;
  }

  const models = provider.get("models");
  const referenced = new Set<string>();
  if (isSeq(models)) {
    for (const item of models.items) {
      if (!isMap(item)) {
        continue;
      }
      const providerValue = item.get("provider");
      // YAMLMap.get() returns plain JS values for nested mappings; also accept Scalar nodes.
      const alias =
        typeof providerValue === "string"
          ? providerValue
          : isScalar(providerValue)
            ? String(providerValue.value)
            : undefined;
      if (alias) {
        referenced.add(alias);
      }
    }
  }

  const orphanAliases = apiKeys.items
    .map((pair) => getAliasFromKey(pair.key))
    .filter((alias): alias is string => !!alias && alias.startsWith("model-") && !referenced.has(alias));

  for (const alias of orphanAliases) {
    apiKeys.delete(alias);
  }
}
