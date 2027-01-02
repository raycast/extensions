// Thin wrapper around the `pb` CLI. Only metadata ever passes through this process:
// listing uses `pb key list --json` (no values), and copying is delegated to
// `pb key copy`, which writes the secret straight to the macOS pasteboard.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { KeyMeta, normalizeKeys } from "./search";

const TIMEOUT_MS = 15_000;

/** The oldest pb whose `key copy` understands `--clear-after`. */
export const MIN_PB_VERSION = "0.8.0";

export const RELEASES_URL = "https://github.com/pathorsAI/patchbay/releases/latest";

/** One shell line that installs (or upgrades) the latest pb for this Mac's architecture into ~/.local/bin. */
export function installCommand(arch: string = process.arch): string {
  const target = arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  return [
    String.raw`tag=$(curl -fsSL https://api.github.com/repos/pathorsAI/patchbay/releases/latest | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p')`,
    `mkdir -p ~/.local/bin`,
    `curl -fsSL "https://github.com/pathorsAI/patchbay/releases/download/$tag/pb-$tag-${target}.tar.gz" | tar xz -C ~/.local/bin pb`,
  ].join(" && ");
}

export class PbNotFoundError extends Error {}

export class PbTooOldError extends Error {
  constructor(readonly version: string) {
    super(`pb ${version} is too old; this extension needs ${MIN_PB_VERSION} or later`);
  }
}

/** Compares dotted numeric versions; returns <0, 0 or >0. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Pulls `0.8.0` out of `pb 0.8.0`. */
export function parsePbVersion(output: string): string | null {
  // Bounded quantifiers on whitespace-split tokens: no backtracking on odd output.
  return output.split(/\s/).find((token) => /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(token)) ?? null;
}

export function resolvePbPath(preference: string | undefined): string {
  const configured = preference?.trim();
  if (configured) {
    const expanded = configured.startsWith("~/") ? join(homedir(), configured.slice(2)) : configured;
    if (!existsSync(expanded)) {
      throw new PbNotFoundError(`pb not found at ${expanded}`);
    }
    return expanded;
  }
  const candidates = [join(homedir(), ".local", "bin", "pb"), "/opt/homebrew/bin/pb", "/usr/local/bin/pb"];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new PbNotFoundError(`pb not found in ${candidates.join(", ")}`);
  }
  return found;
}

function run(pbPath: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(pbPath, args, { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr ?? "").trim();
        const reason = error.killed ? `timed out after ${TIMEOUT_MS / 1000}s` : error.message;
        reject(new Error(detail || reason));
        return;
      }
      resolve(String(stdout ?? ""));
    });
  });
}

/** Throws PbTooOldError when the installed pb predates MIN_PB_VERSION. */
export async function assertPbVersion(pbPath: string): Promise<void> {
  const version = parsePbVersion(await run(pbPath, ["--version"]));
  if (version && compareVersions(version, MIN_PB_VERSION) < 0) {
    throw new PbTooOldError(version);
  }
}

export async function listKeys(pbPath: string): Promise<KeyMeta[]> {
  const stdout = await run(pbPath, ["key", "list", "--json"]);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("Could not parse the output of pb key list --json");
  }
  return normalizeKeys(parsed);
}

/** Puts the secret on the clipboard via pb. The value never enters this process; stdout is only a confirmation line. */
export async function copyKey(pbPath: string, id: string, clearAfter: number): Promise<void> {
  await run(pbPath, ["key", "copy", id, "--clear-after", String(clearAfter)]);
}
