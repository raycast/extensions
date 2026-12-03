import { isMap, isSeq } from "yaml";
import { getProvidersPath } from "./providers";
import { loadConfig, writeConfig } from "./providers-io";
import { pruneUnusedDedicatedAliases } from "./providers-api-keys";
import { findProviderIndex } from "./providers-lookup";
import type { DeleteModelResult, UpdateModelTarget } from "./providers-writer-types";

export async function deleteModelFromProvidersYaml(
  target: UpdateModelTarget,
  filePath: string = getProvidersPath(),
): Promise<DeleteModelResult> {
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  const providerIndex = findProviderIndex(providers, target.providerId);
  if (providerIndex < 0) {
    throw new Error(`Provider "${target.providerId}" not found`);
  }
  const providerItem = providers.items[providerIndex];
  if (!isMap(providerItem)) {
    throw new Error(`Provider "${target.providerId}" has an invalid format`);
  }

  const models = providerItem.get("models");
  if (!isSeq(models)) {
    throw new Error(`Provider "${target.providerId}" has models that are not an array`);
  }
  const modelIndex = models.items.findIndex((item) => isMap(item) && item.get("id") === target.modelId);
  if (modelIndex < 0) {
    throw new Error(`Model "${target.modelId}" not found in provider "${target.providerId}"`);
  }

  models.delete(modelIndex);
  pruneUnusedDedicatedAliases(providerItem);

  if (models.items.length === 0) {
    providers.delete(providerIndex);
  }

  await writeConfig(document, targetPath, raw);

  return {
    path: targetPath,
    providerId: target.providerId,
    modelId: target.modelId,
  };
}
