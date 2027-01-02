import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import { createCli } from "./client";
import type { Cli } from "./client";
import { cliCandidates, findCli } from "./discovery";

export async function locateCli(): Promise<Cli | null> {
  const { cliPath } = getPreferenceValues<{ cliPath?: string }>();
  const binary = await findCli(cliCandidates(cliPath, homedir()));
  return binary ? createCli(binary) : null;
}
