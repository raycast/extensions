import { createHash } from "node:crypto";

export interface RenewedKey {
  configuredHash: string;
  key: string;
}

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

export function pickKey(configured: string, stored: string | undefined): string {
  if (!stored) {
    return configured;
  }
  try {
    const renewed = JSON.parse(stored) as RenewedKey;
    return renewed.configuredHash === hashKey(configured) && renewed.key ? renewed.key : configured;
  } catch {
    return configured;
  }
}

export function renewedKeyValue(configured: string, key: string): string {
  return JSON.stringify({ configuredHash: hashKey(configured), key } satisfies RenewedKey);
}

export function needsRenewal(headers: Headers): boolean {
  return headers.get("token_refresh_needed")?.toLowerCase() === "true";
}
