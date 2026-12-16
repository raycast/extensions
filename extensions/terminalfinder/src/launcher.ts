import type { Application } from "@raycast/api";
import { homedir } from "node:os";
import path from "node:path";
import type { Terminal } from "./utils";

export type AppleScriptTarget = { kind: "finder" } | { kind: "path"; directory: string };

export interface AppleScriptCommand {
  script: string;
  args: string[];
}

export type LaunchAction =
  | { type: "open"; target: string; application?: string }
  | { type: "applescript"; script: string; args: string[] }
  | { type: "spawn-open"; args: string[] }
  | {
      type: "ghostty-new-window";
      appPath: string;
      directory: string;
      script: string;
      args: string[];
      fallbackArgs: string[];
    };

export function expandHomeDirectory(directory: string, homeDirectory = homedir()): string {
  if (directory === "~") {
    return homeDirectory;
  }

  if (directory.startsWith("~/")) {
    return path.join(homeDirectory, directory.slice(2));
  }

  return directory;
}

function buildFinderOrPathPrefix(target: AppleScriptTarget): { body: string; args: string[] } {
  if (target.kind === "finder") {
    return {
      body: `
        if application "Finder" is not running then
            return "Not running"
        end if

        tell application "Finder"
            set pathList to (quoted form of POSIX path of (folder of the front window as alias))
        end tell
      `,
      args: [],
    };
  }

  return {
    body: `
        set pathList to quoted form of (item 1 of argv)
    `,
    args: [expandHomeDirectory(target.directory)],
  };
}

function wrapAppleScript(body: string, hasArgs: boolean): string {
  if (!hasArgs) {
    return body;
  }

  return `on run argv
${body}
end run`;
}

export function buildTerminalAppleScript(target: AppleScriptTarget, openInNewWindow: boolean): AppleScriptCommand {
  const { body: prefix, args } = buildFinderOrPathPrefix(target);

  const scriptBody = openInNewWindow
    ? `${prefix}
        tell application "System Events"
            if not (exists (processes where name is "Terminal")) then
                do shell script "open -a Terminal " & pathList
            else
                tell application "Terminal"
                    do script ("cd " & pathList)
                    activate
                end tell
            end if
        end tell
    `
    : `${prefix}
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

  return {
    script: wrapAppleScript(scriptBody, args.length > 0),
    args,
  };
}

export function buildITermAppleScript(target: AppleScriptTarget, openInNewWindow: boolean): AppleScriptCommand {
  const { body: prefix, args } = buildFinderOrPathPrefix(target);

  const scriptBody = openInNewWindow
    ? `${prefix}
        tell application "System Events"
            -- some versions might identify as "iTerm2" instead of "iTerm"
            set isRunning to (exists (processes where name is "iTerm")) or (exists (processes where name is "iTerm2"))
        end tell

        tell application "iTerm"
            set hasNoWindows to ((count of windows) is 0)
            if isRunning or hasNoWindows then
                set targetWindow to (create window with default profile)
            else
                set targetWindow to first window
            end if
            select targetWindow
            activate

            tell targetWindow
                tell current session to write text "clear; cd " & pathList
            end tell
        end tell
    `
    : `${prefix}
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

  return {
    script: wrapAppleScript(scriptBody, args.length > 0),
    args,
  };
}

export function buildGhosttyNewWindowAppleScript(appPath: string, directory: string): AppleScriptCommand {
  const resolvedDirectory = expandHomeDirectory(directory);

  return {
    script: `on run argv
        set appPath to item 1 of argv
        set targetDir to item 2 of argv

        using terms from application "Ghostty"
            if application appPath is not running then
                return "not_running"
            end if

            tell application appPath
                set cfg to new surface configuration
                set initial working directory of cfg to targetDir
                new window with configuration cfg
                activate
                return "opened"
            end tell
        end using terms from
    end run`,
    args: [appPath, resolvedDirectory],
  };
}

export function getTerminalLaunchAction(
  terminal: Terminal,
  app: Pick<Application, "path" | "bundleId">,
  directory: string,
  openInNewWindow: boolean,
): LaunchAction {
  const resolvedDirectory = expandHomeDirectory(directory);

  if (!openInNewWindow) {
    return { type: "open", target: resolvedDirectory, application: app.path };
  }

  switch (terminal) {
    case "Terminal": {
      const command = buildTerminalAppleScript({ kind: "path", directory: resolvedDirectory }, true);
      return {
        type: "applescript",
        script: command.script,
        args: command.args,
      };
    }
    case "iTerm": {
      const command = buildITermAppleScript({ kind: "path", directory: resolvedDirectory }, true);
      return {
        type: "applescript",
        script: command.script,
        args: command.args,
      };
    }
    case "Warp": {
      const scheme = app.bundleId === "dev.warp.Warp-Preview" ? "warppreview" : "warp";
      return {
        type: "open",
        target: `${scheme}://action/new_window?path=${encodeURIComponent(resolvedDirectory)}`,
      };
    }
    case "Ghostty": {
      const command = buildGhosttyNewWindowAppleScript(app.path, resolvedDirectory);
      return {
        type: "ghostty-new-window",
        appPath: app.path,
        directory: resolvedDirectory,
        script: command.script,
        args: command.args,
        fallbackArgs: ["-n", "-a", app.path, "--args", `--working-directory=${resolvedDirectory}`],
      };
    }
    case "kitty":
      return {
        type: "spawn-open",
        args: ["-n", "-a", app.path, "--args", "--directory", resolvedDirectory],
      };
    case "WezTerm":
      return {
        type: "spawn-open",
        args: ["-n", "-a", app.path, "--args", "start", "--cwd", resolvedDirectory],
      };
    default:
      return { type: "open", target: resolvedDirectory, application: app.path };
  }
}
