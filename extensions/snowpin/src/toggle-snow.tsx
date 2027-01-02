import { showHUD } from "@raycast/api";
import { readSettings, update } from "./lib/overlay";

export default async function Command() {
  const s = await update({ enabled: !readSettings().enabled });
  await showHUD(s.enabled ? "❄️ Snowpin is on" : "Snowpin is off");
}
