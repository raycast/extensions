import { Cli, CliType, Shell, ShellHistory, Terminal } from "../types/types";
import path from "path";
import os from "os";
import readLastLines from "read-last-lines";
import { historyTimestamp, maxLines, removeDuplicates } from "../types/preferences";
import { captureException, Icon, open, showToast, Toast, trash } from "@raycast/api";
import { ITERM2, TERMINAL } from "./constants";
import { runAppleScript } from "@raycast/utils";
import shellQuote from "shell-quote";
import { showCustomHud, truncate } from "./common-utils";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

export const defaultZshHistoryFilePath = path.join(os.homedir(), ".zsh_history");
export const defaultBashHistoryFilePath = path.join(os.homedir(), ".bash_history");
export const defaultFishHistoryFilePath = path.join(os.homedir(), ".local/share/fish/fish_history");
export const defaultNushellAppSupportDir = path.join(os.homedir(), "Library/Application Support/nushell");
export const defaultNushellConfigDir = path.join(
  process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
  "nushell",
);
export const defaultNushellHistoryFilePath = path.join(defaultNushellAppSupportDir, "history.txt");

const cacheHistoryFilePaths: Record<Shell, string | undefined> = {
  [Shell.ZSH]: undefined,
  [Shell.BASH]: undefined,
  [Shell.FISH]: undefined,
  [Shell.NUSHELL]: undefined,
};

export function getShellHistoryPath(shell: Shell): string | undefined {
  if (!cacheHistoryFilePaths[shell]) {
    cacheHistoryFilePaths[shell] = getShellHistoryFilePath(shell);
  }
  return cacheHistoryFilePaths[shell];
}

export function getShellHistoryFilePath(shell: Shell) {
  let shellHistoryPath: string | undefined;
  if (shell === Shell.ZSH || shell === Shell.BASH) {
    try {
      const shellCommand = shell === Shell.ZSH ? "zsh" : "bash";
      const result = spawnSync(shellCommand, ["-i", "-c", "'echo $HISTFILE'"], { encoding: "utf8", shell: true });
      if (result.error) {
        throw result.error;
      }
      if (result.status !== 0) {
        throw new Error(`Shell exited with code ${result.status}: ${result.stderr}`);
      }
      const historyFilePath = result.stdout.trim();
      if (historyFilePath.length <= 0) {
        throw new Error("Shell history file path is empty");
      }
      shellHistoryPath = historyFilePath;
    } catch (e) {
      if (e instanceof Error) {
        console.error("Error getting shell history file path:", e.message);
      }
      shellHistoryPath = shell === Shell.ZSH ? defaultZshHistoryFilePath : defaultBashHistoryFilePath;
    }
  } else if (shell === Shell.FISH) {
    shellHistoryPath = defaultFishHistoryFilePath;
  } else if (shell === Shell.NUSHELL) {
    shellHistoryPath = getNushellHistoryFilePath();
  }
  return shellHistoryPath;
}

