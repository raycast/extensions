import { LocalStorage } from "@raycast/api";
import type { OperationHeader } from "./operation";

export type PlaceholderValues = Record<string, string>;

export async function loadVariantHeaders(graphRef: string): Promise<OperationHeader[]> {
  const stored = await LocalStorage.getItem<string>(`variant-headers:${graphRef}`);
  return stored ? JSON.parse(stored) : [];
}

export async function saveVariantHeaders(graphRef: string, headers: OperationHeader[]) {
  const key = `variant-headers:${graphRef}`;
  if (headers.length) {
    await LocalStorage.setItem(key, JSON.stringify(headers));
  } else {
    await LocalStorage.removeItem(key);
  }
}

export async function clearPlaceholders(graphRef: string) {
  await LocalStorage.removeItem(`placeholders:${graphRef}`);
}

async function loadPlaceholders(graphRef: string): Promise<PlaceholderValues> {
  const stored = await LocalStorage.getItem<string>(`placeholders:${graphRef}`);
  return stored ? JSON.parse(stored) : {};
}

export async function loadRunSettings(graphRef: string) {
  const [headers, placeholders] = await Promise.all([loadVariantHeaders(graphRef), loadPlaceholders(graphRef)]);
  return { headers, placeholders };
}

export async function rememberPlaceholders(graphRef: string, values: PlaceholderValues) {
  const stored = await loadPlaceholders(graphRef);
  await LocalStorage.setItem(`placeholders:${graphRef}`, JSON.stringify({ ...stored, ...values }));
}
