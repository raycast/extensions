import { getPreferenceValues, type Application } from "@raycast/api";
import { SOURCES, type SourceId } from "../sources";
import type { SourceDefinition } from "../sources/types";
import { parseScanDirectories } from "./scan-directories";

/**
 * Mirrors the extension preferences declared in `package.json`.
 *
 * Source checkboxes are declared by each `SourceDefinition.preferenceKey`, so
 * this interface does not have to grow when a source is added.
 */
export interface ExtensionPreferences {
  scanDirectories?: string;
  defaultEditor?: Application;
  alternateEditor?: Application;
  terminalApp?: Application;
  [preference: string]: unknown;
}

export function getPreferences(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

/** Sources the user left switched on. */
export function enabledSources(preferences: ExtensionPreferences): SourceId[] {
  return SOURCES.filter((source) => isSourceEnabled(source, preferences)).map((source) => source.id);
}

export function hasEnabledSource(preferences: ExtensionPreferences): boolean {
  return enabledSources(preferences).length > 0;
}

export function scanDirectories(preferences: ExtensionPreferences): string[] {
  return parseScanDirectories(preferences.scanDirectories);
}

function isSourceEnabled(source: SourceDefinition, preferences: ExtensionPreferences): boolean {
  if (source.isEnabled) {
    return source.isEnabled(preferences);
  }

  // A source without a checkbox is always on.
  return source.preferenceKey ? preferences[source.preferenceKey] === true : true;
}
