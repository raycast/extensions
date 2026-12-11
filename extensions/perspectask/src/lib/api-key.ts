import { getPreferenceValues } from "@raycast/api";

export function getApiKey(): string | undefined {
  const { apiKey } = getPreferenceValues<Preferences>();
  return apiKey?.trim() || undefined;
}
