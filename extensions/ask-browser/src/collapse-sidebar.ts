import { showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readAskState } from "./appearance";
import { openAskBrowser } from "./chat-navigation";

export default async function collapseSidebar() {
  try {
    await openAskBrowser();
    // ⌘S toggles visibility. Skip it if the saved state is hidden or unknown.
    const state = await readAskState().catch(() => undefined);
    if (state?.sidebar === false) return;
    if (state?.sidebar !== true) return await showHUD("Couldn’t determine Ask sidebar visibility");

    await promisify(execFile)("/usr/bin/osascript", ["-e", `
      tell application "System Events"
        repeat 60 times
          if exists (first application process whose bundle identifier is "dev.ask.browser" and frontmost is true) then
            keystroke "s" using command down
            return
          end if
          delay 0.05
        end repeat
        error "Ask did not come to the front"
      end tell`], { timeout: 6000 });
  } catch {
    await showHUD("Couldn’t collapse sidebar. Check Raycast Accessibility and Automation access.");
  }
}
