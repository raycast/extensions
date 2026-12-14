import { getPreferenceValues } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { shellQuote } from "./shell";

const terminalAppTitles: Record<Preferences["terminalApp"], string> = {
  terminal: "Terminal",
  ghostty: "Ghostty",
  iterm: "iTerm2",
  rex: "Rex",
};

export async function openTerminalAtPathWithCommand(
  path: string,
  command: string,
): Promise<void> {
  const { terminalApp } = getPreferenceValues<Preferences>();
  try {
    await runAppleScript(
      `on run argv
        set workingDir to item 1 of argv
        set shellCommand to item 2 of argv
        ${terminalScripts[terminalApp]}
      end run`,
      [path, `cd ${shellQuote(path)} && ${command}`],
    );
  } catch {
    throw new Error(
      `Unable to open ${terminalAppTitles[terminalApp]}. Check the Terminal App preference.`,
    );
  }
}

const terminalScripts: Record<Preferences["terminalApp"], string> = {
  terminal: `tell application "Terminal"
    activate
    do script shellCommand
  end tell`,
  // Initial input keeps the shell open after Codex exits.
  ghostty: `tell application "Ghostty"
    activate
    new window with configuration {initial working directory:workingDir, initial input:(shellCommand & linefeed)}
  end tell`,
  iterm: `tell application "iTerm"
    activate
    set newWindow to (create window with default profile)
    tell current session of newWindow to write text shellCommand
  end tell`,
  rex: `tell application id "com.superlogical.rex"
    activate
    run command shellCommand at workingDir
  end tell`,
};
