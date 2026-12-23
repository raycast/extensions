import { getPreferenceValues } from "@raycast/api";
import { resolvePreferences, ResolvedPreferences } from "./preferences";

export function getResolvedPreferences(): ResolvedPreferences {
  return resolvePreferences(getPreferenceValues<Preferences>());
}
