import { open } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { type SpawnOptions, execFile, spawn } from "child_process";
import fs from "fs";
import { isMac, isWindows } from "@/lib/platform";
import { getSettings } from "@/lib/preferences";
import { sessionModel } from "@/lib/sessions";
import { getSpawnEnv } from "@/lib/shell-env";

/** Starts a detached program and resolves once it is running, or rejects if it cannot start. */
function spawnDetached(file: string, args: string[], options: SpawnOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { ...options, detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

/** Quotes one argument for a POSIX shell. */
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Quotes one argument for PowerShell. */
function psQuote(value: string): string {
  // PowerShell also treats the typographic single quotes as quote characters.
  return `'${value.replace(/['\u2018\u2019\u201A\u201B]/g, (quote) => quote + quote)}'`;
}

/** Runs AppleScript with its values passed as arguments, never spliced into the script. */
async function osascript(lines: string[], args: string[]): Promise<void> {
  await runAppleScript(["on run argv", ...lines, "end run"].join("\n"), args);
}

/**
 * Opens `unharnessed -r <session file>` in the chosen terminal, in the session's folder.
 * The full session path avoids the "session belongs to another project" check, and the
 * session's own model is passed on: without `--model`, Unharnessed resumes on its default model.
 */
export async function resumeInTerminal(sessionFile: string, cwd: string): Promise<void> {
  const { binary, terminal } = getSettings();
  if (!fs.existsSync(sessionFile)) throw new Error(`Session file not found: ${sessionFile}`);
  const folder = cwd && fs.existsSync(cwd) ? cwd : undefined;
  const model = await sessionModel(sessionFile);
  const resumeArgs = [...(model ? ["--model", model] : []), "-r", sessionFile];

  if (isWindows) {
    if (terminal === "powershell") {
      const command = `${folder ? `Set-Location -LiteralPath ${psQuote(folder)}; ` : ""}& ${[binary, ...resumeArgs].map(psQuote).join(" ")}`;
      await spawnDetached("powershell.exe", ["-NoExit", "-Command", command], { cwd: folder });
      return;
    }
    // Windows Terminal reads ";" as a command separator: escape it in values.
    const escape = (value: string) => value.replace(/;/g, "\\;");
    const args = [...(folder ? ["-d", escape(folder)] : []), ...[binary, ...resumeArgs].map(escape)];
    await spawnDetached("wt.exe", args);
    return;
  }

  if (!isMac) throw new Error("Resuming in a terminal is supported on macOS and Windows.");
  const env = await getSpawnEnv();
  const command = `${folder ? `cd ${shellQuote(folder)} && ` : ""}${[binary, ...resumeArgs].map(shellQuote).join(" ")}`;

  if (terminal === "iterm") {
    await osascript(
      [
        'tell application "iTerm"',
        "activate",
        "set newWindow to (create window with default profile)",
        "tell current session of newWindow to write text (item 1 of argv)",
        "end tell",
      ],
      [command],
    );
    return;
  }
  if (terminal === "terminal") {
    await osascript(['tell application "Terminal"', "activate", "do script (item 1 of argv)", "end tell"], [command]);
    return;
  }
  // Ghostty: a new instance running the command; -e takes the rest of the arguments.
  const args = [
    "-na",
    "Ghostty",
    "--args",
    ...(folder ? [`--working-directory=${folder}`] : []),
    "-e",
    binary,
    ...resumeArgs,
  ];
  await new Promise<void>((resolve, reject) => {
    execFile("open", args, { env }, (error) => (error ? reject(error) : resolve()));
  });
}

/**
 * Exports a session to an HTML transcript and opens it. This only reads the session
 * file, so it works while a run still holds the session and resuming is refused.
 */
export async function openTranscript(sessionFile: string, output: string): Promise<void> {
  const { binary } = getSettings();
  if (!fs.existsSync(sessionFile)) throw new Error(`Session file not found: ${sessionFile}`);
  const env = await getSpawnEnv();
  await new Promise<void>((resolve, reject) => {
    execFile(
      binary,
      ["session", "export", sessionFile, output],
      { env, timeout: 60_000, windowsHide: true },
      (error, _stdout, stderr) => (error ? reject(new Error(stderr.trim() || error.message)) : resolve()),
    );
  });
  await open(output);
}

/** The app projects open in: the Editor preference, else VS Code. */
export function editorName(): string {
  return getSettings().editor?.name ?? "VS Code";
}

/** Opens a folder in the Editor preference's app, else in VS Code through its URL handler (macOS and Windows). */
export async function openInEditor(folder: string): Promise<void> {
  const editor = getSettings().editor;
  if (editor) return open(folder, editor);
  const segments = folder.replace(/\\/g, "/").split("/").filter(Boolean);
  // Encode each segment ("#" and "?" included), keeping a Windows drive's colon.
  const encoded = segments.map((segment, index) =>
    index === 0 && /^[A-Za-z]:$/.test(segment) ? segment : encodeURIComponent(segment),
  );
  await open(`vscode://file/${encoded.join("/")}`);
}

/** A macOS notification; a no-op elsewhere. */
export async function notify(title: string, message: string): Promise<void> {
  if (!isMac) return;
  await osascript(["display notification (item 2 of argv) with title (item 1 of argv)"], [title, message]);
}
