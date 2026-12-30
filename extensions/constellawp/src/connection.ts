import { environment } from "@raycast/api";
import type { ApiConnection } from "./api/client";

function platformName(): string {
  if (process.platform === "darwin") return "macOS";
  if (process.platform === "win32") return "Windows";
  return process.platform;
}

/**
 * Shown by the API Tokens page under "Last used". Raycast extensions carry no
 * version of their own, so only Raycast's is given.
 */
export function userAgent(): string {
  return `ConstellaWP-Raycast (Raycast/${environment.raycastVersion}; ${platformName()})`;
}

/** What the API client needs to call one account. */
export function connectionFor(account: { host: string; token: string }): ApiConnection {
  return { host: account.host, token: account.token, userAgent: userAgent() };
}
