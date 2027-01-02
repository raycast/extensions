import { getPreferenceValues } from "@raycast/api";

export function getDaytonaPreferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

// Daytona v2 has regions with the same ids as the v0 targets, so a saved "us" or "eu" still applies.
export function resolveDaytonaRegion(preferences: Preferences): "us" | "eu" | undefined {
  return preferences.target && preferences.target !== "auto" ? preferences.target : undefined;
}
