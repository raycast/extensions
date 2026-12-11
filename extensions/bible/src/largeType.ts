import { closeMainWindow, environment, showHUD } from "@raycast/api";
import { spawn } from "child_process";
import path from "path";

/** Large type is drawn with AppKit through JavaScript for Automation, so it only works on macOS. */
export const isLargeTypeSupported = process.platform === "darwin";

/**
 * Shows the text in large type over the screen, like Alfred's "Large Type".
 * It stays open after Raycast closes, until a key is pressed or the user clicks or switches apps.
 */
export async function showLargeType(text: string) {
  // Close Raycast first: the focus going back to the previous app would otherwise close the large type
  await closeMainWindow();
  const script = path.join(environment.assetsPath, "large-type.js");
  // Pass the text as an argument, not inside the script, so quotes in the passage can't break it
  const child = spawn("/usr/bin/osascript", ["-l", "JavaScript", script, text], { detached: true, stdio: "ignore" });
  child.on("error", () => showHUD("Couldn't show large type"));
  child.unref();
}
