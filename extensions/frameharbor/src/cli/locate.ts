import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import { createCli } from "./client";
import type { Cli } from "./client";
import { discoverCli } from "./discovery";

export type LocateResult =
  | { status: "found"; cli: Cli }
  | { status: "not_found" }
  | { status: "invalid_preference"; path: string; reason: string };

export async function locateCli(): Promise<LocateResult> {
  const { cliPath } = getPreferenceValues<Preferences>();
  const result = await discoverCli(cliPath, homedir());
  return result.status === "found" ? { status: "found", cli: createCli(result.binary) } : result;
}
