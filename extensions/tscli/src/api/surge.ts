/**
 * Surge local data-plane status channel (FR-B9 / ADR-0007).
 *
 * A READ-ONLY, EXPLICIT OPT-IN channel that surfaces pairwise P2P/relay state
 * which the Tailscale SaaS API structurally cannot provide (client_connectivity
 * is device→control only). Data source is Surge's embedded Tailscale runtime.
 *
 * Hard boundaries (ADR-0007):
 *  - Command surface is pinned to exactly ONE query: `proxy-runtime-status Tailnet --raw`.
 *    No write/config subcommands, ever.
 *  - Gated behind the `surgeDataplaneEnabled` preference (default off). Disabled =
 *    zero spawn, zero probe, zero UI. Callers must check `dataplaneEnabled()` first.
 *  - Raw output contains real FQDNs / node IDs / endpoints — never persisted; the
 *    extension normalizes to display fields only.
 *  - Semantics are strictly "this machine ↔ peer"; never inferred peer↔peer.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import * as raycastApi from "@raycast/api";
import { promisify } from "node:util";
import { expandHome } from "../lib/path";
import { SurgeDataplane, SurgePeer, normalizeSurgeDataplane } from "../types";

const execFileAsync = promisify(execFile);
const EXEC_TIMEOUT_MS = 8_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const TTL_MS = 10_000;

export type SurgeErrorKind = "cli-missing" | "api-denied" | "not-running" | "parse" | "network" | "unknown";

export class SurgeError extends Error {
  readonly kind: SurgeErrorKind;
  readonly stderr?: string;
  readonly hint?: string;
  constructor(kind: SurgeErrorKind, message: string, stderr?: string, hint?: string) {
    super(message);
    this.name = "SurgeError";
    this.kind = kind;
    this.stderr = stderr;
    this.hint = hint;
  }
  toDiagnostic(): string {
    return [
      `surge-cli proxy-runtime-status Tailnet --raw`,
      `kind=${this.kind}`,
      this.message,
      this.stderr ? `stderr:\n${this.stderr}` : "",
      this.hint ? `hint: ${this.hint}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
}

function debugLog(...parts: unknown[]): void {
  if (raycastApi.getPreferenceValues<{ debugLogging?: boolean }>()?.debugLogging) {
    console.log("[surge-adapter]", ...parts);
  }
}

/** The single gate: everything below is unreachable when this is false. */
export function dataplaneEnabled(): boolean {
  try {
    return raycastApi.getPreferenceValues<{ surgeDataplaneEnabled?: boolean }>()?.surgeDataplaneEnabled === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Binary discovery (preference → which → common install locations)
// ---------------------------------------------------------------------------

let cachedBin: string | undefined;

async function discoverSurgeCli(): Promise<string> {
  const fromPref = expandHome(raycastApi.getPreferenceValues<{ surgeCliPath?: string }>().surgeCliPath);
  if (fromPref) {
    if (existsSync(fromPref)) return fromPref;
    throw new SurgeError(
      "cli-missing",
      `surge-cli not found at configured path "${fromPref}"`,
      undefined,
      "Fix surgeCliPath or clear it to auto-detect.",
    );
  }
  if (cachedBin && existsSync(cachedBin)) return cachedBin;
  // App-bundled CLI is canonical (verified layout); PATH result (unshifted below)
  // still wins so a user-managed copy can override.
  const candidates = [
    "/Applications/Surge.app/Contents/Applications/surge-cli",
    "/opt/homebrew/bin/surge-cli",
    "/usr/local/bin/surge-cli",
    `${homedir()}/.local/bin/surge-cli`,
  ];
  try {
    const { stdout } = await execFileAsync("/usr/bin/which", ["surge-cli"], { timeout: 4_000 });
    const p = stdout.trim();
    if (p) candidates.unshift(p);
  } catch {
    /* PATH lookup unavailable; fall through to fixed candidates */
  }
  for (const c of candidates) {
    if (existsSync(c)) {
      cachedBin = c;
      return c;
    }
  }
  throw new SurgeError(
    "cli-missing",
    "surge-cli is not installed or not discoverable",
    undefined,
    "surge-cli ships inside Surge for macOS at /Applications/Surge.app/Contents/Applications/surge-cli (Surge ≥ 6.x with Tailscale support). Enable CLI/external control in Surge settings, or set surgeCliPath (~ supported).",
  );
}

function classify(kind: SurgeErrorKind, msg: string, stderr?: string): SurgeError {
  const s = `${msg}\n${stderr ?? ""}`.toLowerCase();
  if (/(refused|not running|not launched|app is not|isn't running|no such process)/.test(s)) {
    return new SurgeError(
      "not-running",
      "Surge is not running",
      stderr,
      "Launch Surge for macOS; the data-plane status is served by its embedded Tailscale runtime.",
    );
  }
  if (/(denied|permission|unauthorized|not allowed|external|api access|token)/.test(s)) {
    return new SurgeError(
      "api-denied",
      "Surge refused the CLI query (external control / CLI access disabled)",
      stderr,
      "In Surge → Settings, enable CLI / external-control access, then retry.",
    );
  }
  if (/(timed out|timeout|network|dial)/.test(s)) {
    return new SurgeError("network", "surge-cli timed out or had a connection error", stderr);
  }
  return new SurgeError(kind, msg, stderr);
}

async function runStatus(): Promise<any> {
  // Spawn-level seal (ADR-0007): even a mistaken caller cannot trigger a process
  // while the opt-in is off.
  if (!dataplaneEnabled()) {
    throw new SurgeError(
      "api-denied",
      "Surge data-plane is disabled by preference",
      undefined,
      "Enable “Enable Surge local data-plane status” in extension preferences (ADR-0007).",
    );
  }
  const bin = await discoverSurgeCli();
  debugLog("exec", bin, "proxy-runtime-status Tailnet --raw");
  let stdout: string;
  try {
    const r = await execFileAsync(bin, ["proxy-runtime-status", "Tailnet", "--raw"], {
      timeout: EXEC_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      env: process.env,
    });
    stdout = r.stdout;
  } catch (e: any) {
    if (e?.code === "ENOENT") {
      cachedBin = undefined;
      throw new SurgeError(
        "cli-missing",
        `failed to execute "${bin}"`,
        String(e?.message ?? e),
        "The configured surge-cli disappeared; re-run doctor.",
      );
    }
    throw classify(
      "unknown",
      `surge-cli failed (${e?.killed ? "timeout" : `exit ${typeof e?.code === "number" ? e.code : "?"}`})`,
      String(e?.stderr ?? e?.message ?? ""),
    );
  }
  try {
    return JSON.parse(stdout);
  } catch (e) {
    throw classify("parse", "could not parse surge-cli JSON output", stdout.slice(0, 400) + "\n" + String(e));
  }
}

// ---------------------------------------------------------------------------
// Cache + in-flight dedup (local runtime is cheap but views poll)
// ---------------------------------------------------------------------------

let cache: { at: number; value: SurgeDataplane } | undefined;
let inflight: Promise<SurgeDataplane> | undefined;

/** Fetch + normalize the local data-plane. Throws SurgeError when opted-in but unavailable. */
export async function loadDataplane(force = false): Promise<SurgeDataplane> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (inflight) return inflight;
  inflight = runStatus()
    .then((raw) => {
      const dp = normalizeSurgeDataplane(raw);
      cache = { at: Date.now(), value: dp };
      return dp;
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}

/** Poll-safe variant: disabled → null; opted-in-but-failing → null (keeps main list rendering). */
export async function getDataplane(force = false): Promise<SurgeDataplane | null> {
  if (!dataplaneEnabled()) return null;
  try {
    return await loadDataplane(force);
  } catch (e) {
    debugLog("getDataplane degraded", e instanceof SurgeError ? e.kind : e);
    return null;
  }
}

export function invalidateSurgeCache(): void {
  cache = undefined;
}

// ---------------------------------------------------------------------------
// Cross-source join (device ↔ local peer)
// ---------------------------------------------------------------------------

/** ADR-0007: correlate an API device with its local data-plane peer by nodeId,
 * then by MagicDNS FQDN, then by any shared CGNAT IP. Never by display name. */
export function peerForDevice(dp: SurgeDataplane | null, id: string, name: string, ips: string[]): SurgePeer | undefined {
  if (!dp) return undefined;
  const byId = dp.peers.find((p) => p.stableId && p.stableId === id);
  if (byId) return byId;
  const byName = dp.peers.find((p) => p.fqdn && name && p.fqdn.replace(/\.$/, "").toLowerCase() === name.replace(/\.$/, "").toLowerCase());
  if (byName) return byName;
  return dp.peers.find((p) => p.addresses?.some((a) => ips.includes(a)));
}

/** Summary line for status/menubar: "N direct · M relay" over online peers. */
export function dataplaneSummary(dp: SurgeDataplane | null): string | undefined {
  if (!dp) return undefined;
  const online = dp.peers.filter((p) => p.online && p.handshakeCompleted);
  const direct = online.filter((p) => p.connectionType === "direct").length;
  const relay = online.filter((p) => p.connectionType === "relay").length;
  if (online.length === 0) return dp.state === "ready" ? "local: ready · no active peers" : `local: ${dp.state}`;
  return `${direct} direct · ${relay} relay`;
}
