import { Application, open } from "@raycast/api";
import { runAppleScript, runPowerShellScript } from "@raycast/utils";
import { fileURLToPath } from "url";
import { build } from "./preferences";
import { isMac, isWin, uppercaseWindowsDriveLetter } from "./utils";
import { getBuildScheme, getVSCodeCLI } from "./vscode";

export async function openLocalProject(
  uri: string,
  editorApp: Application | undefined,
  closeWindows: boolean,
  isFile = false,
) {
  if (!isWin && !isMac) {
    // Linux: there is no app lookup or window scripting available, so use the editor CLI.
    const cli = getVSCodeCLI();
    if (isFile || /\.code-workspace$/i.test(uri)) {
      cli.openFileURISync(uri, closeWindows);
    } else {
      cli.openFolderURISync(uri, closeWindows);
    }
    return;
  }

  if (closeWindows) {
    if (isWin) {
      await runPowerShellScript(`
        $AppName = "${build}"

        while (Get-Process -Name $AppName -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowTitle}) {
          Get-Process -Name $AppName | Where-Object {$_.MainWindowTitle} | Select-Object -First 1 | ForEach-Object {$_.CloseMainWindow()}
        }
      `);
    } else {
      await runAppleScript(`
        tell application "System Events"
          tell process "${build}"
            repeat while window 1 exists
              click button 1 of window 1
            end repeat
          end tell
        end tell
      `);
    }
  }

  await open(isWin ? uppercaseWindowsDriveLetter(fileURLToPath(uri)) : uri, editorApp);
}

export function getRemoteProjectUrl(uri: string, reuseWindow: boolean) {
  const url = new URL(uri.replace("vscode-remote://", `${getBuildScheme()}://vscode-remote/`));
  if (reuseWindow) {
    url.searchParams.delete("windowId");
  } else {
    url.searchParams.set("windowId", "_blank");
  }
  return url.href;
}

export function openRemoteProjectInWindows(uri: string, workspace: boolean, reuseWindow: boolean) {
  const cli = getVSCodeCLI();
  if (workspace) {
    cli.openFileURISync(uri, reuseWindow);
  } else {
    cli.openFolderURISync(uri, reuseWindow);
  }
}
