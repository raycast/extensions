import { Clipboard, showHUD } from "@raycast/api";
import { openAppTool } from "./lib/open-app";

export default async function AutoDetectCommand() {
  try {
    const text = (await Clipboard.readText())?.trim() ?? "";
    if (!text) {
      await showHUD("Clipboard is empty");
      return;
    }
    await openAppTool("auto", true, undefined, true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await showHUD(`Auto Detect failed: ${msg}`);
  }
}
