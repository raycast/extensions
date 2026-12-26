import { runAppleScript } from "@raycast/utils";
import type { CursorMove } from "./expansion";

const KEY = { left: 123, right: 124, up: 126 };

/**
 * Moves up line by line, then left from the end of the line. This keeps the position correct
 * even if the editor re-indents the pasted code.
 */
export function buildScript({ up, left, select }: CursorMove): string {
  return [
    "delay 0.15", // Give the app time to process the paste.
    'tell application "System Events"',
    `repeat ${up} times`,
    `key code ${KEY.up}`,
    "end repeat",
    ...(up > 0 ? [`key code ${KEY.right} using command down`] : []),
    `repeat ${left} times`,
    `key code ${KEY.left}`,
    "end repeat",
    `repeat ${select} times`,
    `key code ${KEY.left} using shift down`,
    "end repeat",
    "end tell",
  ].join("\n");
}

export async function moveCursor(move: CursorMove) {
  // Long HTML needs many key presses, so allow more than the default 10 seconds.
  await runAppleScript(buildScript(move), { timeout: 30_000 });
}
