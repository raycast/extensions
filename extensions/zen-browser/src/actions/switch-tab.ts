import { BrowserExtension, closeMainWindow, showHUD, showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";

// Zen exposes tabs as radio buttons in its sidebar. Limit the search to browser
// toolbars so that a page control with the same label can never be pressed.
const selectTab = `
on restoreClipboard(previousClipboard)
  if previousClipboard is not missing value then set the clipboard to previousClipboard
end restoreClipboard

on run argv
  set targetTitle to item 1 of argv
  set targetURL to item 2 of argv
  tell application "Zen" to activate
  tell application "System Events" to tell process "Zen"
    repeat 20 times
      if frontmost then exit repeat
      delay 0.05
    end repeat
    if not frontmost then return "inactive"
    if targetTitle is not "" then
      set matches to {}
      repeat with bar in toolbars of group 1 of group 1 of front window
        repeat with strip in tab groups of bar
          repeat with section in groups of strip
            considering case
              set matches to matches & (every radio button of section whose name is targetTitle)
            end considering
          end repeat
        end repeat
      end repeat
      if (count matches) is 1 and frontmost then
        perform action "AXPress" of item 1 of matches
        return "pressed"
      end if
    end if
    if not frontmost then return "inactive"
    keystroke "l" using command down
    repeat 20 times
      if not frontmost then return "inactive"
      if role of (value of attribute "AXFocusedUIElement") is "AXComboBox" then
        set previousClipboard to missing value
        try
          set previousClipboard to the clipboard as record
        end try
        set the clipboard to "% " & targetURL
        set pasteResult to "inactive"
        try
          -- Paste here, right after the check, so that focus cannot move to
          -- another app between the two.
          if role of (value of attribute "AXFocusedUIElement") is "AXComboBox" and frontmost then
            keystroke "v" using command down
            set pasteResult to "manual"
            -- Let Zen read the clipboard before restoring it.
            delay 0.3
          end if
        on error errorMessage number errorNumber
          my restoreClipboard(previousClipboard)
          error errorMessage number errorNumber
        end try
        my restoreClipboard(previousClipboard)
        return pasteResult
      end if
      delay 0.05
    end repeat
    return "inactive"
  end tell
end run`;

export async function switchTab(tab: BrowserExtension.Tab) {
  try {
    const tabs = await BrowserExtension.getTabs();
    const current = tabs.find((item) => item.id === tab.id && item.url === tab.url);
    if (!current) {
      // A toast keeps the list open so that it can be refreshed; a HUD would close it.
      await showToast({ style: Toast.Style.Failure, title: "Tab changed or closed", message: "Refresh the list." });
      return;
    }
    await closeMainWindow();
    const title = current.title || "";
    const unique = tabs.filter((item) => item.title === title).length === 1;
    const result = await runAppleScript(selectTab, [unique ? title : "", current.url]);
    if (result === "pressed") {
      // Companion may update its active flag just after the accessibility action.
      for (let attempt = 0; attempt < 4; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 125));
        const updated = await BrowserExtension.getTabs();
        if (updated.some((item) => item.id === current.id && item.url === current.url && item.active)) return;
      }
      await showHUD("Could not confirm the selected tab. Check Zen.");
    } else if (result === "manual") {
      await showHUD("Choose the matching tab in Zen");
    } else {
      await showHUD("Could not focus Zen");
    }
  } catch (error) {
    await showFailureToast(error, { title: "Check Raycast’s Accessibility and Automation permissions" });
  }
}
