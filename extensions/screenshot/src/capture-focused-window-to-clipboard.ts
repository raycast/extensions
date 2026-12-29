import { closeMainWindow, environment, showHUD, WindowManagement } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import { promisify } from "util";

const execFilePromise = promisify(execFile);

// CGWindowListCopyWindowInfo returns windows front to back, so the first normal (layer 0) window
// of the frontmost app is the focused one. Tiny or transparent windows are helpers, not real windows.
const FOCUSED_WINDOW_SCRIPT = `
ObjC.import("AppKit");
ObjC.import("CoreGraphics");

function run() {
  const app = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  const pid = app.processIdentifier;
  const options = $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements;
  const windows = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(options, $.kCGNullWindowID)));
  const focused = windows.find(
    (w) =>
      w.kCGWindowOwnerPID === pid &&
      w.kCGWindowLayer === 0 &&
      w.kCGWindowAlpha > 0 &&
      w.kCGWindowBounds.Width >= 50 &&
      w.kCGWindowBounds.Height >= 50
  );
  return JSON.stringify({ appName: ObjC.unwrap(app.localizedName), windowId: focused ? focused.kCGWindowNumber : null });
}
`;

interface FocusedWindow {
  appName: string;
  windowId: number | null;
}

// Takes a few milliseconds, compared to about 100 ms for osascript. Raycast window IDs look like
// "<pid>_<CGWindowID>", but that format is undocumented, so return null if it ever changes.
async function getFocusedWindowFromRaycast(): Promise<FocusedWindow | null> {
  if (!environment.canAccess(WindowManagement)) {
    return null;
  }
  try {
    const { id, application } = await WindowManagement.getActiveWindow();
    const match = id.match(/^\d+_(\d+)$/);
    return match ? { appName: application?.name ?? "focused", windowId: Number(match[1]) } : null;
  } catch {
    return null;
  }
}

async function getFocusedWindowFromScript(): Promise<FocusedWindow> {
  const { stdout } = await execFilePromise("/usr/bin/osascript", ["-l", "JavaScript", "-e", FOCUSED_WINDOW_SCRIPT]);
  return JSON.parse(stdout);
}

export default async () => {
  await closeMainWindow();
  try {
    const { appName, windowId } = (await getFocusedWindowFromRaycast()) ?? (await getFocusedWindowFromScript());
    if (windowId === null) {
      throw new Error(`${appName} has no open window`);
    }
    await execFilePromise("/usr/sbin/screencapture", ["-c", `-l${windowId}`]);
    await showHUD(`Copied ${appName} window to clipboard`);
  } catch (error) {
    await showFailureToast(error, { title: "Could not capture focused window" });
  }
};
