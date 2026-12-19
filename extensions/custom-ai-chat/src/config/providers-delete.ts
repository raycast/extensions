import { getProvidersPath } from "./providers";
import { loadConfig, writeConfig } from "./providers-io";
import { pruneUnusedDedicatedAliases } from "./providers-api-keys";
import { requireModel, requireModels, requireProvider } from "./providers-lookup";
import type { DeleteModelResult, UpdateModelTarget } from "./providers-types";

export async function deleteModelFromProvidersYaml(
  target: UpdateModelTarget,
  filePath: string = getProvidersPath(),
): Promise<DeleteModelResult> {
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  const { node: providerItem, index: providerIndex } = requireProvider(providers, target.providerId);
  const models = requireModels(providerItem, target.providerId);
  const { index: modelIndex } = requireModel(models, target.modelId, target.providerId);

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
