import { runAppleScript, showFailureToast } from "@raycast/utils";
import { closeMainWindow, showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { listSpaces } from "./ask-cli";

const run = promisify(execFile);

export async function openAskBrowser() {
  await closeMainWindow();
  await run("/usr/bin/open", ["-b", "dev.ask.browser"]);
}

export async function openChats(space?: number, title = "") {
  try {
    const current = (await listSpaces()).find(item => item.current);
    if (space !== undefined && current?.id !== space) {
      await showFailureToast(new Error("Refresh chats first."), { title: "Ask space changed" });
      return;
    }
    await openAskBrowser();
    const stdout = await runAppleScript(script, [title], { timeout: 8000 });
    if (stdout.trim() === "manual") await showHUD("Select the conversation in Ask’s chat history.");
  } catch (error) {
    await showHUD(/assistive|authorized|keystrokes/i.test(String(error))
      ? "Allow Raycast Accessibility and Automation access"
      : "Couldn’t open chats. Press ⇧⌘H in Ask.");
  }
}

// Pass the title as data, never as AppleScript source.
const script = `
on run argv
  set targetTitle to item 1 of argv
  tell application "System Events"
    tell first application process whose bundle identifier is "dev.ask.browser"
      repeat 40 times
        if frontmost then exit repeat
        delay 0.05
      end repeat
      if not frontmost then error "Ask lost focus"
      key code 4 using {command down, shift down}
      if targetTitle is "" then return
      delay 0.4
      if not frontmost then return "manual"
      set matchesFound to {}
      repeat with chatControl in entire contents of front window
        if role of chatControl is "AXButton" then
          if name of chatControl is "Chat list options" or description of chatControl is "Chat list options" then
            set chatList to value of attribute "AXParent" of chatControl
            repeat with rowButton in buttons of chatList
              if name of rowButton is targetTitle or description of rowButton is targetTitle then
                if (count of static texts of rowButton) > 0 and (count of images of rowButton) > 0 then set end of matchesFound to contents of rowButton
              end if
            end repeat
            exit repeat
          end if
        end if
      end repeat
      if (count of matchesFound) is not 1 or not frontmost then return "manual"
      click item 1 of matchesFound
    end tell
  end tell
end run`;
