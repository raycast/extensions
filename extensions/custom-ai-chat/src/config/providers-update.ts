import { isMap, isSeq } from "yaml";
import type { YAMLMap } from "yaml";
import { getProvidersPath } from "./providers";
import {
  createDedicatedAlias,
  getApiKeyValue,
  hasApiKeyValue,
  pruneUnusedDedicatedAliases,
} from "./providers-api-keys";
import { deriveProviderIdentity } from "./providers-identity";
import { normalizeInput } from "./providers-input";
import { loadConfig, writeConfig } from "./providers-io";
import { findProviderByBaseUrl, findProviderIndex, uniqueProviderId } from "./providers-lookup";
import type { AddModelInput, UpdateModelResult, UpdateModelTarget } from "./providers-writer-types";

export async function updateModelInProvidersYaml(
  input: AddModelInput,
  target: UpdateModelTarget,
  filePath: string = getProvidersPath(),
): Promise<UpdateModelResult> {
  const normalized = normalizeInput(input);
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  const sourceIndex = findProviderIndex(providers, target.providerId);
  if (sourceIndex < 0) {
    throw new Error(`Provider "${target.providerId}" not found`);
  }
  const sourceItem = providers.items[sourceIndex];
  if (!isMap(sourceItem)) {
    throw new Error(`Provider "${target.providerId}" has an invalid format`);
  }

  const sourceModels = sourceItem.get("models");
  if (!isSeq(sourceModels)) {
    throw new Error(`Provider "${target.providerId}" has models that are not an array`);
  }
  const modelIndex = sourceModels.items.findIndex((item) => isMap(item) && item.get("id") === target.modelId);
  if (modelIndex < 0) {
    throw new Error(`Model "${target.modelId}" not found in provider "${target.providerId}"`);
  }
  const modelNode = sourceModels.items[modelIndex];
  if (!isMap(modelNode)) {
    throw new Error(`Model "${target.modelId}" has an invalid format`);
  }

  const matched = findProviderByBaseUrl(providers, normalized.baseUrl);
  let destItem: YAMLMap;
  let destProviderId: string;

  if (matched && matched.id === target.providerId) {
    destItem = sourceItem;
    destProviderId = matched.id;
  } else if (matched) {
    destItem = matched.node;
    destProviderId = matched.id;
  } else {
    const identity = deriveProviderIdentity(normalized.baseUrl);
    destProviderId = uniqueProviderId(providers, identity.id);
    const providerData: Record<string, unknown> = {
      id: destProviderId,
      name: identity.name,
      base_url: normalized.baseUrl,
    };
    providerData.models = [];

    providers.add(document.createNode(providerData));
    const added = providers.items[providers.items.length - 1];
    if (!isMap(added)) {
      throw new Error("Failed to create provider");
    }
    destItem = added;
  }

  let destModels = destItem.get("models");
  if (destModels === null || destModels === undefined) {
    const sequence = document.createNode([]);
    destItem.set("models", sequence);
    destModels = sequence;
  }
  if (!isSeq(destModels)) {
    throw new Error(`Provider "${destProviderId}" has models that are not an array`);
  }

  const sameProvider = destItem === sourceItem;
  const conflict = destModels.items.some(
    (item, index) => isMap(item) && item.get("id") === normalized.modelId && !(sameProvider && index === modelIndex),
  );
  if (conflict) {
    throw new Error(`Model "${normalized.modelId}" already exists in provider "${destProviderId}"`);
  }

  const currentName = modelNode.get("name");
  const wasDefaultName = typeof currentName !== "string" || currentName === target.modelId;
  modelNode.set("id", normalized.modelId);
  if (wasDefaultName) {
    modelNode.set("name", normalized.modelId);
  }

  // Resolve the key value for this model first.
  let keyValue: string | undefined;
  if (normalized.sourceAlias) {
    keyValue = getApiKeyValue(destItem, normalized.sourceAlias) ?? "";
  } else if (normalized.apiKey) {
    keyValue = normalized.apiKey;
  } else if (normalized.clearApiKey || !sameProvider) {
    keyValue = "";
  }

  // Every key change writes to a dedicated alias so no other model's key is affected.
  if (keyValue !== undefined) {
    modelNode.set("provider", createDedicatedAlias(document, destItem, normalized.modelId, keyValue));
  }

  // Apply the same value to every other model in this group that already has a key.
  // Models without a key entry are left alone (no key is created for them).
  if (normalized.applyToAll && keyValue !== undefined) {
    const apiKeys = destItem.get("api_keys");
    if (isMap(apiKeys)) {
      for (const item of destModels.items) {
        if (!isMap(item) || item === modelNode) {
          continue;
        }
        const aliasValue = item.get("provider");
        const alias = typeof aliasValue === "string" ? aliasValue : undefined;
        if (alias && apiKeys.has(alias)) {
          // Setting a key: only update aliases that already hold a key (skip intentionally keyless models).
          // Clearing keys: apply to all aliases (empty ones are a no-op).
          if (keyValue === "" || hasApiKeyValue(destItem, alias)) {
            apiKeys.set(alias, keyValue);
          }
        }
      }
    }
  }

  if (!sameProvider) {
    sourceModels.delete(modelIndex);
    destModels.add(modelNode);

    if (sourceModels.items.length === 0) {
      providers.delete(sourceIndex);
    } else {
      // The moved model's old key slot is now orphaned in the source provider.
      pruneUnusedDedicatedAliases(sourceItem);
    }
  }

  // A replaced key leaves its previous dedicated alias unreferenced.
  pruneUnusedDedicatedAliases(destItem);

  await writeConfig(document, targetPath, raw);

  return {
    path: targetPath,
    providerId: destProviderId,
    modelId: normalized.modelId,
  };
}
