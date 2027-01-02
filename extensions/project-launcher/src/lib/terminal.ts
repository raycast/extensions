import { open, type Application } from "@raycast/api";
import { spawn } from "child_process";
import path from "path";

/**
 * Windows Terminal takes its starting directory as a flag; passing the directory
 * as a positional argument makes it treat the path as a command line instead.
 */
const WINDOWS_TERMINAL_APPS = new Set(["wt.exe", "windowsterminal.exe", "windowsterminalpreview.exe"]);

/**
 * Other Windows terminals (and the classic shells) do not accept a directory
 * argument at all — `cmd.exe <dir>` tries to run the directory as a command —
 * but they start in the working directory they inherit, so they are spawned with
 * `cwd` set to the project.
 */
const WORKING_DIRECTORY_TERMINALS = new Set([
  "cmd.exe",
  "powershell.exe",
  "pwsh.exe",
  "alacritty.exe",
  "wezterm.exe",
  "wezterm-gui.exe",
  "mintty.exe",
  "git-bash.exe",
  "conemu.exe",
  "conemu64.exe",
  "tabby.exe",
  "hyper.exe",
]);

/**
 * Launches the configured terminal in `directory`.
 *
 * macOS terminals take the directory as an argument, which is what `open` does.
 * Windows terminals are started as a detached process instead: Windows Terminal
 * gets `-d <directory>`, everything else just inherits the directory.
 */
export async function launchTerminal(directory: string, terminal?: Application): Promise<void> {
  const executable = terminal?.path;
  const name = executable ? path.basename(executable).toLowerCase() : undefined;

  if (executable && process.platform === "win32") {
    if (WINDOWS_TERMINAL_APPS.has(name ?? "")) {
      await spawnDetached(executable, ["-d", directory]);
      return;
    }

    if (WORKING_DIRECTORY_TERMINALS.has(name ?? "")) {
      await spawnDetached(executable, [], directory);
      return;
    }
  }

  await open(directory, terminal);
}

/** Spawns a detached process, optionally starting it in `directory`. */
function spawnDetached(executable: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, detached: true, stdio: "ignore" });

    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
