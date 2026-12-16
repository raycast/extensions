import type { Application } from "@raycast/api";
import type { Terminal } from "./utils";

export type AppleScriptTarget = { kind: "finder" } | { kind: "path"; directory: string };

export type LaunchAction =
  | { type: "open"; target: string; application?: string }
  | { type: "applescript"; script: string }
  | { type: "spawn-open"; args: string[] }
  | {
      type: "ghostty-new-window";
      appPath: string;
      directory: string;
      script: string;
      fallbackArgs: string[];
    };

export function escapeAppleScriptString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function buildFinderOrPathPrefix(target: AppleScriptTarget): string {
  if (target.kind === "finder") {
    return `
        if application "Finder" is not running then
            return "Not running"
        end if

        tell application "Finder"
            set pathList to (quoted form of POSIX path of (folder of the front window as alias))
        end tell
    `;
  }

  return `
        set pathList to quoted form of "${escapeAppleScriptString(target.directory)}"
    `;
}

export function buildTerminalAppleScript(target: AppleScriptTarget, openInNewWindow: boolean): string {
  const prefix = buildFinderOrPathPrefix(target);

  if (openInNewWindow) {
    return `${prefix}
        tell application "System Events"
            if not (exists (processes where name is "Terminal")) then
                do shell script "open -a Terminal " & pathList
            else
                tell application "Terminal"
                    activate
                    do script ("cd " & pathList)
                end tell
            end if
        end tell
    `;
  }

  return `${prefix}
        tell application "System Events"
            if not (exists (processes where name is "Terminal")) then
                do shell script "open -a Terminal " & pathList
            else
                tell application "Terminal"
                activate
                if (count of windows) is 0 then
                    do script ("cd " & pathList)
                else
                    tell application "System Events" to tell process "Terminal.app" to keystroke "t" using command down
                    delay 1
                    do script ("cd " & pathList) in first window
                end if
                end tell
            end if
        end tell
    `;
}

export function buildITermAppleScript(target: AppleScriptTarget, openInNewWindow: boolean): string {
  const prefix = buildFinderOrPathPrefix(target);

  if (openInNewWindow) {
    return `${prefix}
        tell application "System Events"
            -- some versions might identify as "iTerm2" instead of "iTerm"
            set isRunning to (exists (processes where name is "iTerm")) or (exists (processes where name is "iTerm2"))
        end tell

        tell application "iTerm"
            activate
            set hasNoWindows to ((count of windows) is 0)
            if isRunning or hasNoWindows then
                set targetWindow to (create window with default profile)
            else
                set targetWindow to first window
            end if
            select targetWindow

            tell targetWindow
                tell current session to write text "clear; cd " & pathList
            end tell
        end tell
    `;
  }

  return `${prefix}
        tell application "System Events"
            -- some versions might identify as "iTerm2" instead of "iTerm"
            set isRunning to (exists (processes where name is "iTerm")) or (exists (processes where name is "iTerm2"))
        end tell

        tell application "iTerm"
            activate
            set hasNoWindows to ((count of windows) is 0)
            if isRunning and hasNoWindows then
                create window with default profile
            end if
            select first window

            tell the first window
            if isRunning and hasNoWindows is false then
                create tab with default profile
            end if
            tell current session to write text "clear; cd " & pathList
            end tell
        end tell
    `;
}

export function buildGhosttyNewWindowAppleScript(appPath: string, directory: string): string {
  const escapedAppPath = escapeAppleScriptString(appPath);
  const escapedDirectory = escapeAppleScriptString(directory);

  return `
        if application "${escapedAppPath}" is not running then
            return "not_running"
        end if

        tell application "${escapedAppPath}"
            activate
            set cfg to new surface configuration
            set initial working directory of cfg to "${escapedDirectory}"
            new window with configuration cfg
            return "opened"
        end tell
    `;
}

export function getTerminalLaunchAction(
  terminal: Terminal,
  app: Pick<Application, "path" | "bundleId">,
  directory: string,
  openInNewWindow: boolean,
): LaunchAction {
  if (!openInNewWindow) {
    return { type: "open", target: directory, application: app.path };
  }

  switch (terminal) {
    case "Terminal":
      return {
        type: "applescript",
        script: buildTerminalAppleScript({ kind: "path", directory }, true),
      };
    case "iTerm":
      return {
        type: "applescript",
        script: buildITermAppleScript({ kind: "path", directory }, true),
      };
    case "Warp": {
      const scheme = app.bundleId === "dev.warp.Warp-Preview" ? "warppreview" : "warp";
      return {
        type: "open",
        target: `${scheme}://action/new_window?path=${encodeURIComponent(directory)}`,
      };
    }
    case "Ghostty":
      return {
        type: "ghostty-new-window",
        appPath: app.path,
        directory,
        script: buildGhosttyNewWindowAppleScript(app.path, directory),
        fallbackArgs: ["-n", "-a", app.path, "--args", `--working-directory=${directory}`],
      };
    case "kitty":
      return {
        type: "spawn-open",
        args: ["-n", "-a", app.path, "--args", "--directory", directory],
      };
    case "WezTerm":
      return {
        type: "spawn-open",
        args: ["-n", "-a", app.path, "--args", "start", "--cwd", directory],
      };
    default:
      return { type: "open", target: directory, application: app.path };
  }
}
