import { loadModelCatalogSync, normalizeBaseUrl } from "../config/providers";

export interface KeyOption {
  alias: string;
  value: string;
}

export const NO_KEY_VALUE = "__no_key__";

export function getKeyOptions(baseUrl: string): KeyOption[] {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return [];
  }
  const catalog = loadModelCatalogSync();
  if (catalog.status !== "ready") {
    return [];
  }
  const seen = new Set<string>();
  const options: KeyOption[] = [];
  for (const model of catalog.models) {
    if (normalizeBaseUrl(model.baseUrl) !== normalized || !model.apiKey) {
      continue;
    }
    const alias = model.apiKeyAlias ?? model.providerId;
    if (seen.has(alias)) {
      continue;
    }
    seen.add(alias);
    options.push({ alias, value: model.apiKey });
  }
  return options;
}

export function maskKey(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return trimmed ? `${trimmed}••••` : "••••";
  }
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 3)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

/** Shorten a long key alias for dropdown display while keeping it identifiable. */
export function shortenAlias(alias: string, maxLength = 28): string {
  const name = alias.replace(/^model-/, "");
  return name.length <= maxLength ? name : `${name.slice(0, maxLength - 1)}…`;
}
