import { getPreferenceValues } from "@raycast/api";
import { execFile, ExecFileException } from "child_process";
import { homedir } from "os";
import { join } from "path";

export const isWindows = process.platform === "win32";

export const REFRESH_KEY = isWindows ? "Ctrl+R" : "⌘R";

function getEnv(): NodeJS.ProcessEnv {
  if (isWindows) {
    // Raycast omits ProgramData, and Windows OpenSSH exits silently without it, so Rex can't reach its hosts
    return {
      ...process.env,
      ProgramData:
        process.env.ProgramData ?? process.env.ALLUSERSPROFILE ?? `${process.env.SystemDrive ?? "C:"}\\ProgramData`,
    };
  }

  const { environmentPath } = getPreferenceValues<Preferences>();

  const patchedWithoutDuplicates = new Set([
    ...(process.env.PATH?.split(":") ?? []),
    ...(environmentPath?.split(":") ?? []),
    join(homedir(), ".local", "bin"),
  ]);

  const pathString = Array.from(patchedWithoutDuplicates).join(":");

  const env = Object.assign({}, process.env, {
    PATH: pathString,
    LANG: "en_US.UTF-8",
    LC_ALL: "en_US.UTF-8",
  });

  return env;
}

type Callback = (error: ExecFileException | null, stdout: string, stderr: string) => void;

export function run(file: string, args: string[], callback: Callback) {
  execFile(file, args, { env: getEnv(), windowsHide: true }, callback);
}
