import { showHUD } from "@raycast/api";
import { dismissGlow } from "./lib/timers";

export default async function Command() {
  await dismissGlow();
  await showHUD("Glow dismissed");
}
