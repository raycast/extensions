import { showHUD } from "@raycast/api";
import { trigger } from "./lib/overlay";

export default async function Command() {
  await trigger("santa");
  await showHUD("🛷 Here comes Santa! Click the sleigh for a gift");
}
