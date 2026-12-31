import { getPreferenceValues } from "@raycast/api";

export type ExtensionPreferences = {
  viewMode: "list" | "grid";
  gridColumns: number;
  showTags: boolean;
  showSize: boolean;
  showModified: boolean;
  showHidden: boolean;
};

/** Reads user preferences once per command mount. */
export function getExtensionPreferences(): ExtensionPreferences {
  const prefs = getPreferenceValues<Preferences>();
  const gridColumns = typeof prefs.gridColumns === "string" ? Number(prefs.gridColumns) : NaN;
  return {
    viewMode: prefs.viewMode === "grid" ? "grid" : "list",
    gridColumns: Number.isInteger(gridColumns) && gridColumns >= 4 && gridColumns <= 8 ? gridColumns : 6,
    showTags: prefs.showTags !== false,
    showSize: prefs.showSize !== false,
    showModified: prefs.showModified !== false,
    showHidden: prefs.showHidden === true,
  };
}
