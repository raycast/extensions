import { loadModelCatalogSync, normalizeBaseUrl } from "../config/providers";

export interface KeyOption {
  /** Composite dropdown value: `${providerId}::${alias}` — unique even when providers share a Base URL. */
  value: string;
  providerId: string;
  alias: string;
  key: string;
}

export const NO_KEY_VALUE = "__no_key__";
/** A restored draft alias that no longer exists — distinct from an explicit "No API Key". */
export const UNAVAILABLE_KEY_VALUE = "__unavailable_key__";
const SEPARATOR = "::";

export function makeKeyValue(providerId: string, alias: string): string {
  return `${providerId}${SEPARATOR}${alias}`;
}

export function parseKeyValue(value: string): { providerId: string; alias: string } | undefined {
  const index = value.indexOf(SEPARATOR);
  if (index < 0) {
    return undefined;
  }
  const providerId = value.slice(0, index);
  const alias = value.slice(index + SEPARATOR.length);
  return providerId && alias ? { providerId, alias } : undefined;
}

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
    const value = makeKeyValue(model.providerId, alias);
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    options.push({ value, providerId: model.providerId, alias, key: model.apiKey });
  }
  return options;
}

/** Shorten a long key alias for dropdown display while keeping it identifiable. */
export function shortenAlias(alias: string, maxLength = 28): string {
  const name = alias.replace(/^model-/, "");
  return name.length <= maxLength ? name : `${name.slice(0, maxLength - 1)}…`;
}

/** Mask a stored key for on-screen display: show only the last 4 characters. */
export function maskApiKey(key: string): string {
  if (!key) {
    return "None";
  }
  if (key.length <= 4) {
    return "••••";
  }
  return `••••${key.slice(-4)}`;
}
