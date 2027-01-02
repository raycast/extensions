import { join } from "node:path";
import { versionArguments } from "./arguments";
import { versionDocument } from "./documents";
import { describeError, isAbort } from "./errors";
import { runJson } from "./run";

export const SUPPORTED_CONTRACT = 1;

const PROBE_TIMEOUT_MS = 5_000;
const BUNDLED_CLI = "Applications/FrameHarbor.app/Contents/Helpers/frameharbor";

export type ProbeResult = { ok: true } | { ok: false; reason: string };

export type DiscoveryResult =
  | { status: "found"; binary: string }
  | { status: "not_found" }
  | { status: "invalid_preference"; path: string; reason: string };

export function cliCandidates(preference: string | undefined, home: string): string[] {
  const configured = preference?.trim();
  if (configured) return [configured];
  return [
    `/${BUNDLED_CLI}`,
    join(home, BUNDLED_CLI),
    "/opt/homebrew/bin/frameharbor",
    "/usr/local/bin/frameharbor",
    join(home, ".cargo/bin/frameharbor"),
    join(home, ".local/bin/frameharbor"),
  ];
}

export async function probeCli(binary: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<ProbeResult> {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    const { contract } = await runJson(binary, versionArguments(), versionDocument, signal);
    if (contract === SUPPORTED_CONTRACT) return { ok: true };
    return {
      ok: false,
      reason: `Expected CLI contract v${SUPPORTED_CONTRACT}, found v${contract}.`,
    };
  } catch (error) {
    if (isAbort(error) || (error instanceof Error && error.name === "TimeoutError")) {
      return { ok: false, reason: "Timed out checking the CLI version." };
    }
    return { ok: false, reason: describeError(error).message };
  }
}

export async function isCompatible(binary: string): Promise<boolean> {
  return (await probeCli(binary)).ok;
}

export async function findCli(candidates: string[], probe = isCompatible): Promise<string | null> {
  for (const candidate of candidates) {
    if (await probe(candidate)) return candidate;
  }
  return null;
}

export async function discoverCli(
  preference: string | undefined,
  home: string,
  probe: (binary: string) => Promise<ProbeResult> = probeCli,
): Promise<DiscoveryResult> {
  const configured = preference?.trim();
  if (configured) {
    const result = await probe(configured);
    return result.ok
      ? { status: "found", binary: configured }
      : { status: "invalid_preference", path: configured, reason: result.reason };
  }
  for (const candidate of cliCandidates(undefined, home)) {
    const result = await probe(candidate);
    if (result.ok) return { status: "found", binary: candidate };
  }
  return { status: "not_found" };
}
