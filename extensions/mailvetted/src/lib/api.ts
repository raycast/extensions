import { getPreferenceValues } from "@raycast/api";
import { fetchAccountWithKey, isTestKey, verifyEmailWithKey, type Account, type VerifyResult } from "./client";

function apiKey(): string {
  return getPreferenceValues<Preferences>().apiKey ?? "";
}

export function hasApiKey(): boolean {
  return apiKey().trim().length > 0;
}

export function usingTestKey(): boolean {
  return isTestKey(apiKey());
}

export function verifyEmail(email: string): Promise<VerifyResult> {
  return verifyEmailWithKey(apiKey(), email);
}

export function fetchAccount(): Promise<Account> {
  return fetchAccountWithKey(apiKey());
}

export function spentFor(result: Pick<VerifyResult, "state">): number {
  return isTestKey(apiKey()) || result.state === "unknown" ? 0 : 1;
}
