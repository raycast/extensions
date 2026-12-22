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

/** Raw stored value for an alias, including empty strings (does not treat empty as missing). */
function getApiKeyValueRaw(apiKeys: unknown, alias: string): unknown {
  if (!isMap(apiKeys)) {
    return undefined;
  }
  const pair = apiKeys.items.find((item) => getAliasFromKey(item.key) === alias);
  if (!pair) {
    return undefined;
  }
  return isScalar(pair.value) ? pair.value.value : pair.value;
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
 * Resolve the alias a model actually uses at runtime, matching parseProviders:
 * an explicit `provider` alias wins if present in api_keys (even when its value
 * is empty), otherwise the model falls back to the first non-empty key.
 */
export function getEffectiveAlias(provider: YAMLMap, model: YAMLMap): string | undefined {
  const apiKeys = provider.get("api_keys");
  if (!isMap(apiKeys)) {
    return undefined;
  }

  const providerValue = model.get("provider");
  const explicit =
    typeof providerValue === "string"
      ? providerValue
      : isScalar(providerValue) && typeof providerValue.value === "string"
        ? providerValue.value
        : undefined;
  // Match parseProviders: an explicit alias only resolves when its stored value
  // is a string (empty string included). Non-string values fall through to fallback.
  if (explicit && typeof getApiKeyValueRaw(apiKeys, explicit) === "string") {
    return explicit;
  }

  // Match parseProviders' firstApiKeyEntry: only a non-empty *string* counts as a
  // fallback. A non-string value (e.g. 123) must not be treated as usable, or
  // pruneUnusedDedicatedAliases could delete the key actually in use.
  const firstNonEmpty = apiKeys.items.find((pair) => {
    const value = isScalar(pair.value) ? pair.value.value : pair.value;
    return typeof value === "string" && value.length > 0;
  });
  return firstNonEmpty ? getAliasFromKey(firstNonEmpty.key) : undefined;
}

/**
 * Remove orphaned `model-*` aliases that no model references anymore.
 * Only dedicated aliases are pruned; user-defined/shared aliases are left intact.
 * Fallback users (models without an explicit provider) count as referencing the
 * alias they inherit, so their key is never pruned out from under them.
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
      const alias = getEffectiveAlias(provider, item);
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