function getNushellHistoryFilePath(): string {
  const nuExecutables = ["nu", "/opt/homebrew/bin/nu", "/usr/local/bin/nu"];
  for (const executable of nuExecutables) {
    try {
      const result = spawnSync(executable, ["-c", "$nu.history-path"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${process.env.PATH || ""}:/opt/homebrew/bin:/usr/local/bin`,
        },
      });
      if (!result.error && result.status === 0) {
        const historyPath = result.stdout.trim();
        if (historyPath && fs.existsSync(historyPath)) {
          return historyPath;
        }
      }
    } catch {
      // Ignore and fall back to standard locations
    }
  }

  const candidates = [
    path.join(defaultNushellAppSupportDir, "history.sqlite3"),
    path.join(defaultNushellAppSupportDir, "history.txt"),
    path.join(defaultNushellConfigDir, "history.sqlite3"),
    path.join(defaultNushellConfigDir, "history.txt"),
  ];

  const existing = candidates
    .filter((candidate) => fs.existsSync(candidate))
    .map((candidate) => ({
      path: candidate,
      mtimeMs: fs.statSync(candidate).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  return existing[0]?.path ?? defaultNushellHistoryFilePath;
}

export async function clearShellHistory(shell: Shell) {
  const shellPath = getShellHistoryPath(shell);
  if (shellPath) {
    await trash(shellPath);
    cacheHistoryFilePaths[shell] = undefined;
  } else {
    console.error("Shell path not found");
  }
}

export const getShellIcon = (shell: Shell) => {
  switch (shell) {
    case Shell.ZSH:
      return "zsh.png";
    case Shell.BASH:
      return "bash.png";
    case Shell.FISH:
      return "fish.png";
    case Shell.NUSHELL:
      return "nushell.png";
    default:
      return "shell-history-icon.png";
  }
};

export async function getShellHistoryZshFromFiles(maxLineCount: number = parseInt(maxLines, 10)) {
  try {
    const zshHistoryFilePath = getShellHistoryPath(Shell.ZSH);
    if (!zshHistoryFilePath) {
      return [];
    }
    const commands = await readLastLines.read(zshHistoryFilePath, maxLineCount);
    const history = parseZshShellHistory(commands, Shell.ZSH);
    return removeDuplicates ? removeArrayDuplicates(history.reverse()) : history.reverse();
  } catch (e) {
    console.error("Error reading zsh history file:", e);
  }
  return [];
}

export async function getShellHistoryBashFromFiles(maxLineCount: number = parseInt(maxLines, 10)) {
  try {
    const bashHistoryFilePath = getShellHistoryPath(Shell.BASH);
    if (!bashHistoryFilePath) {
      return [];
    }
    const commands = await readLastLines.read(bashHistoryFilePath, maxLineCount);
    const history = parseBashShellHistory(commands, Shell.BASH);
    return removeDuplicates ? removeArrayDuplicates(history.reverse()) : history.reverse();
  } catch (e) {
    console.error("Error reading bash history file:", e);
  }
  return [];
}

export async function getShellHistoryFishFromFiles(maxLineCount: number = parseInt(maxLines, 10)) {
  try {
    const fishHistoryFilePath = getShellHistoryPath(Shell.FISH);
    if (!fishHistoryFilePath) {
      return [];
    }
    const commands = await readLastLines.read(fishHistoryFilePath, maxLineCount);
    const history = parseFishShellHistory(commands, Shell.FISH);
    return removeDuplicates ? removeArrayDuplicates(history.reverse()) : history.reverse();
  } catch (e) {
    console.error("Error reading fish history file:", e);
  }
  return [];
}

export type NushellHistorySource =
  | { type: "none" }
  | { type: "sqlite"; path: string }
  | { type: "plain"; path: string };

export type NushellSqliteRow = {
  command_line?: unknown;
  start_timestamp?: unknown;
};

export function getNushellSafeLimit(maxLineCount: number = parseInt(maxLines, 10)): number {
  return Math.max(1, Math.floor(Number.isFinite(maxLineCount) ? maxLineCount : 500));
}

export function getNushellHistorySource(): NushellHistorySource {
  cacheHistoryFilePaths[Shell.NUSHELL] = undefined;
  const nushellHistoryFilePath = getShellHistoryPath(Shell.NUSHELL);
  if (!nushellHistoryFilePath || !fs.existsSync(nushellHistoryFilePath)) {
    return { type: "none" };
  }
  return isSqliteHistoryFile(nushellHistoryFilePath)
    ? { type: "sqlite", path: nushellHistoryFilePath }
    : { type: "plain", path: nushellHistoryFilePath };
}

export async function getNushellPlainHistoryFromFile(
  filePath: string,
  maxLineCount: number = parseInt(maxLines, 10),
): Promise<ShellHistory[]> {
  try {
    const commands = await readLastLines.read(filePath, getNushellSafeLimit(maxLineCount));
    const ordered = parseNushellPlainHistory(commands, Shell.NUSHELL).reverse();
    return removeDuplicates ? removeArrayDuplicates(ordered) : ordered;
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    throw e;
  }
}

export function buildNushellSqliteQuery(maxLineCount: number = parseInt(maxLines, 10)): string {
  const safeLimit = getNushellSafeLimit(maxLineCount);
  return `SELECT command_line, start_timestamp FROM history WHERE command_line IS NOT NULL AND TRIM(command_line) != '' ORDER BY id DESC LIMIT ${safeLimit}`;
}

export function parseNushellSqliteRows(rows: NushellSqliteRow[], shell: Shell = Shell.NUSHELL): ShellHistory[] {
  const history: ShellHistory[] = [];
  for (const row of rows) {
    const command = typeof row.command_line === "string" ? row.command_line.trim() : "";
    if (!command) {
      continue;
    }
    const rawTs = typeof row.start_timestamp === "number" ? row.start_timestamp : undefined;
    const timestamp = rawTs && rawTs > 0 ? (rawTs < 1e12 ? rawTs * 1000 : rawTs) : undefined;
    history.push({
      command,
      timestamp,
      shell,
      cli: parseCliTool(command),
    });
  }
  return removeDuplicates ? removeArrayDuplicates(history) : history;
}

function isSqliteHistoryFile(filePath: string): boolean {
  if (filePath.endsWith(".sqlite3") || filePath.endsWith(".db")) {
    return true;
  }
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const header = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, header, 0, 16, 0);
      return bytesRead === 16 && header.toString("utf8") === "SQLite format 3\0";
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") {
      return false;
    }
    throw e;
  }
}

export function decodeNushellPlainEntry(line: string): string {
  return line.replace(/<(\\+)n>/g, (_, slashes: string) =>
    slashes.length === 1 ? "\n" : `<${"\\".repeat(slashes.length - 1)}n>`,
  );
}

export function parseNushellPlainHistory(content: string, shell: Shell): ShellHistory[] {
  const history: ShellHistory[] = [];
  content.split(/\r?\n/).forEach((line) => {
    if (line.trim() === "") {
      return;
    }
    const command = decodeNushellPlainEntry(line).trim();
    if (!command) {
      return;
    }
    history.push({
      command,
      timestamp: undefined,
      shell,
      cli: parseCliTool(command),
    });
  });
  return history;
}

function parseZshShellHistory(content: string, shell: Shell): ShellHistory[] {
  let history: ShellHistory[] = [];

  if (historyTimestamp) {
    history = parseZshShellHistoryWithTimestamp(content, shell);
  } else {
    history = parseZshShellHistoryWithoutTimestamp(content, shell);
  }

  // double check if the history is not parsed correctly
  if (history.length === 1 && content.split("\n").length > 1) {
    history = parseZshShellHistoryWithoutTimestamp(content, shell);
  }

  return history;
}

function parseZshShellHistoryWithTimestamp(content: string, shell: Shell): ShellHistory[] {
  const history: ShellHistory[] = [];
  let commandBuffer: string = "";
  let timestamp: number | undefined = undefined;

  const lines = content.split("\n").filter((line) => line.trim() !== "");
  lines.forEach((line) => {
    const match = line.match(/^:\s*(\d+):\d+;(.*)$/);

    if (match) {
      if (commandBuffer) {
        history.push({
          command: commandBuffer.trim(),
          timestamp: timestamp,
          shell: shell,
          cli: parseCliTool(commandBuffer.trim()),
        });
      }
      timestamp = parseInt(match[1], 10) * 1000;
      commandBuffer = match[2];
    } else {
      commandBuffer += "\n" + line;
    }
  });

  if (commandBuffer) {
    history.push({
      command: commandBuffer.trim(),
      timestamp: timestamp,
      shell: shell,
      cli: parseCliTool(commandBuffer.trim()),
    });
  }
  return history;
}

function parseZshShellHistoryWithoutTimestamp(content: string, shell: Shell): ShellHistory[] {
  const history: ShellHistory[] = [];
  content
    .split("\n")
    .filter((line) => line.trim() !== "")
    .forEach((line) => {
      const match = line.match(/^:\s*(\d+):\d+;(.*)$/);
      if (match) {
        history.push({
          command: match[2].trim(),
          timestamp: parseInt(match[1], 10) * 1000,
          shell: shell,
          cli: parseCliTool(match[2].trim()),
        });
      } else {
        history.push({
          command: line.trim(),
          timestamp: undefined,
          shell: shell,
          cli: parseCliTool(line.trim()),
        });
      }
    });
  return history;
}

function parseBashShellHistory(content: string, shell: Shell): ShellHistory[] {
  const history: ShellHistory[] = [];
  const commands = content.split("\n").filter((line) => line.trim() !== "");

  commands.forEach((line) => {
    history.push({
      command: line.trim(),
      timestamp: undefined,
      shell: shell,
      cli: parseCliTool(line.trim()),
    });
  });

  return history;
}

function parseFishShellHistory(content: string, shell: Shell): ShellHistory[] {
  const history: ShellHistory[] = [];

  const entries = content.trim().split(/(?=- cmd:)/);

  for (const entry of entries) {
    const cmdMatch = /- cmd: (.+)/.exec(entry);
    const whenMatch = /when: (\d+)/.exec(entry);

    if (cmdMatch && whenMatch) {
      const command = cmdMatch[1].trim();
      const timestamp = parseInt(whenMatch[1], 10) * 1000;

      const commandHistory = {
        command: command,
        timestamp: timestamp,
        shell: shell,
        cli: parseCliTool(command.trim()),
      };

      history.push(commandHistory);
    }
  }

  return removeDuplicates ? removeArrayDuplicates(history.reverse()) : history.reverse();
}

function removeArrayDuplicates(history: ShellHistory[]) {
  const uniqueCommands = new Set<string>();
  return history.filter((entry) => {
    if (uniqueCommands.has(entry.command)) {
      return false;
    } else {
      uniqueCommands.add(entry.command);
      return true;
    }
  });
}

export const runShellCommand = async (command: string, terminal: Terminal) => {
  let ret;
  try {
    await open(terminal.application.path);
    if (terminal.supportInput) {
      const script = runCommandInTerminalScript(command, terminal);
      ret = await runAppleScript(script);
    } else {
      ret = await runAppleScript(pressDownEnterScript(command, terminal));
    }
  } catch (e) {
    captureException(e);
    ret = e;
  }
  if (ret) {
    await showToast({ title: String(ret), style: Toast.Style.Failure });
  } else {
    await showCustomHud(`🚀 Run '${command}' in ${terminal.application.name}`);
  }
};

function runCommandInTerminalScript(command: string, terminal: Terminal) {
  let script: string;
  switch (terminal.application.path) {
    case TERMINAL:
      script = `
try
	tell application "${terminal.application.name}"
		activate
		if (count of windows) is 0 then
			do script "${command}"
		else
			do script "${command}" in window 1
		end if
	end tell
	return ""
on error errMsg
	return errMsg
end try
      `;
      break;
    case ITERM2:
      script = `
tell application "${terminal.application.name}"
	activate
	try
		set currentWindow to current window
		tell current session of currentWindow
			write text "${command}"
		end tell
	on error
		create window with default profile
		tell current session of current window
			write text "${command}"
		end tell
	end try
end tell
      `;
      break;
    default:
      script = "";
      break;
  }
  return script;
}

function pressDownEnterScript(command: string, term: Terminal) {
  const safeCmd = command.replace(/"/g, '\\"');
  return `
tell application "${term.application.name}"
  activate
  delay 0.3
  set the clipboard to "${safeCmd}"
  tell application "System Events"
    key code 9 using {command down}
    delay 0.1
    key code 36
  end tell
end tell
`;
}

export const getCliIcon = (cliType: CliType | undefined) => {
  switch (cliType) {
    case CliType.CliTool:
      return Icon.Stars;
    case CliType.Operation:
      return Icon.PlusMinusDivideMultiply;
    case CliType.Comment:
      return Icon.Hashtag;
    default:
      return Icon.QuestionMark;
  }
};

export function parseCliTool(command: string): Cli[] {
  try {
    const parsedEntries = shellQuote.parse(command);
    return parseToCliArray(parsedEntries);
  } catch (e) {
    console.error(e);
  }
  return [];
}

export function parseToCliArray(arr: (string | { op?: string; comment?: string })[]): Cli[] {
  return arr.map((item) => {
    if (typeof item === "string") {
      return {
        type: CliType.CliTool,
        command: truncate(item),
      };
    } else if (typeof item === "object" && item !== null) {
      if (item.op) {
        return {
          type: CliType.Operation,
          command: truncate(item.op),
        };
      } else if (item.comment) {
        return {
          type: CliType.Comment,
          command: truncate(item.comment),
        };
      }
    }
    return {
      type: CliType.Unknown,
      command: String(item),
    };
  });
}
