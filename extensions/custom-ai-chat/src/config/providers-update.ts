import { isMap, isScalar, isSeq } from "yaml";
import type { YAMLMap } from "yaml";
import { getProvidersPath } from "./providers";
import {
  createDedicatedAlias,
  getApiKeyValue,
  getEffectiveAlias,
  pruneUnusedDedicatedAliases,
} from "./providers-api-keys";
import { deriveProviderIdentity } from "./providers-identity";
import { normalizeInput } from "./providers-input";
import { loadConfig, writeConfig } from "./providers-io";
import {
  findProviderByBaseUrl,
  findProviderNode,
  nodeIdEquals,
  requireModel,
  requireModels,
  requireProvider,
  uniqueProviderId,
} from "./providers-lookup";
import type { AddModelInput, UpdateModelResult, UpdateModelTarget } from "./providers-types";

export async function updateModelInProvidersYaml(
  input: AddModelInput,
  target: UpdateModelTarget,
  filePath: string = getProvidersPath(),
): Promise<UpdateModelResult> {
  const normalized = normalizeInput(input);
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  const { node: sourceItem, index: sourceIndex } = requireProvider(providers, target.providerId);
  const sourceModels = requireModels(sourceItem, target.providerId);
  const { node: rawModelNode, index: modelIndex } = requireModel(sourceModels, target.modelId, target.providerId);
  if (!isMap(rawModelNode)) {
    throw new Error(`Model "${target.modelId}" has an invalid format`);
  }
  const modelNode = rawModelNode;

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
    (item, index) => nodeIdEquals(item, normalized.modelId) && !(sameProvider && index === modelIndex),
  );
  if (conflict) {
    throw new Error(`Model "${normalized.modelId}" already exists in provider "${destProviderId}"`);
  }

  const currentName = modelNode.get("name");
  const wasDefaultName = typeof currentName !== "string" || currentName === target.modelId;
  modelNode.set("id", normalized.modelId);
  if (normalized.displayName !== undefined) {
    // Explicit value (including empty string to reset) or default when ID changed.
    modelNode.set("name", normalized.displayName || normalized.modelId);
  } else if (wasDefaultName) {
    modelNode.set("name", normalized.modelId);
  }

  // Resolve the key value for this model first.
  let keyValue: string | undefined;
  if (normalized.sourceAlias) {
    const sourceProvider =
      (normalized.sourceProviderId && findProviderNode(providers, normalized.sourceProviderId)) || destItem;
    keyValue = getApiKeyValue(sourceProvider, normalized.sourceAlias) ?? "";
  } else if (normalized.apiKey) {
    keyValue = normalized.apiKey;
  } else if (normalized.clearApiKey || !sameProvider) {
    keyValue = "";
  }

  // Every key change writes to a dedicated alias so no other model's key is affected.
  if (keyValue !== undefined) {
    modelNode.set("provider", createDedicatedAlias(document, destItem, normalized.modelId, keyValue));
  }

  // Apply the same value to every other model in this group.
  // Each target gets its OWN dedicated alias so a shared/fallback alias is never
  // modified — changing a shared alias would silently affect models in other groups.
  if (normalized.applyToAll && keyValue !== undefined) {
    for (const item of destModels.items) {
      if (!isMap(item) || item === modelNode) {
        continue;
      }
      const effectiveAlias = getEffectiveAlias(destItem, item);
      // Setting a key: skip models that intentionally have no key. An explicit
      // alias whose value is empty still counts as "no key" — don't hand the
      // group credential to a model deliberately configured without one.
      // Clearing keys: apply to every model in the group.
      if (keyValue !== "" && (!effectiveAlias || !getApiKeyValue(destItem, effectiveAlias))) {
        continue;
      }
      const rawId = item.get("id");
      const id =
        typeof rawId === "string"
          ? rawId
          : isScalar(rawId) && typeof rawId.value === "string"
            ? rawId.value
            : undefined;
      if (!id) {
        continue;
      }
      const dedicated = createDedicatedAlias(document, destItem, id, keyValue);
      item.set("provider", dedicated);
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
