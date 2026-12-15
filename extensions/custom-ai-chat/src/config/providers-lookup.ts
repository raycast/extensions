import { isMap } from "yaml";
import type { YAMLMap, YAMLSeq } from "yaml";
import { normalizeBaseUrl } from "./providers";

export function findProviderByBaseUrl(providers: YAMLSeq, baseUrl: string): { id: string; node: YAMLMap } | undefined {
  for (const item of providers.items) {
    if (!isMap(item)) {
      continue;
    }
    const raw = item.get("base_url");
    if (typeof raw !== "string" || !raw.trim()) {
      continue;
    }
    if (normalizeBaseUrl(raw) !== baseUrl) {
      continue;
    }
    const idValue = item.get("id");
    const id = typeof idValue === "string" && idValue.trim() ? idValue.trim() : "";
    if (id) {
      return { id, node: item };
    }
  }
  return undefined;
}

export function findProviderIndex(providers: YAMLSeq, providerId: string): number {
  return providers.items.findIndex((item) => isMap(item) && item.get("id") === providerId);
}

export function uniqueProviderId(providers: YAMLSeq, baseId: string): string {
  let id = baseId;
  let suffix = 2;
  while (findProviderIndex(providers, id) >= 0) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }
  return id;
}
