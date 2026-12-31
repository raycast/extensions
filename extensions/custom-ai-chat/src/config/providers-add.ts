import { isMap, isSeq } from "yaml";
import { getProvidersPath } from "./providers";
import { createDedicatedAlias, getApiKeyValue } from "./providers-api-keys";
import { deriveProviderIdentity, slugify } from "./providers-identity";
import { buildModelData, normalizeInput } from "./providers-input";
import { loadConfig, writeConfig } from "./providers-io";
import { findProviderByBaseUrl, findProviderNode, uniqueProviderId } from "./providers-lookup";
import type { AddModelInput, AddModelResult } from "./providers-types";

export async function addModelToProvidersYaml(
  input: AddModelInput,
  filePath: string = getProvidersPath(),
): Promise<AddModelResult> {
  const normalized = normalizeInput(input);
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  const identity = deriveProviderIdentity(normalized.baseUrl);
  const matched = findProviderByBaseUrl(providers, normalized.baseUrl);

  let providerId: string;

  if (matched) {
    providerId = matched.id;
    const provider = matched.node;

    let models = provider.get("models");
    if (models === null || models === undefined) {
      const sequence = document.createNode([]);
      provider.set("models", sequence);
      models = sequence;
    }
    if (!isSeq(models)) {
      throw new Error(`Provider "${providerId}" has models that are not an array`);
    }
    if (models.items.some((item) => isMap(item) && item.get("id") === normalized.modelId)) {
      throw new Error(`Model "${normalized.modelId}" already exists in provider "${providerId}"`);
    }

    // Read the source key from the provider the alias actually came from, not the
    // first provider that happens to share this Base URL.
    const sourceProvider =
      (normalized.sourceProviderId && findProviderNode(providers, normalized.sourceProviderId)) || provider;
    const keyValue =
      normalized.apiKey ??
      (normalized.sourceAlias ? (getApiKeyValue(sourceProvider, normalized.sourceAlias) ?? "") : "");
    const dedicatedAlias = createDedicatedAlias(document, provider, normalized.modelId, keyValue);

    models.add(document.createNode(buildModelData(normalized.modelId, dedicatedAlias, normalized.displayName)));
  } else {
    providerId = uniqueProviderId(providers, identity.id);

    const providerData: Record<string, unknown> = {
      id: providerId,
      name: identity.name,
      base_url: normalized.baseUrl,
    };
    const dedicatedAlias = `model-${slugify(normalized.modelId, "key")}`;
    providerData.api_keys = { [dedicatedAlias]: normalized.apiKey ?? "" };
    providerData.models = [buildModelData(normalized.modelId, dedicatedAlias, normalized.displayName)];

    providers.add(document.createNode(providerData));
  }

  await writeConfig(document, targetPath, raw);

  return {
    path: targetPath,
    providerId,
    modelId: normalized.modelId,
  };
}
