import { runAppleScript } from "@raycast/utils";
import { closeMainWindow } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { listSpaces } from "./ask-cli";

const run = promisify(execFile);
export const numberKeys = [18, 19, 20, 21, 23, 22, 26, 28, 25];

export async function activateSpace(spaceId: number) {
  // Resolve the shortcut again in case spaces were reordered while searching.
  const spaces = await listSpaces();
  const index = spaces.findIndex((item) => item.id === spaceId);
  const target = spaces[index];
  if (!target) throw new Error("Space removed. Refresh the list.");
  if (!target.current && index >= numberKeys.length) throw new Error("Ask only has shortcuts for spaces 1–9.");

  await closeMainWindow();
  await run("/usr/bin/open", ["-b", "dev.ask.browser"]);
  if (target.current) return;

  await runAppleScript(`
    tell application "System Events"
      repeat 40 times
        if frontmost of first application process whose bundle identifier is "dev.ask.browser" then
          key code ${numberKeys[index]} using control down
          return
        end if
        delay 0.05
      end repeat
      error "Ask did not come to the front."
    end tell`);
  for (let attempt = 0; attempt < 5; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    if ((await listSpaces()).some((item) => item.id === target.id && item.current)) return;
  }
  throw new Error("Couldn’t confirm switch. Check Control-" + (index + 1) + " in Ask.");
}
