import { isHttpUrl } from "../lib/guards";
import { normalizeBaseUrl } from "./providers";
import type { AddModelInput } from "./providers-writer-types";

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
    clearApiKey: input.clearApiKey === true,
    sourceAlias: input.sourceAlias?.trim() || undefined,
    applyToAll: input.applyToAll === true,
  };
}

export function buildModelData(modelId: string, alias?: string): Record<string, unknown> {
  return {
    id: modelId,
    name: modelId,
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
