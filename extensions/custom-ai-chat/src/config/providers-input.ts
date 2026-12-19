import { isHttpUrl } from "../lib/guards";
import { normalizeBaseUrl } from "./providers";
import type { AddModelInput } from "./providers-types";

export function normalizeInput(input: AddModelInput) {
  const baseUrl = normalizeBaseUrl(input.baseUrl);
  const apiKey = input.apiKey?.trim() || undefined;
  const modelId = input.modelId.trim();

  if (!baseUrl || !isHttpUrl(baseUrl)) {
    throw new Error("Base URL must be a valid http or https address");
  }
  if (!modelId) {
    throw new Error("Model ID cannot be empty");
  }

  return {
    baseUrl,
    apiKey,
    modelId,
    displayName: input.displayName !== undefined ? input.displayName.trim() : undefined,
    clearApiKey: input.clearApiKey === true,
    sourceAlias: input.sourceAlias?.trim() || undefined,
    sourceProviderId: input.sourceProviderId?.trim() || undefined,
    applyToAll: input.applyToAll === true,
  };
}

export function buildModelData(modelId: string, alias?: string, displayName?: string): Record<string, unknown> {
  return {
    id: modelId,
    name: displayName || modelId,
    ...(alias ? { provider: alias } : {}),
    abilities: {
      temperature: { supported: true },
      vision: { supported: false },
      system_message: { supported: true },
      tools: { supported: false },
      reasoning_effort: { supported: false },
    },
  };
}
