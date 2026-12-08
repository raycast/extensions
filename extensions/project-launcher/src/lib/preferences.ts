import { getPreferenceValues } from "@raycast/api";
import { SOURCES, type SourceId } from "../sources";
import type { SourceDefinition } from "../sources/types";
import { parseScanDirectories } from "./scan-directories";

export function getPreferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

/** Sources the user left switched on. */
export function enabledSources(preferences: Preferences): SourceId[] {
  return SOURCES.filter((source) => isSourceEnabled(source, preferences)).map((source) => source.id);
}

export function hasEnabledSource(preferences: Preferences): boolean {
  return enabledSources(preferences).length > 0;
}

export function scanDirectories(preferences: Preferences): string[] {
  return parseScanDirectories(preferences.scanDirectories);
}

function isSourceEnabled(source: SourceDefinition, preferences: Preferences): boolean {
  if (source.isEnabled) {
    return source.isEnabled(preferences);
  }

  // A source without a checkbox is always on.
  return source.preferenceKey ? preferences[source.preferenceKey] === true : true;
}
