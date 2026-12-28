/**
 * tscli adapter — the single data channel for the whole extension (ADR-0003).
 *
 * Every Tailscale data/operation MUST go through a spawned local `tscli`
 * process with `-o json`. No direct HTTP calls here or in commands.
 *
 * Responsibilities:
 *  1. argv-array spawn (no shell string interpolation)          (FR-C1)
 *  2. `-o json` + session tailnet (`-n`) injection               (ADR-0005)
 *  3. error classification with copyable diagnostics             (A6, R4)
 *  4. in-memory cache + in-flight dedup for polling              (NFR-1/2)
 *  5. binary path preference + discovery                         (FR-C2, P1)
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { hostname as osHostname, homedir, networkInterfaces } from "node:os";
import * as raycastApi from "@raycast/api";
import { promisify } from "node:util";
import { expandHome } from "../lib/path";
import {
  AccessKey,
  ApiRecord,
  Device,
  DeviceRoute,
  DnsConfiguration,
  Service,
  Tailnet,
  TailnetContacts,
  TailnetProfile,
  User,
  normalizeDevice,
  normalizeDnsConfiguration,
  normalizeKey,
  normalizeProfile,
  normalizeRecord,
  normalizeRoutes,
  normalizeService,
  normalizeUser,
  pick,
} from "../types";

const execFileAsync = promisify(execFile);

export const MIN_TSCLI_VERSION = { major: 0, minor: 12, patch: 0 };
const EXEC_TIMEOUT_MS = 25_000;
const MAX_BUFFER_BYTES = 32 * 1024 * 1024;

export type TscliErrorKind =
  | "binary-missing"
  | "auth"
  | "bad-request"
  | "not-found"
  | "rate-limit"
  | "network"
  | "parse"
  | "version"
  | "write-blocked"
  | "unknown";

export class TscliError extends Error {
  readonly kind: TscliErrorKind;
  readonly args: string[];
  readonly stderr?: string;
  readonly hint?: string;

  constructor(kind: TscliErrorKind, message: string, args: string[], stderr?: string, hint?: string) {
    super(message);
    this.name = "TscliError";
    this.kind = kind;
    this.args = args;
    this.stderr = stderr;
    this.hint = hint;
  }

  /** Copyable diagnostic text for the error views (COMPARISON A6). */
  toDiagnostic(): string {
    return [
      `tscli ${this.args.join(" ")}`,
      `kind=${this.kind}`,
      this.message,
      this.stderr ? `stderr:\n${this.stderr}` : "",
      this.hint ? `hint: ${this.hint}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
}

// ---------------------------------------------------------------------------
// Preferences & storage
// ---------------------------------------------------------------------------

/** Extension-wide preferences; types generated from package.json (raycast-env.d.ts). */
export function prefs(): Preferences {
  try {
    return raycastApi.getPreferenceValues<Preferences>();
  } catch {
    // Outside Raycast (adapter smoke tests): callers guard every field with defaults.
    return {} as Preferences;
  }
}

function debugLog(...parts: unknown[]): void {
  if (prefs().debugLogging) {
    console.log("[tscli-adapter]", ...parts);
  }
}

const ACTIVE_TAILNET_KEY = "activeTailnet";

/** Extension-scoped persistence of the selected tailnet (ADR-0005: never touches ~/.tscli.yaml). */
export async function getStoredActiveTailnet(): Promise<string | undefined> {
  try {
    const v = await raycastApi.LocalStorage.getItem(ACTIVE_TAILNET_KEY);
    return typeof v === "string" && v.length > 0 ? v : undefined;
  } catch (e) {
    debugLog("localStorage read failed", e);
    return undefined;
  }
}

export async function setStoredActiveTailnet(tailnet: string | null): Promise<boolean> {
  try {
    await raycastApi.LocalStorage.setItem(ACTIVE_TAILNET_KEY, tailnet ?? "");
    return true;
  } catch (e) {
    debugLog("localStorage write failed", e);
    return false;
  }
}

/** Effective tailnet scope for calls: preference override > stored selection > tscli default (ADR-0005). */
export async function resolveActiveTailnet(): Promise<string | undefined> {
  const override = prefs().tailnetOverride?.trim();
  if (override) return override;
  return await getStoredActiveTailnet();
}

/**
 * Concrete tailnet identity for cache keys / backup scoping / widget snapshots.
 * Falls back to the tscli active profile so an implicit ("default") context still
 * distinguishes real tailnets when the user switches profiles outside the extension.
 * Reads local config only (no API call); never recurses into cachedJson.
 */
export async function resolveTailnetScope(): Promise<string> {
  const explicit = await resolveActiveTailnet();
  if (explicit) return explicit;
  try {
    const raw = await runJson<any>(["config", "profiles", "list"]);
    const arr = Array.isArray(raw) ? raw : (raw?.tailnets ?? []);
    const active = arr.find((p: any) => p?.active) ?? arr[0];
    const name = active?.tailnet ?? active?.name;
    if (typeof name === "string" && name) return name;
  } catch {
    /* profiles unreadable: fall back to the implicit scope */
  }
  return "default";
}

/**
 * Write Protection (FR-C5): global fail-closed guard against write-type API
 * calls. Live switch lives in LocalStorage (so commands can toggle it —
 * preferences cannot be written from code); the `writeProtection` preference
 * supplies the default when no toggle has been made yet.
 */
const WRITE_PROTECTION_KEY = "writeProtectionOverride";

export interface WriteProtectionStatus {
  on: boolean;
  source: "override" | "preference";
}

export async function writeProtectionStatus(): Promise<WriteProtectionStatus> {
  try {
    const v = await raycastApi.LocalStorage.getItem(WRITE_PROTECTION_KEY);
    if (v === "on") return { on: true, source: "override" };
    if (v === "off") return { on: false, source: "override" };
  } catch {
    /* storage unavailable → fall through to preference; default stays protective */
  }
  // unset override → preference value; undefined means the checkbox default (true)
  return { on: prefs().writeProtection !== false, source: "preference" };
}

export async function setWriteProtectionOverride(on: boolean | null): Promise<WriteProtectionStatus> {
  try {
    if (on === null) await raycastApi.LocalStorage.removeItem(WRITE_PROTECTION_KEY);
    else await raycastApi.LocalStorage.setItem(WRITE_PROTECTION_KEY, on ? "on" : "off");
  } catch {
    /* toggle persistence failed — report computed status anyway */
  }
  return await writeProtectionStatus();
}

/** Every adapter write function must await this before spawning anything. */
async function assertWritable(operation: string): Promise<void> {
  const wp = await writeProtectionStatus();
  if (wp.on) {
    throw new TscliError(
      "write-blocked",
      `Write Protection is ON — "${operation}" (a write) was blocked`,
      [operation],
      undefined,
      "Turn it off via the “Toggle Write Protection” command or the extension preference, then retry.",
    );
  }
}

// ---------------------------------------------------------------------------
// Binary discovery (FR-C2)
// ---------------------------------------------------------------------------

let cachedBinPath: string | undefined;

async function discoverTscli(): Promise<string> {
  const fromPref = expandHome(prefs().tscliPath);
  if (fromPref) {
    if (existsSync(fromPref)) return fromPref;
    throw new TscliError(
      "binary-missing",
      `tscli not found at configured path "${fromPref}"`,
      ["--version"],
      undefined,
      "Fix the tscli Path preference or clear it to auto-detect.",
    );
  }
  if (cachedBinPath && existsSync(cachedBinPath)) return cachedBinPath;
  const candidates = [
    "/opt/homebrew/bin/tscli",
    "/usr/local/bin/tscli",
    `${homedir()}/.local/bin/tscli`,
    `${homedir()}/go/bin/tscli`,
  ];
  try {
    const { stdout } = await execFileAsync("/usr/bin/which", ["tscli"], { timeout: 5_000 });
    const p = stdout.trim();
    if (p) candidates.unshift(p);
  } catch {
    /* PATH lookup failed; fall through to fixed candidates */
  }
  for (const c of candidates) {
    if (existsSync(c)) {
      cachedBinPath = c;
      return c;
    }
  }
  throw new TscliError(
    "binary-missing",
    "tscli is not installed or not discoverable",
    ["--version"],
    undefined,
    "Install with `brew tap jaxxstorm/tap && brew install tscli` (>= 0.12.0), then set the path in extension preferences if it is not on PATH.",
  );
}

/** Clear the cached discovery result so the next call re-probes (SetupGuide "Re-detect"). */
export function resetDiscovery(): void {
  cachedBinPath = undefined;
}

/**
 * Error kinds that mean "environment not ready" (FR-C6) rather than "request
 * failed": cold-start wall for new users. ErrorList routes these to SetupGuide;
 * widgets/menubar use them to swap generic error text for guided wording.
 */
export const SETUP_GUIDE_KINDS = ["binary-missing", "version", "auth"] as const;

// ---------------------------------------------------------------------------
// Execution core
// ---------------------------------------------------------------------------

function classifyExit(args: string[], code: number | null, stderr: string, stdout: string): TscliError {
  const s = `${stderr}\n${stdout}`.toLowerCase();
  const detail = (stderr || stdout || "").trim().split("\n").slice(-3).join("\n");
  if (/insufficient.?scope|required scope|missing scope/.test(s)) {
    return new TscliError(
      "auth",
      `API credential lacks a required scope (exit ${code})`,
      args,
      detail,
      "Grant the missing scope on the OAuth client / API key in the Tailscale admin console, then retry.",
    );
  }
  // 400 = the API rejected our parameters (verified: tailnet-owned auth keys
  // without tags → `must have tags set (400)`). MUST be tested before the auth
  // patterns — tscli echoes subcommand names like "auth-key" in its error text,
  // and a loose /auth/ test there misclassified 400s as credential failures.
  if (/\(400\)|bad request/.test(s)) {
    return new TscliError(
      "bad-request",
      `Tailscale API rejected the request parameters (exit ${code})`,
      args,
      detail,
      "Fix the inputs — e.g. tailnet-owned auth keys must carry at least one tag allowed on the OAuth client.",
    );
  }
  if (
    /(401|unauthorized|invalid.?api.?key|missing api key|not authenticated|authentication failed|auth failure)/.test(s)
  ) {
    return new TscliError(
      "auth",
      `tscli reported an authentication problem (exit ${code})`,
      args,
      detail,
      "Check TAILSCALE_API_KEY or run `tscli config setup` in a terminal.",
    );
  }
  if (/(403|forbidden)/.test(s)) {
    return new TscliError(
      "auth",
      `tscli API key lacks permission for this call (exit ${code})`,
      args,
      detail,
      "Review the API key's ACL scopes in the Tailscale admin console.",
    );
  }
  if (/(404|not found|no such)/.test(s)) {
    return new TscliError("not-found", `resource not found (exit ${code})`, args, detail);
  }
  if (/(429|rate.?limit|too many requests)/.test(s)) {
    return new TscliError(
      "rate-limit",
      `Tailscale API rate limit hit (exit ${code}) — retry shortly`,
      args,
      detail,
      "Increase polling gaps; status/menubar already cache and dedupe.",
    );
  }
  if (/(no such host|dial tcp|connection refused|i\/o timeout|network|context deadline|tls|x509)/.test(s)) {
    return new TscliError(
      "network",
      `network/API connectivity failure (exit ${code})`,
      args,
      detail,
      "Verify internet access and TAILSCALE base URL; this command needs the Tailscale SaaS API.",
    );
  }
  return new TscliError("unknown", `tscli failed (exit ${code})`, args, detail);
}

async function runRaw(args: string[], wantJson: boolean): Promise<string> {
  const bin = await discoverTscli();
  const argv = [...args];
  if (wantJson && !argv.includes("-o") && !argv.includes("--output")) argv.push("-o", "json");
  const tailnet = await resolveActiveTailnet();
  if (tailnet && !argv.includes("-n") && !argv.includes("--tailnet")) argv.push("-n", tailnet);
  debugLog("exec", bin, argv.join(" "));
  try {
    const { stdout } = await execFileAsync(bin, argv, {
      timeout: EXEC_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      env: process.env,
    });
    return stdout;
  } catch (e: any) {
    if (e?.code === "ENOENT") {
      cachedBinPath = undefined;
      throw new TscliError(
        "binary-missing",
        `failed to execute "${bin}"`,
        args,
        String(e?.message ?? e),
        "The configured tscli binary disappeared; re-run doctor.",
      );
    }
    const stderr: string = e?.stderr ?? "";
    const stdout: string = e?.stdout ?? "";
    if (e?.killed || /ETIMEDOUT/.test(String(e?.message))) {
      throw new TscliError("network", `tscli timed out after ${EXEC_TIMEOUT_MS / 1000}s`, args, stderr);
    }
    throw classifyExit(args, typeof e?.code === "number" ? e.code : null, stderr, stdout);
  }
}

export async function runJson<T = unknown>(args: string[]): Promise<T> {
  const out = await runRaw(args, true);
  try {
    return JSON.parse(out) as T;
  } catch (e) {
    throw new TscliError(
      "parse",
      "could not parse tscli JSON output",
      args,
      `${out.slice(0, 400)}\n${String(e)}`,
      "tscli output shape may have changed — check the version and update this extension's adapter.",
    );
  }
}

export async function runText(args: string[]): Promise<string> {
  return await runRaw(args, false);
}

// ---------------------------------------------------------------------------
// Cache & in-flight dedup (NFR-1)
// ---------------------------------------------------------------------------

const cache = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
// Bumped on invalidate so reads started before a write cannot refill the new cache.
let cacheGeneration = 0;
// Keys whose last read was served from stale cache (NFR-1); callers label staleness.
const staleServed = new Set<string>();

function cacheKey(tailnet: string, args: string[]): string {
  return `${tailnet}|${args.join("\0")}`;
}

async function cachedJson<T>(args: string[], ttlMs?: number, force?: boolean): Promise<T> {
  const tailnet = await resolveTailnetScope();
  const key = cacheKey(tailnet, args);
  const gen = cacheGeneration;
  const hit = cache.get(key);
  if (!force && ttlMs && hit && Date.now() - hit.at < ttlMs) {
    staleServed.delete(key);
    return hit.value as T;
  }
  const existing = inflight.get(key);
  if (existing) return (await existing) as T;
  const p = runJson<T>(args)
    .then(
      (v) => {
        // Discard results of reads that predate a write (invalidateCache).
        if (ttlMs && gen === cacheGeneration) {
          cache.set(key, { at: Date.now(), value: v });
          staleServed.delete(key);
        }
        return v;
      },
      (e) => {
        if (ttlMs && hit && gen === cacheGeneration) {
          // serve stale on transient failure so the menu bar keeps something (NFR-2)
          staleServed.add(key);
          debugLog("serving stale cache for", key, e);
          return hit.value as T;
        }
        throw e;
      },
    )
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function invalidateCache(): void {
  cacheGeneration++;
  cache.clear();
  inflight.clear();
  staleServed.clear();
}

/** True when the last read for these args was served stale (offline fallback), not fresh. */
export async function readWasStale(args: string[]): Promise<boolean> {
  const tailnet = await resolveTailnetScope();
  return staleServed.has(cacheKey(tailnet, args));
}

// ---------------------------------------------------------------------------
// Typed API surface (commands may only import from here)
// ---------------------------------------------------------------------------

const LIST_TTL_MS = 15_000;

/**
 * User-configurable background refresh target (`refreshInterval` global preference).
 * Background pollers (Status, Menu Bar, widgets) pass this as the cache TTL so the
 * effective API cadence follows the preference; manifest ticks are platform floors
 * (status/menubar re-run 1m, widgets 5m).
 */
const REFRESH_MS: Record<string, number> = {
  "10s": 10_000,
  "30s": 30_000,
  "1m": 60_000,
  "5m": 300_000,
  "10m": 600_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
};
/**
 * Context fingerprint for widget snapshots: a saved snapshot is only reusable while
 * tailnet, self-device binding, Surge opt-in and refresh cadence are unchanged —
 * otherwise a long TTL would keep showing (and copying IPs from) the wrong network.
 */
export async function widgetContextKey(): Promise<string> {
  const [tailnet, self] = await Promise.all([resolveTailnetScope(), getStoredSelfDevice()]);
  const p = prefs();
  return [tailnet, self ?? "", p.surgeDataplaneEnabled === true, p.refreshInterval ?? "1m"].join("|");
}

export function backgroundTtlMs(): number {
  const v = (prefs().refreshInterval ?? "1m").trim().toLowerCase();
  return REFRESH_MS[v] ?? 60_000;
}

export async function listDevices(opts: { force?: boolean; ttlMs?: number } = {}): Promise<Device[]> {
  const raw = await cachedJson<any>(["list", "devices", "--all"], opts.ttlMs ?? LIST_TTL_MS, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.devices ?? raw?.Devices ?? []);
  return arr.map(normalizeDevice);
}

export async function getDevice(opts: { name?: string; ip?: string; id?: string }): Promise<Device | undefined> {
  const args = ["get", "device"];
  if (opts.id) args.push("--device", opts.id);
  if (opts.name) args.push("--name", opts.name);
  if (opts.ip) args.push("--ip", opts.ip);
  const raw = await runJson<any>(args);
  const one = Array.isArray(raw) ? raw[0] : raw;
  return one ? normalizeDevice(one) : undefined;
}

export async function listServices(opts: { force?: boolean } = {}): Promise<Service[]> {
  // Verified (0.12.0): `list services devices` requires --service (per-service hosts only);
  // the list entry point is `list services` → GET /tailnet/{t}/services.
  // 404 here = Tailnet Services feature not enabled (or `services:read` missing, see docs/API-SCOPES.md).
  const raw = await cachedJson<any>(["list", "services"], LIST_TTL_MS, opts.force);
  // Verified shape (post-scope-grant, empty tailnet services): { "vipServices": [] }
  const arr = Array.isArray(raw) ? raw : (raw?.vipServices ?? raw?.services ?? raw?.Services ?? []);
  return arr.map(normalizeService);
}

export async function listProfiles(opts: { force?: boolean } = {}): Promise<TailnetProfile[]> {
  // Verified shape (tscli 0.12.0): { "active-tailnet": string, tailnets: [{active, "auth-type", name, tailnet}] }
  const raw = await cachedJson<any>(["config", "profiles", "list"], 10 * 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.tailnets ?? raw?.profiles ?? []);
  return arr.map(normalizeProfile);
}

export async function listTailnets(opts: { force?: boolean } = {}): Promise<string[]> {
  const raw = await cachedJson<any>(["list", "tailnets"], 10 * 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.tailnets ?? raw?.Tailnets ?? []);
  return arr
    .map((t: any) => (typeof t === "string" ? t : (t?.name ?? t?.Name ?? t?.displayName ?? t?.DisplayName ?? "")))
    .filter(Boolean);
}

export async function getDnsConfiguration(opts: { force?: boolean } = {}): Promise<DnsConfiguration> {
  const raw = await cachedJson<any>(["get", "dns", "configuration"], 60_000, opts.force);
  return normalizeDnsConfiguration(Array.isArray(raw) ? raw[0] : raw);
}

export interface SelfResolution {
  device?: Device;
  /** local name candidates tried, for doctor/diagnostics */
  candidates: string[];
  /** how the match was made — surfaced for honesty (NFR-3) */
  source?: "binding" | "preference" | "ip" | "exact-name" | "fuzzy" | "none";
}

const SELF_DEVICE_KEY = "selfDeviceId";

/** Deterministic user-chosen self-device binding (extension-scoped, ADR-0005 pattern). */
export async function getStoredSelfDevice(): Promise<string | undefined> {
  try {
    const v = await raycastApi.LocalStorage.getItem(SELF_DEVICE_KEY);
    return typeof v === "string" && v.length > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

export async function setStoredSelfDevice(id: string | null): Promise<void> {
  await raycastApi.LocalStorage.setItem(SELF_DEVICE_KEY, id ?? "");
  invalidateCache();
}

/**
 * Menu bar render snapshot (FR-B9 UX): the last rendered MenuState (any
 * JSON-serializable shape) so a (re)mount paints instantly from LocalStorage
 * while the real API refresh runs in the background. Adapter-owned per
 * ADR-0005; snapshots older than 24h are considered stale and dropped.
 */
const MENU_SNAPSHOT_KEY = "menuSnapshot";
const MENU_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60_000;

export async function saveMenuSnapshot(state: unknown): Promise<void> {
  try {
    await raycastApi.LocalStorage.setItem(MENU_SNAPSHOT_KEY, JSON.stringify({ at: Date.now(), state }));
  } catch (e) {
    debugLog("menu snapshot save failed", e);
  }
}

export async function loadMenuSnapshot<T>(): Promise<{ state: T; at: number } | null> {
  try {
    const raw = await raycastApi.LocalStorage.getItem<string>(MENU_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; state?: T };
    if (!parsed?.state || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > MENU_SNAPSHOT_MAX_AGE_MS) return null;
    return { state: parsed.state, at: parsed.at };
  } catch {
    return null;
  }
}

async function localNameCandidates(): Promise<string[]> {
  const out: string[] = [];
  const hn = osHostname();
  out.push(hn, hn.replace(/\.local$/i, ""));
  try {
    const { stdout } = await execFileAsync("/usr/sbin/scutil", ["--get", "ComputerName"], { timeout: 3_000 });
    const cn = stdout.trim();
    if (cn) out.push(cn);
  } catch {
    /* scutil unavailable; candidates already include os.hostname() */
  }
  return [...new Set(out.filter(Boolean))];
}

/** Local CGNAT (100.64.0.0/10) IPv4s on this machine — the strongest API-side self signal. */
function localTailscaleIPs(): string[] {
  const out: string[] = [];
  const ifaces = networkInterfaces() as unknown as Record<
    string,
    Array<{ family: string | number; address: string }> | undefined
  >;
  for (const addrs of Object.values(ifaces)) {
    for (const a of addrs ?? []) {
      if ((a.family === "IPv4" || a.family === 4) && a.address.startsWith("100.")) out.push(a.address);
    }
  }
  return out;
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const nameLabels = (d: Device) => [d.name, d.name.split(".")[0], d.hostname].filter(Boolean);

function tokens(s: string): string[] {
  return normName(s)
    .split(/[^a-z0-9]+/)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t)) // sky's → sky
    .filter((t) => t.length >= 2);
}

function osFamilyMatches(deviceOs: string | undefined): boolean {
  const plat = process.platform; // darwin on the Raycast host
  if (!deviceOs) return true;
  const o = deviceOs.toLowerCase();
  if (plat === "darwin") return o === "macos" || o === "mac";
  if (plat === "linux") return o === "linux";
  return true;
}

/**
 * Resolve "this machine" in the tailnet (🟡 per COMPARISON #2/#7).
 * Verified reality: devices renamed in the admin console break name
 * equality; `hostname` is uniform ("dev-hostname-uniform") and useless; under Surge the
 * CGNAT address is invisible from networkInterfaces(). Hence an explicit user
 * BINDING is the primary path; heuristics only fill the gap.
 * Priority: binding > preference > local CGNAT IP > exact name > unique token-score win.
 * Never claims local-daemon truth.
 */
export async function resolveSelfDevice(opts: { ttlMs?: number } = {}): Promise<SelfResolution> {
  const devices = await listDevices({ ttlMs: opts.ttlMs });
  const candidates = await localNameCandidates();

  // 0a) explicit binding (set via My Devices picker / "Set as This Machine")
  const boundId = await getStoredSelfDevice();
  if (boundId) {
    const hit = devices.find(
      (d) =>
        d.id === boundId ||
        normName(d.name) === normName(boundId) ||
        nameLabels(d).some((l) => normName(l) === normName(boundId)),
    );
    if (hit) return { device: hit, candidates, source: "binding" };
  }

  // 0b) preference fallback (textual)
  const explicit = prefs().selfDeviceName?.trim();
  if (explicit) {
    const n = normName(explicit);
    const hit = devices.find((d) => nameLabels(d).map(normName).includes(n));
    if (hit) return { device: hit, candidates: [`pref:${explicit}`, ...candidates], source: "preference" };
  }

  // 1) local CGNAT interface IP ∩ device addresses (definitive when visible; NOT under Surge)
  const localIPs = localTailscaleIPs();
  candidates.push(...localIPs.map((ip) => `ip:${ip}`));
  const byIp = devices.find((d) => d.ips.some((ip) => localIPs.includes(ip)));
  if (byIp) return { device: byIp, candidates, source: "ip" };

  // 2) exact normalized name / FQDN-first-label / hostname
  const nameCands = candidates.filter((c) => !c.startsWith("ip:")).map(normName);
  const exact = devices.find((d) =>
    nameLabels(d)
      .map(normName)
      .some((l) => nameCands.includes(l)),
  );
  if (exact) return { device: exact, candidates, source: "exact-name" };

  // 3) token-score over name labels: require a UNIQUE winner with ≥2 shared tokens;
  //    ties are resolved ONLY by OS-family, never guessed (real shape: dev-a vs
  //    dev-b vs dev-c — token-tied on {sky,pro|}, separated by OS).
  const scored = devices.map((d) => {
    const dt = new Set(nameLabels(d).flatMap(tokens));
    let base = 0;
    for (const c of nameCands) for (const t of tokens(c)) if (dt.has(t)) base++;
    return { d, base, osOk: osFamilyMatches(d.os) };
  });
  const top = Math.max(0, ...scored.map((s) => s.base));
  if (top >= 2) {
    const winners = scored.filter((s) => s.base === top);
    const sole =
      winners.length === 1
        ? winners[0]
        : winners.filter((w) => w.osOk).length === 1
          ? winners.filter((w) => w.osOk)[0]
          : undefined;
    if (sole) return { device: sole.d, candidates, source: "fuzzy" };
  }
  return { device: undefined, candidates, source: "none" };
}

/**
 * Read-only credential/reachability probe used by doctor (no cache).
 * Verified reality: tailnet-scoped OAuth keys 404 on the org endpoint, so we
 * fall back to a tailnet-level probe (get settings / list devices).
 */
export async function apiReachability(): Promise<{ tailnets: string[]; raw: any[]; scoped: boolean }> {
  try {
    const raw = await runJson<any>(["list", "tailnets"]);
    const arr = Array.isArray(raw) ? raw : (raw?.tailnets ?? raw?.Tailnets ?? []);
    const names = arr
      .map((t: any) => (typeof t === "string" ? t : (t?.name ?? t?.Name ?? t?.displayName ?? t?.DisplayName ?? "")))
      .filter(Boolean);
    return { tailnets: names, raw: arr, scoped: false };
  } catch (e) {
    if (!(e instanceof TscliError) || e.kind !== "not-found") throw e;
  }
  const active = await resolveActiveTailnet();
  let lastErr: unknown;
  for (const probe of [
    ["get", "settings"],
    ["list", "devices"],
  ] as string[][]) {
    try {
      const raw = await runJson<any>(probe);
      return { tailnets: [active ?? "(tscli default tailnet)"], raw: [raw], scoped: true };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function tscliVersion(): Promise<string> {
  const out = await runText(["version"]);
  const m = out.match(/(\d+\.\d+\.\d+)/);
  if (!m)
    throw new TscliError("version", `unrecognized tscli version output: ${out.trim().slice(0, 120)}`, ["version"]);
  return m[1];
}

export function compareSemver(a: string, b: { major: number; minor: number; patch: number }): number {
  const [ma, mi, pa] = a.split(".").map((x) => parseInt(x, 10) || 0);
  return ma - b.major || mi - b.minor || pa - b.patch;
}

// ---------------------------------------------------------------------------
// Management surface (scopes per docs/API-SCOPES.md)
// ---------------------------------------------------------------------------

/** `list routes` requires --device (verified). Returns per-device advertised/enabled sets. */
export async function listRoutesForDevice(nodeId: string, opts: { force?: boolean } = {}): Promise<DeviceRoute[]> {
  const raw = await cachedJson<any>(["list", "routes", "--device", nodeId], LIST_TTL_MS, opts.force);
  const one = Array.isArray(raw) ? raw[0] : raw;
  return normalizeRoutes(
    asStringArr(pick(one, "advertisedRoutes", "AdvertisedRoutes")),
    asStringArr(pick(one, "enabledRoutes", "EnabledRoutes")),
  );
}

/** `get device --device <id> --all` — richer than the list view (clientConnectivity, routes, posture status). */
export async function getDeviceByNodeId(nodeId: string): Promise<Device | undefined> {
  const raw = await runJson<any>(["get", "device", "--device", nodeId, "--all"]);
  const one = Array.isArray(raw) ? raw[0] : raw;
  return one ? normalizeDevice(one) : undefined;
}

export async function getDevicePosture(
  nodeId: string,
): Promise<{ attributes: Record<string, unknown>; expiries?: Record<string, unknown> } | undefined> {
  const raw = await runJson<any>(["get", "device", "posture", "--device", nodeId]);
  const one = Array.isArray(raw) ? raw[0] : raw;
  if (!one) return undefined;
  return {
    attributes: (pick<Record<string, unknown>>(one, "attributes", "Attributes") ?? {}) as Record<string, unknown>,
    expiries: pick(one, "expiries", "Expiries"),
  };
}

/** `list keys -o json` returns `null` when empty (verified). */
export async function listAccessKeys(opts: { force?: boolean } = {}): Promise<AccessKey[]> {
  const raw = await cachedJson<any>(["list", "keys"], LIST_TTL_MS, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.keys ?? raw?.Keys ?? []);
  return (arr ?? []).map(normalizeKey);
}

/**
 * Auth key creation. Which owners are creatable depends on the API auth method
 * tscli is configured with (docs/API-SCOPES.md, Credential-type auth model): a full-access API key has a
 * creator user, so tags-empty creation yields a user-owned key; trust credentials
 * (OAuth client) have no user owner, so they reject empty tags with 400
 * "tailnet-owned auth key must have tags set" and only allow tags preselected on
 * the client. (tscli 0.12.0 lacks `--user`; that only blocks naming a *different*
 * owner user, not the credential-owner default.)
 */
export async function createAccessKey(o: {
  description: string;
  expiry?: string;
  ephemeral?: boolean;
  reusable?: boolean;
  preauthorized?: boolean;
  tags?: string[];
}): Promise<{ secret?: string; id?: string }> {
  await assertWritable("create key");
  const args = ["create", "key", "--type", "authkey", "--description", o.description];
  if (o.expiry) args.push("--expiry", o.expiry);
  if (o.ephemeral) args.push("--ephemeral");
  if (o.reusable) args.push("--reusable");
  if (o.preauthorized) args.push("--preauthorized");
  for (const t of o.tags ?? []) args.push("--tags", t);
  const raw = await runJson<any>(args);
  const one = Array.isArray(raw) ? raw[0] : raw;
  // The full secret is shown once; tscli may surface it as key/secret/id.
  return {
    secret: pick<string>(one, "secret", "key", "keyPrefix") ?? (typeof one === "string" ? one : undefined),
    id: pick<string>(one, "id"),
  };
}

export async function revokeAccessKey(keyId: string): Promise<unknown> {
  await assertWritable("revoke key");
  return await runJson(["delete", "key", "--key", keyId]);
}

export interface DnsDetails {
  magicDNS?: boolean;
  nameservers: string[];
  searchPaths: string[];
  splitDNS: Record<string, string[]>;
}

/** Aggregates the four verified DNS read endpoints (each returns a small wrapper object). */
export async function getDnsDetails(opts: { force?: boolean } = {}): Promise<DnsDetails> {
  const [prefs, ns, sp, split] = await Promise.all([
    cachedJson<any>(["get", "dns", "preferences"], 60_000, opts.force),
    cachedJson<any>(["get", "dns", "nameservers"], 60_000, opts.force),
    cachedJson<any>(["get", "dns", "searchpaths"], 60_000, opts.force),
    cachedJson<any>(["get", "dns", "split-dns"], 60_000, opts.force),
  ]);
  const splitMap: Record<string, string[]> = {};
  for (const [domain, servers] of Object.entries((split ?? {}) as Record<string, unknown>))
    splitMap[domain] = asStringArr(servers);
  return {
    magicDNS: pick<boolean>(prefs, "magicDNS", "MagicDNS"),
    nameservers: asStringArr(pick(ns, "dns", "nameservers", "Nameservers")),
    searchPaths: asStringArr(pick(sp, "searchPaths", "SearchPaths")),
    splitDNS: splitMap,
  };
}

export async function setMagicDns(enabled: boolean): Promise<unknown> {
  await assertWritable("set dns preferences");
  invalidateCache();
  return await runJson(["set", "dns", "preferences", "--magicdns", String(enabled)]);
}

/** Repeatable -N; pass [] to clear (empty -N "" per verified help). */
export async function setDnsNameservers(list: string[]): Promise<unknown> {
  await assertWritable("set dns nameservers");
  invalidateCache();
  const args = ["set", "dns", "nameservers"];
  if (list.length === 0) args.push("-N", "");
  else for (const n of list) args.push("-N", n);
  return await runJson(args);
}

export async function setDnsSearchPaths(list: string[]): Promise<unknown> {
  await assertWritable("set dns searchpaths");
  invalidateCache();
  const args = ["set", "dns", "searchpaths"];
  if (list.length === 0) args.push("-s", "");
  else for (const s of list) args.push("-s", s);
  return await runJson(args);
}

/**
 * `set dns split-dns --replace` — PUT the entire domain→nameserver mapping
 * (verified help: --replace = PUT vs default PATCH; `--entry "domain=ns"` is
 * repeatable, one nameserver per entry, repeat a domain for multiple). An empty
 * entry list PUTs an empty map = clears all split DNS. runText (not runJson):
 * this subcommand's write-receipt shape is unverified — exit 0 = success avoids
 * a parse false-failure (same rationale as the device writes).
 */
export async function setDnsSplitDns(entries: Array<{ domain: string; nameserver: string }>): Promise<string> {
  await assertWritable("set dns split-dns");
  invalidateCache();
  const args = ["set", "dns", "split-dns", "--replace"];
  for (const e of entries) args.push("--entry", `${e.domain}=${e.nameserver}`);
  return (await runText(args)).trim();
}

// ---------------------------------------------------------------------------
// FR-B6 device writes (COMPARISON N2/N3).
// Hard rules (CLAUDE.md): every write awaits assertWritable() BEFORE spawn
// (FR-C5 fail-closed). tscli's set/delete confirmations are human text with
// no guaranteed JSON body — writes go through runText (exit 0 = success) and
// invalidate the device cache on success so every view refetches. pflag bool
// flags need the `--flag=value` form (space-separated would swallow the value
// as a positional arg).
// ---------------------------------------------------------------------------

async function runDeviceWrite(args: string[], op: string): Promise<string> {
  await assertWritable(op);
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

/** `set device name --device <id> --name <hostname-label>` (verified flag shape). */
export async function setDeviceName(deviceId: string, name: string): Promise<string> {
  return await runDeviceWrite(["set", "device", "name", "--device", deviceId, "--name", name], "rename device");
}

/**
 * `set device tags` REPLACES the full tag set (repeatable --tag; verified help).
 * Honesty note: tscli 0.12 DROPS `tags` from device JSON (CLAUDE.md ground truth),
 * so the UI cannot show current tags — retagging is a blind replace and the form
 * must say so.
 */
export async function setDeviceTags(deviceId: string, tags: string[]): Promise<string> {
  const args = ["set", "device", "tags", "--device", deviceId];
  for (const t of tags) args.push("--tag", t);
  return await runDeviceWrite(args, "set device tags");
}

/**
 * Tailnet access approval (N2 authorize). Verified chain: tscli wraps SDK v2
 * `SetAuthorized` → `POST device/{id}/authorized {"authorized":bool}` (code-verified),
 * the same call the admin console uses to approve/deny; scope `devices:core`
 * ("authorize or remove machines").
 */
export async function setDeviceAuthorized(deviceId: string, approve: boolean): Promise<string> {
  return await runDeviceWrite(
    ["set", "device", "authorization", "--device", deviceId, `--approve=${approve}`],
    approve ? "authorize device" : "unauthorize device",
  );
}

/**
 * Device-approval queue for the dedicated command: pending == `authorized === false`
 * (verified: the STANDARD `list devices` view already carries `authorized`; no `--all`
 * needed). Reuses the cached full list, so this stays a cache hit alongside All Devices.
 */
export async function listPendingDevices(opts: { force?: boolean; ttlMs?: number } = {}): Promise<Device[]> {
  const devices = await listDevices(opts);
  return devices.filter((d) => d.authorized === false);
}

/**
 * Admin-console "Device Approval" toggle: verified `get settings` flat key
 * `devicesApprovalOn` (bool) — read under the granted `feature_settings:read`.
 * Returns `undefined` when the key is absent (feature not present / not returned
 * under the current scopes) so callers treat "missing" as unknown, NOT as off.
 */
export async function isDeviceApprovalEnabled(): Promise<boolean | undefined> {
  const s = await getTailnetSettings();
  return typeof s.devicesApprovalOn === "boolean" ? s.devicesApprovalOn : undefined;
}

/** Immediately expire the device key — device drops off and needs re-auth (destructive). */
export async function expireDeviceKeyNow(deviceId: string): Promise<string> {
  return await runDeviceWrite(["set", "device", "expiry", "--device", deviceId], "expire device now");
}

/** `set device key --disable-expiry/--enable-expiry` (bool switch flags). */
export async function setDeviceKeyExpiryDisabled(deviceId: string, disabled: boolean): Promise<string> {
  return await runDeviceWrite(
    ["set", "device", "key", "--device", deviceId, disabled ? "--disable-expiry" : "--enable-expiry"],
    disabled ? "disable key expiry" : "enable key expiry",
  );
}

/** Assign a new Tailscale IPv4 (UI validates CGNAT range + collisions via listDevices). */
export async function setDeviceIPv4(deviceId: string, ip: string): Promise<string> {
  return await runDeviceWrite(["set", "device", "ip", "--device", deviceId, "--ip", ip], "set device IPv4");
}

/** Approve the listed advertised routes (repeatable --route; verified help). */
export async function enableDeviceRoutes(deviceId: string, routes: string[]): Promise<string> {
  const args = ["set", "device", "routes", "--device", deviceId];
  for (const r of routes) args.push("--route", r);
  return await runDeviceWrite(args, "enable device routes");
}

/**
 * Revoke ALL enabled routes — tscli only exposes the batch revoke
 * (`delete device routes`; no per-route revoke in 0.12).
 */
export async function disableAllDeviceRoutes(deviceId: string): Promise<string> {
  return await runDeviceWrite(["delete", "device", "routes", "--device", deviceId], "disable all device routes");
}

export interface CleanupFilters {
  /** tscli --last-seen duration (e.g. "24h"); devices not seen longer than this match */
  lastSeen?: string;
  ephemeralOnly?: boolean;
  include?: string[];
  exclude?: string[];
}

function cleanupArgs(o: CleanupFilters): string[] {
  const args = ["delete", "devices"];
  if (o.lastSeen) args.push("--last-seen", o.lastSeen);
  if (o.ephemeralOnly) args.push("--ephemeral");
  for (const i of o.include ?? []) args.push("--include", i);
  for (const e of o.exclude ?? []) args.push("--exclude", e);
  return args;
}

/**
 * N3 bulk cleanup PREVIEW — tscli defaults to a dry run (verified help:
 * "--confirm Actually delete devices (default is a dry run)"), so no API
 * mutation occurs; NOT gated by Write Protection (read-only observation).
 * Raw text is surfaced verbatim in the UI (output shape is not parsed).
 */
export async function previewDeviceCleanup(o: CleanupFilters): Promise<string> {
  return (await runText(cleanupArgs(o))).trim();
}

/** N3 bulk cleanup APPLY — double-gated: assertWritable + tscli --confirm (+ typed UI confirm). */
export async function applyDeviceCleanup(o: CleanupFilters): Promise<string> {
  await assertWritable("bulk delete devices");
  const out = await runText([...cleanupArgs(o), "--confirm"]);
  invalidateCache();
  return out.trim();
}

/** `get settings` — verified minimal ({aclsExternallyManagedOn} visible under current scopes). Return raw KV. */
export async function getTailnetSettings(): Promise<Record<string, unknown>> {
  const raw = await runJson<any>(["get", "settings"]);
  return (Array.isArray(raw) ? raw[0] : raw) ?? {};
}

/**
 * N9 contacts read (`get contacts`). Verified under `account_settings:read`:
 * 200, flat `{account,security,support}` each `{email,needsVerification}`
 * (lowerCamelCase); "" / absent email = role unset. Writing contacts is
 * `setContact` (batch-B `account_settings` scope, gated by Write Protection).
 */
export async function getContacts(opts: { force?: boolean } = {}): Promise<TailnetContacts> {
  const raw = await cachedJson<any>(["get", "contacts"], 60_000, opts.force);
  const one = (c: unknown) => {
    if (!c || typeof c !== "object") return undefined;
    const o = c as Record<string, unknown>;
    return {
      email: pick<string>(o, "email", "Email") ?? "",
      needsVerification: pick<boolean>(o, "needsVerification", "NeedsVerification") ?? false,
    };
  };
  return {
    account: one(raw?.account ?? raw?.Account),
    security: one(raw?.security ?? raw?.Security),
    support: one(raw?.support ?? raw?.Support),
  };
}

// ---------------------------------------------------------------------------
// N6 / N10 / N11 read-only admin surfaces (batch-A read scopes, all granted).
// List unwrapping is defensive: verified empty shapes differ per endpoint —
// `list webhooks` and `list invites device` return bare `null`, `list oauth-apps`
// returns {oauthApps:[…]}, `list users` returns a bare array. Item shapes for
// webhook/oauth-app/invite are unverified (none on the dev tailnet) → ApiRecord.
// ---------------------------------------------------------------------------

/** N6 `list users` — verified bare array of user objects (lowerCamelCase). */
export async function listUsers(opts: { force?: boolean } = {}): Promise<User[]> {
  const raw = await cachedJson<any>(["list", "users"], 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.users ?? []);
  return (arr ?? []).map(normalizeUser);
}

/** N6 `get user --user <email-or-UID>` — verified identical shape to a list item. */
export async function getUser(userId: string): Promise<User | undefined> {
  const raw = await runJson<any>(["get", "user", "--user", userId]);
  return raw ? normalizeUser(raw) : undefined;
}

/** N10 `list webhooks` — verified empty returns bare `null` (NOT a wrapper). */
export async function listWebhooks(opts: { force?: boolean } = {}): Promise<ApiRecord[]> {
  const raw = await cachedJson<any>(["list", "webhooks"], 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.webhooks ?? []);
  return (arr ?? []).map(normalizeRecord);
}

/** N10 `get webhook --id <id>`. */
export async function getWebhook(id: string): Promise<ApiRecord | undefined> {
  const raw = await runJson<any>(["get", "webhook", "--id", id]);
  return raw ? normalizeRecord(raw) : undefined;
}

/** N11 `list oauth-apps` — verified {oauthApps:[…]} wrapper (empty list here). */
export async function listOAuthApps(opts: { force?: boolean } = {}): Promise<ApiRecord[]> {
  const raw = await cachedJson<any>(["list", "oauth-apps"], 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.oauthApps ?? []);
  return (arr ?? []).map(normalizeRecord);
}

/** N11 `get oauth-app --id <id>`. */
export async function getOAuthApp(id: string): Promise<ApiRecord | undefined> {
  const raw = await runJson<any>(["get", "oauth-app", "--id", id]);
  return raw ? normalizeRecord(raw) : undefined;
}

/**
 * N6 device invites (`list invites device --device <nodeId> --state all`).
 * Verified empty returns bare `null`. Per-device by design (avoids N+1, NFR-1);
 * surfaced in device-detail. `list invites user` (/user-invites) is structurally
 * unusable under OAuth — not under any scope (docs/API-SCOPES.md) — so it is
 * intentionally NOT exposed.
 */
export async function listDeviceInvites(nodeId: string, opts: { force?: boolean } = {}): Promise<ApiRecord[]> {
  const raw = await cachedJson<any>(
    ["list", "invites", "device", "--device", nodeId, "--state", "all"],
    60_000,
    opts.force,
  );
  const arr = Array.isArray(raw) ? raw : (raw?.invites ?? raw?.deviceInvites ?? []);
  return (arr ?? []).map(normalizeRecord);
}

// ---------------------------------------------------------------------------
// Batch-B write surfaces (N6/N8/N9/N10/N11). Hard rules (CLAUDE.md): every
// write awaits assertWritable() BEFORE spawn (FR-C5 fail-closed); tscli write
// receipts are human text (no stable JSON) -> runText (exit 0 = success); success
// invalidates cache so views refetch. Destructive ops add confirmAlert in the UI
// (FR-C3). Batch-B WRITE scopes must be granted by the user (API-SCOPES, Current
// grant set); until then these reach the API and 404 (scope-missing disguise).
// pflag bool flags need the `--flag=value` form.
// ---------------------------------------------------------------------------

/** N8 `set policy --body <hujson> [--if-match <etag>]` — WHOLE-FILE replace.
 * Caller MUST archive the pre-edit text first (savePolicyBackup, FR-B5 archival). */
export async function setPolicy(body: string, ifMatch?: string): Promise<string> {
  await assertWritable("set policy");
  const args = ["set", "policy", "--body", body];
  if (ifMatch) args.push("--if-match", ifMatch);
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

/** N6 `delete user --user <id>` — removes the user AND their devices. HIGH RISK. */
export async function deleteUser(userId: string): Promise<string> {
  await assertWritable("delete user");
  const out = await runText(["delete", "user", "--user", userId]);
  invalidateCache();
  return out.trim();
}

/** N10 `create webhook --url <url> [--provider <p>] [--subscription <s>…]`. */
export async function createWebhook(o: { url: string; provider?: string; subscriptions?: string[] }): Promise<string> {
  await assertWritable("create webhook");
  const args = ["create", "webhook", "--url", o.url];
  if (o.provider) args.push("--provider", o.provider);
  for (const s of o.subscriptions ?? []) args.push("--subscription", s);
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

/** N10 `set webhook --id <id> [--subscription <s>…] [--rotate]` (update / rotate secret). */
export async function updateWebhook(o: { id: string; subscriptions?: string[]; rotate?: boolean }): Promise<string> {
  await assertWritable("set webhook");
  const args = ["set", "webhook", "--id", o.id];
  for (const s of o.subscriptions ?? []) args.push("--subscription", s);
  if (o.rotate) args.push("--rotate");
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

/** N10 `delete webhook --id <id>`. */
export async function deleteWebhook(id: string): Promise<string> {
  await assertWritable("delete webhook");
  const out = await runText(["delete", "webhook", "--id", id]);
  invalidateCache();
  return out.trim();
}

export interface OAuthAppInput {
  name?: string;
  description?: string;
  scopes?: string[];
  redirectUris?: string[];
  nodeAttributes?: string[];
}

function oauthAppArgs(o: OAuthAppInput): string[] {
  const args: string[] = [];
  if (o.name) args.push("--name", o.name);
  if (o.description) args.push("--description", o.description);
  for (const s of o.scopes ?? []) args.push("--scope", s);
  for (const r of o.redirectUris ?? []) args.push("--redirect-uri", r);
  for (const a of o.nodeAttributes ?? []) args.push("--allowed-node-attribute", a);
  return args;
}

/** N11 `create oauth-app --name <name> [--description/--scope/--redirect-uri/--allowed-node-attribute …]`. */
export async function createOAuthApp(o: OAuthAppInput): Promise<string> {
  await assertWritable("create oauth-app");
  const out = await runText(["create", "oauth-app", ...oauthAppArgs(o)]);
  invalidateCache();
  return out.trim();
}

/** N11 `set oauth-app --id <id> […]`. */
export async function updateOAuthApp(id: string, o: OAuthAppInput): Promise<string> {
  await assertWritable("set oauth-app");
  const out = await runText(["set", "oauth-app", "--id", id, ...oauthAppArgs(o)]);
  invalidateCache();
  return out.trim();
}

/** N11 `delete oauth-app --id <id>`. */
export async function deleteOAuthApp(id: string): Promise<string> {
  await assertWritable("delete oauth-app");
  const out = await runText(["delete", "oauth-app", "--id", id]);
  invalidateCache();
  return out.trim();
}

/** N9 `set contact --type <primary|billing|security> [--email <e>] [--resend]`. */
export async function setContact(o: { type: string; email?: string; resend?: boolean }): Promise<string> {
  await assertWritable("set contact");
  const args = ["set", "contact", "--type", o.type];
  if (o.email) args.push("--email", o.email);
  if (o.resend) args.push("--resend");
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

/** N9 `set settings` — partial update (only provided flags change). Bool flags use
 * `--flag=value`. network-flow-logging is paid-plan (Personal out-of-scope) and
 * intentionally NOT exposed here. */
export interface SettingsInput {
  devicesApproval?: boolean;
  devicesAutoUpdates?: boolean;
  devicesKeyDurationDays?: number;
  usersApproval?: boolean;
  usersRoleAllowedToJoin?: string;
  postureIdentityCollection?: boolean;
  regionalRouting?: boolean;
  routeSelection?: string;
  adminConsoleSessionTimeoutMinutes?: number;
}

export async function setSettings(o: SettingsInput): Promise<string> {
  await assertWritable("set settings");
  const args = ["set", "settings"];
  if (o.devicesApproval !== undefined) args.push(`--devices-approval=${o.devicesApproval}`);
  if (o.devicesAutoUpdates !== undefined) args.push(`--devices-auto-updates=${o.devicesAutoUpdates}`);
  if (o.devicesKeyDurationDays !== undefined) args.push("--devices-key-duration", String(o.devicesKeyDurationDays));
  if (o.usersApproval !== undefined) args.push(`--users-approval=${o.usersApproval}`);
  if (o.usersRoleAllowedToJoin) args.push("--users-role-join", o.usersRoleAllowedToJoin);
  if (o.postureIdentityCollection !== undefined)
    args.push(`--posture-identity-collection=${o.postureIdentityCollection}`);
  if (o.regionalRouting !== undefined) args.push(`--regional-routing=${o.regionalRouting}`);
  if (o.routeSelection) args.push("--route-selection", o.routeSelection);
  if (o.adminConsoleSessionTimeoutMinutes !== undefined)
    args.push("--admin-console-session-timeout-minutes", String(o.adminConsoleSessionTimeoutMinutes));
  const out = await runText(args);
  invalidateCache();
  return out.trim();
}

// ---------------------------------------------------------------------------
// Policy archival (FR-B5): snapshot the pre-edit policy text in LocalStorage
// so a whole-file replace can be rolled back. Not a credential (NFR-5 unaffected).
// ---------------------------------------------------------------------------

const POLICY_BACKUP_KEY = "policyBackup";

/**
 * Archive the pre-edit policy text, scoped to the resolved tailnet so a backup
 * from tailnet A can never be whole-file-replaced into tailnet B.
 * Throws on storage failure: callers MUST abort the replace (no silent loss of
 * the promised rollback path).
 */
export async function savePolicyBackup(text: string): Promise<void> {
  const tailnet = await resolveTailnetScope();
  await raycastApi.LocalStorage.setItem(POLICY_BACKUP_KEY, JSON.stringify({ at: Date.now(), text, tailnet }));
}

export async function loadPolicyBackup(): Promise<{ text: string; at: number; tailnet: string | null } | null> {
  try {
    const raw = await raycastApi.LocalStorage.getItem<string>(POLICY_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; text?: string; tailnet?: string };
    if (typeof parsed?.text !== "string" || typeof parsed.at !== "number") return null;
    return { text: parsed.text, at: parsed.at, tailnet: typeof parsed.tailnet === "string" ? parsed.tailnet : null };
  } catch {
    return null;
  }
}

/** `get policy` returns HuJSON **text** (verified), not JSON. */
export async function getPolicyText(): Promise<string> {
  return await runText(["get", "policy"]);
}

/** Org tailnet listing (works with org-level tailnets:read, verified 200). */
export async function listOrgTailnets(opts: { force?: boolean } = {}): Promise<Tailnet[]> {
  const raw = await cachedJson<any>(["list", "tailnets"], 10 * 60_000, opts.force);
  const arr = Array.isArray(raw) ? raw : (raw?.tailnets ?? []);
  return arr.map((t: any) => ({
    name: pick<string>(t, "name", "Name") ?? pick<string>(t, "tailnet", "Tailnet"),
    displayName: pick<string>(t, "displayName", "DisplayName"),
    id: pick<string>(t, "id", "ID"),
    orgId: pick<string>(t, "orgId", "OrgId"),
    createdAt: pick<string>(t, "createdAt", "CreatedAt"),
  }));
}

function asStringArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
