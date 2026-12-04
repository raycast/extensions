import { getPreferenceValues } from "@raycast/api";
import { browseThemes } from "./lib/engine";

export default async function Command() {
  const { theme } = getPreferenceValues<Preferences.BrowseThemes>();
  await browseThemes(theme);
}
