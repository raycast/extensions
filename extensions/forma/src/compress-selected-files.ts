import { getPreferenceValues, showHUD } from "@raycast/api";
import { runWithSelection } from "./lib/forma";

export default async function Command() {
  const { preset } = getPreferenceValues<Preferences.CompressSelectedFiles>();
  if (await runWithSelection("compress", { preset: preset || "balanced" })) {
    await showHUD("Compressing in Forma");
  }
}
