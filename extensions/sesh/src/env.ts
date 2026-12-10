import { getPreferenceValues } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";

export function getEnv() {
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
