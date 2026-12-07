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
      keystroke "o" using {command down, shift down}

      set searchReady to false
      repeat 20 times
        try
          set focusedElem to value of attribute "AXFocusedUIElement"
          set elemRole to role of focusedElem
          if elemRole is in {"AXTextField", "AXSearchField", "AXComboBox"} then
            set searchReady to true
            exit repeat
          end if
        end try
        delay 0.1
      end repeat
      if not searchReady then error "Capacities space switcher search field did not appear"

      keystroke spaceName

      set resultFound to false
      repeat 15 times
        try
          if exists (first UI element of entire contents of window 1 whose (role is "AXStaticText" or role is "AXButton" or role is "AXMenuItem") and (name is spaceName or value is spaceName)) then
            set resultFound to true
            exit repeat
          end if
        end try
        delay 0.1
      end repeat
      if not resultFound then error "Expected space did not appear in switcher results"

      key code 36
    end tell
  end tell
end run
`,
      [space.title],
      { timeout: 10000 },
    );
  } catch {
    await showHUD("Could not switch space, opening via deep link");
    await open(`capacities://${space.id}`, "Capacities");
  }
}
