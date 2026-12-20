import { getPreferenceValues } from "@raycast/api";
import { resolvePreferences, ResolvedPreferences } from "./preferences";
import { Preferences } from "./types";

export function getResolvedPreferences(): ResolvedPreferences {
  return resolvePreferences(getPreferenceValues<Preferences>());
}
