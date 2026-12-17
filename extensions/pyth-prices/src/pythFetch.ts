import { getPreferenceValues } from "@raycast/api";
import type { ZodType } from "zod";

export class PythHttpError extends Error {
  constructor(readonly status: number) {
    super(`Pyth request failed (HTTP ${status})`);
  }
}

export function apiKey() {
  return getPreferenceValues<{ apiKey: string }>().apiKey.trim();
}

// Keep credentials and upstream error bodies out of Raycast's error reports.
export async function pythFetch<T>(
  url: string,
  schema: ZodType<T>,
  signal: AbortSignal,
  post?: Record<string, unknown>,
) {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${apiKey()}`,
      ...(post && { "content-type": "application/json" }),
    },
    signal,
    ...(post && { body: JSON.stringify(post), method: "POST" }),
  });
  if (!response.ok) {
    throw new PythHttpError(response.status);
  }
  const body = await response.text();
  return body ? schema.parse(JSON.parse(body)) : undefined;
}
