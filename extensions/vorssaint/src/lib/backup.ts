import { execFile } from "child_process";
import { existsSync } from "fs";
import { join } from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const EXPORT_FLAG = "--export-settings";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** `Vorssaint Settings 2026-12-21.plist`, with ` (2)`, ` (3)`… when the name is taken. */
export function backupFileName(
  directory: string,
  now: Date = new Date(),
  exists: (path: string) => boolean = existsSync,
): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const base = `Vorssaint Settings ${date}`;
  let name = `${base}.plist`;
  for (let copy = 2; exists(join(directory, name)); copy++) {
    name = `${base} (${copy}).plist`;
  }
  return name;
}

/**
 * Writes a settings backup with the app's own `--export-settings FILE` flag,
 * the same file as the Export button in its Advanced settings. The second
 * process writes the file and exits, so it works while Vorssaint is running.
 */
export async function exportSettings(
  appPath: string,
  directory: string,
  now: Date = new Date(),
): Promise<string> {
  const destination = join(directory, backupFileName(directory, now));
  const executable = join(appPath, "Contents", "MacOS", "Vorssaint");
  await execFileAsync(executable, [EXPORT_FLAG, destination], {
    timeout: 20000,
  });
  if (!existsSync(destination)) {
    throw new Error("Vorssaint did not write the backup file.");
  }
  return destination;
}
