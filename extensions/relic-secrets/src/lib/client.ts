import { getPreferenceValues } from "@raycast/api";
import { resolveCliPath, runCli } from "./cli";
import { Relic } from "./relic";

export function cliPath(): string {
  return resolveCliPath(getPreferenceValues<Preferences>().cliPath);
}

export const relic = new Relic(async (args, options) => runCli(cliPath(), args, options));
