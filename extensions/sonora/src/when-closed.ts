import { ChildProcess, execFile } from "node:child_process";
import { isWindows } from "./platform";

/**
 * Raycast doesn't say when its window is closed, so this asks macOS, which needs no permission for it. It follows the
 * front window of Raycast that's large enough for a list, and prints "closed" once that has left the screen. If there's
 * no such window at all, it can't tell, and prints nothing.
 */
const SCRIPT = `
ObjC.import("CoreGraphics");
const list = (options, id) =>
  ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(options, id))) || [];
function run() {
  const lists = list(0, 0).filter(
    (each) =>
      /^Raycast/.test(each.kCGWindowOwnerName || "") &&
      each.kCGWindowBounds.Width >= 500 && each.kCGWindowBounds.Height >= 200,
  );
  if (!lists.length) return "";
  const shown = lists.find((each) => each.kCGWindowIsOnscreen);
  if (!shown) return "closed";
  for (const end = Date.now() + 1800000; Date.now() < end; ) {
    delay(0.25);
    const [now] = list(8, shown.kCGWindowNumber);
    if (!now || !now.kCGWindowIsOnscreen) return "closed";
  }
  return "";
}`;

let watcher: ChildProcess | undefined;

/** Calls back once when Raycast's window is closed, on macOS only. Asking again meanwhile changes nothing. */
export function whenClosed(then: () => void) {
  if (watcher || isWindows) return;
  const started = execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", SCRIPT], (error, answer) => {
    if (watcher !== started) return;
    watcher = undefined;
    if (!error && answer.trim() === "closed") then();
  });
  watcher = started;
}

export function stopWatching() {
  const stopped = watcher;
  watcher = undefined;
  stopped?.kill();
}
