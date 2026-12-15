import { runAppleScript } from "@raycast/utils";
import { getBrowserName } from "./browser";

/**
 * Runs an AppleScript and translates macOS Accessibility / Automation errors
 * into actionable messages instead of raw osascript error codes.
 */
export async function runChromeScript(script: string): Promise<string> {
  try {
    return await runAppleScript(script);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("-1719") || message.includes("not allowed assistive access")) {
      throw new Error("Grant Accessibility permission to Raycast in System Settings > Privacy & Security");
    }
    if (message.includes("-1743") || message.includes("Not authorized to send Apple events")) {
      throw new Error(`Grant Automation permission for ${getBrowserName()} in System Settings > Privacy & Security`);
    }
    throw error;
  }
}
