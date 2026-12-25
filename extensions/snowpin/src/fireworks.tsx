import { showHUD } from "@raycast/api";
import { trigger } from "./lib/overlay";

export default async function Command() {
  await trigger("fireworks");
  await showHUD("🎆");
}
