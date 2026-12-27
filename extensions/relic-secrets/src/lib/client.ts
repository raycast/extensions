import { getPreferenceValues } from "@raycast/api";
import { resolveCliPath, runCli } from "./cli";
import { Relic } from "./relic";

export interface Settings {
  primaryAction?: "copy" | "paste";
  cliPath?: string;
}

export function cliPath(): string {
  return resolveCliPath(getPreferenceValues<Settings>().cliPath);
}

export const relic = new Relic(async (args, options) => runCli(cliPath(), args, options));
