import { closeMainWindow, open } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";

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
  delay 0.4
  tell application "System Events"
    tell process "Capacities"
      set frontmost to true
      keystroke "o" using {command down, shift down}
      delay 0.35
      keystroke spaceName
      delay 0.25
      key code 36
    end tell
  end tell
end run
`,
      [space.title],
      { timeout: 10000 },
    );
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not switch space in Capacities",
      message: "Falling back to the space deep link.",
    });
    await open(`capacities://${space.id}`, "Capacities");
  }
}
