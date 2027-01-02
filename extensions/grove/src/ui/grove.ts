import { environment, getPreferenceValues, open } from "@raycast/api";
import * as path from "node:path";
import { CONFIG_FILE_NAME, loadConfig } from "../core/config";
import { RefreshResult } from "../core/index/service";
import { GroveLog } from "../core/log";

/** Where grove.json, index.json, history.json, tools.json and grove.log live. */
export function dataDir(): string {
  return environment.supportPath;
}

export function preferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

export function groveLog(): GroveLog {
  return new GroveLog(dataDir());
}

/** grove.json's path; writes the default file first when there is none. */
export function configFilePath(): string {
  loadConfig(dataDir());
  return path.join(dataDir(), CONFIG_FILE_NAME);
}

export async function openConfigFile(): Promise<void> {
  await open(configFilePath());
}

/** "8,012 items in 7.9 s". */
export function describeRefresh(result: RefreshResult): string {
  const items = result.snapshot?.items.length ?? 0;
  return `${items.toLocaleString()} item${items === 1 ? "" : "s"} in ${(result.elapsedMs / 1000).toFixed(1)} s`;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
