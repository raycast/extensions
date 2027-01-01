import { Clipboard, showHUD } from "@raycast/api";
import { openAppTool } from "./lib/open-app";

export default async function AutoDetectCommand() {
  const text = (await Clipboard.readText())?.trim() ?? "";
  if (!text) {
    await showHUD("Clipboard is empty");
    return;
  }
  await openAppTool("auto", true, undefined, true);
}
