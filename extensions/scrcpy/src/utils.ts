import { getPreferenceValues } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";

function expandHome(directory: string): string {
  if (directory === "~") return homedir();
  return directory.startsWith("~/") ? join(homedir(), directory.slice(2)) : directory;
}

type Preferences = {
  adbDir: string;
  scrcpyDir: string;
};

export function getAdbDir(): string {
  const { adbDir } = getPreferenceValues<Preferences>();

  return adbDir ? expandHome(adbDir) : join(homedir(), "Library/Android/sdk/platform-tools");
}

export function getScrcpyDir(): string {
  const { scrcpyDir } = getPreferenceValues<Preferences>();

  return scrcpyDir ? expandHome(scrcpyDir) : process.arch === "arm64" ? "/opt/homebrew/bin" : "/usr/local/bin";
}
