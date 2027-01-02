import { join } from "node:path";
import { versionDocument } from "./documents";
import { runJson } from "./run";
import { versionArguments } from "./arguments";

export const SUPPORTED_CONTRACT = 1;

const PROBE_TIMEOUT_MS = 5_000;
const BUNDLED_CLI = "Applications/FrameHarbor.app/Contents/Helpers/frameharbor";

export function cliCandidates(preference: string | undefined, home: string): string[] {
  return [
    ...(preference ? [preference] : []),
    `/${BUNDLED_CLI}`,
    join(home, BUNDLED_CLI),
    "/opt/homebrew/bin/frameharbor",
    "/usr/local/bin/frameharbor",
    join(home, ".cargo/bin/frameharbor"),
    join(home, ".local/bin/frameharbor"),
  ];
}

export async function isCompatible(binary: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PROBE_TIMEOUT_MS);
    const { contract } = await runJson(binary, versionArguments(), versionDocument, signal);
    return contract === SUPPORTED_CONTRACT;
  } catch {
    return false;
  }
}

export async function findCli(candidates: string[], probe = isCompatible): Promise<string | null> {
  for (const candidate of candidates) {
    if (await probe(candidate)) return candidate;
  }
  return null;
}
