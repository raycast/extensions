import { closeMainWindow, open, showHUD } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

type Space = {
  id: string;
  title: string;
};

/** Prefer Capacities' native switcher so "When this space opens" is honored. */
export async function switchToSpace(space: Space, spaces: readonly Space[]) {
  await closeMainWindow({ clearRootSearch: true });

  const title = space.title.trim().toLowerCase();
  const hasDuplicateTitle = spaces.some((other) => other.id !== space.id && other.title.trim().toLowerCase() === title);
  if (process.platform !== "darwin" || !title || hasDuplicateTitle) {
    await open(`capacities://${space.id}`, "Capacities");
    return;
  }

  try {
    await runAppleScript(
      `
on run argv
  set spaceName to item 1 of argv
  tell application "Capacities" to activate
  tell application "System Events"
    set appReady to false
    repeat 25 times
      if exists process "Capacities" then
        tell process "Capacities"
          if exists window 1 then
            set frontmost to true
            set appReady to true
            exit repeat
          end if
        end tell
      end if
      delay 0.1
    end repeat
    if not appReady then error "Capacities window did not become ready"

    tell process "Capacities"
      set originalWindow to window 1
      set originalFocus to value of attribute "AXFocusedUIElement"
      set originalMatches to my pressableResults(originalWindow, spaceName)
      keystroke "o" using {command down, shift down}

      set searchField to missing value
      repeat 20 times
        if not frontmost then error "Capacities lost focus"
        try
          set focusedElem to value of attribute "AXFocusedUIElement"
          if focusedElem is not originalFocus then
            set elemRole to role of focusedElem
            if elemRole is in {"AXTextField", "AXSearchField", "AXComboBox"} and value of attribute "AXValue" of focusedElem is "" then
              set searchField to focusedElem
              exit repeat
            end if
          end if
        end try
        delay 0.1
      end repeat
      if searchField is missing value then error "Capacities space switcher search field did not appear"

      -- Set the field directly rather than typing into whichever view has keyboard focus.
      set switcherWindow to window 1
      if not frontmost or (value of attribute "AXFocusedUIElement") is not searchField then error "Switcher lost focus"
      set value of attribute "AXValue" of searchField to spaceName

      repeat 15 times
        if not frontmost or (value of attribute "AXFocusedUIElement") is not searchField then error "Switcher lost focus"
        if window 1 is not switcherWindow then error "Switcher window changed"
        considering case
          if value of attribute "AXValue" of searchField is not spaceName then error "Switcher query changed"
        end considering
        set candidates to my pressableResults(switcherWindow, spaceName)
        if (count of candidates) is 1 then
          set candidate to item 1 of candidates
          if originalMatches does not contain candidate then
            -- Activate that result itself, not whichever row Return would choose.
            perform action "AXPress" of candidate
            return
          end if
        end if
        delay 0.1
      end repeat
      error "No uniquely actionable space appeared in the switcher"
    end tell
  end tell
end run

on pressableResults(targetWindow, spaceName)
  set matches to {}
  tell application "System Events"
    set candidates to entire contents of targetWindow
    repeat with itemRef in candidates
      set candidate to contents of itemRef
      try
        if role of candidate is in {"AXButton", "AXMenuItem", "AXRow"} and enabled of candidate and (name of every action of candidate) contains "AXPress" then
          considering case
            if name of candidate is spaceName or value of candidate is spaceName then set end of matches to candidate
          end considering
        end if
      end try
    end repeat
  end tell
  return matches
end pressableResults
`,
      [space.title],
      { timeout: 10000 },
    );
  } catch {
    await showHUD("Could not switch space, opening via deep link");
    await open(`capacities://${space.id}`, "Capacities");
  }
}
