import { Toast, closeMainWindow, showToast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { isWindows, openCursorNewWindow } from "./utils/windows";
import { resolveCursorAppName } from "./utils";

const makeNewWindow = async () => {
  const appName = resolveCursorAppName();
  await runAppleScript(`
    tell application "${appName}"
	    activate
    end tell
    delay(0.5)
    tell application "${appName}"
	    activate
    end tell

    tell application "System Events"
	    tell process "${appName}"
		    click menu item "New Window" of menu "File" of menu bar 1
	    end tell
    end tell
  `);
};

export default async function command() {
  try {
    await closeMainWindow();
    if (isWindows) {
      await openCursorNewWindow();
      return;
    }
    await makeNewWindow();
  } catch (error) {
    await showToast({
      title: "Failed opening new window",
      style: Toast.Style.Failure,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
