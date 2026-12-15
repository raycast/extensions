import { getPreferenceValues } from "@raycast/api";

export type PrimaryAction = Preferences.SearchUiIcons["primaryAction"];

/** Which action Enter runs on a grid item; the other one stays a shortcut away. */
export function getPrimaryAction(): PrimaryAction {
  // Both commands declare the same preference, so either generated type reads it.
  return getPreferenceValues<Preferences.SearchUiIcons>().primaryAction;
}
