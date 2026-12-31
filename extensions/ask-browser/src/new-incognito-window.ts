import { showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { openAskBrowser } from "./chat-navigation";

export default async function newIncognitoWindow() {
  try {
    await openAskBrowser();
    await promisify(execFile)("/usr/bin/osascript", ["-e", `
      tell application "System Events"
        repeat 60 times
          if exists (first application process whose bundle identifier is "dev.ask.browser" and frontmost is true) then
            key code 45 using {command down, shift down}
            return
          end if
          delay 0.05
        end repeat
        error "Ask did not come to the front"
      end tell`], { timeout: 6000 });
  } catch {
    await showHUD("Check Raycast Accessibility and Automation access, or press ⇧⌘N in Ask.");
  }
}
