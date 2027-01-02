import { setNetworkSalt } from "../network";
import { LocalStorage } from "@raycast/api";
import { randomBytes } from "node:crypto";
import type { LocationAuthorization, SpeedResult } from "../types";
import { isIpv4, isIpv6 } from "../parse/ifconfig";

const KEYS = {
  speed: "speed-results-v1",
  auth: "location-authorization",
  fingerprint: "network-fingerprint",
  known: "known-networks-v1",
  autoRuns: "auto-speed-runs-v1",
  salt: "fingerprint-salt",
  target: "ping-target-override",
  paused: "background-checks-paused",
  previousDns: "previous-dns-v1",
} as const;

/** The ping target set in the Internet pane (overrides the preference), or null. */
export async function loadTargetOverride(): Promise<string | null> {
  return (await LocalStorage.getItem<string>(KEYS.target)) ?? null;
}

export async function saveTargetOverride(target: string | null): Promise<void> {
  if (target) await LocalStorage.setItem(KEYS.target, target);
  else await LocalStorage.removeItem(KEYS.target);
}

/** Background checks paused (menu bar and automatic speed test): since when, or null. */
export async function loadPaused(): Promise<number | null> {
  const v = await LocalStorage.getItem<string>(KEYS.paused);
  return v ? Number(v) || Date.now() : null;
}

export async function savePaused(paused: boolean): Promise<void> {
  if (paused) await LocalStorage.setItem(KEYS.paused, String(Date.now()));
  else await LocalStorage.removeItem(KEYS.paused);
}

/** DNS servers you had set by hand before a switch replaced them, per network service ("Wi-Fi"). */
export interface PreviousDns {
  service: string;
  servers: string[];
  at: number;
}

/** The servers a switch replaced on `service`, for Restore Previous DNS; only IP addresses are ever returned. */
export async function loadPreviousDns(service: string): Promise<PreviousDns | null> {
  const all = await readJson<Record<string, PreviousDns>>(KEYS.previousDns, {});
  const p = all[service];
  if (!p || !Array.isArray(p.servers) || p.servers.length === 0) return null;
  return p.servers.every((ip) => typeof ip === "string" && (isIpv4(ip) || isIpv6(ip))) ? p : null;
}

export function savePreviousDns(service: string, servers: string[] | null): Promise<void> {
  return serial(async () => {
    const all = await readJson<Record<string, PreviousDns>>(KEYS.previousDns, {});
    if (servers?.length) all[service] = { service, servers, at: Date.now() };
    else delete all[service];
    await writeJson(KEYS.previousDns, all);
  });
}

const SPEED_MAX = 50;

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await LocalStorage.getItem<string>(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const writeJson = (key: string, value: unknown) => LocalStorage.setItem(key, JSON.stringify(value));

/**
 * Read-modify-write updates run one after another, so two views (or the monitor and a speed test) can't
 * overwrite each other's results.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

export async function loadSpeedResults(): Promise<SpeedResult[]> {
  return readJson<SpeedResult[]>(KEYS.speed, []);
}

export async function addSpeedResult(result: SpeedResult): Promise<void> {
  return serial(async () => {
    const all = (await loadSpeedResults()).concat(result).slice(-SPEED_MAX);
    await writeJson(KEYS.speed, all);
  });
}

export async function lastSpeedResult(networkKey?: string | null): Promise<SpeedResult | null> {
  const all = await loadSpeedResults();
  // With a network key: the newest result from that network only (another network's says nothing here).
  if (networkKey !== undefined)
    return [...all].reverse().find((s) => networkKey && s.networkKey === networkKey) ?? null;
  return all.at(-1) ?? null;
}

/** What the helper app last reported about Location: names are only read automatically once allowed. */
export async function loadAuthorization(): Promise<LocationAuthorization | null> {
  return ((await LocalStorage.getItem<string>(KEYS.auth)) as LocationAuthorization | undefined) ?? null;
}

export async function saveAuthorization(auth: LocationAuthorization): Promise<void> {
  await LocalStorage.setItem(KEYS.auth, auth);
}

export async function loadFingerprint(): Promise<string | null> {
  return (await LocalStorage.getItem<string>(KEYS.fingerprint)) ?? null;
}

export async function saveFingerprint(fingerprint: string): Promise<void> {
  await LocalStorage.setItem(KEYS.fingerprint, fingerprint);
}

/** Networks (by key) that had a speed test, for "new networks only". */
export async function loadKnownNetworks(): Promise<string[]> {
  return readJson<string[]>(KEYS.known, []);
}

export async function addKnownNetwork(key: string): Promise<void> {
  return serial(async () => {
    const known = await loadKnownNetworks();
    if (!known.includes(key)) await writeJson(KEYS.known, known.concat(key).slice(-500));
  });
}

/** Last automatic speed test per network, for the one-per-hour limit. */
export async function loadAutoRuns(): Promise<Record<string, number>> {
  return readJson<Record<string, number>>(KEYS.autoRuns, {});
}

export async function saveAutoRun(key: string, at: number): Promise<void> {
  return serial(async () => {
    const runs = await loadAutoRuns();
    runs[key] = at;
    await writeJson(KEYS.autoRuns, runs);
  });
}

/** Read (or created) once per process; a failed read is tried again on the next call. */
let saltLoad: Promise<string> | null = null;

/** A random salt for the network fingerprint, created once per install. */
export function loadSalt(): Promise<string> {
  saltLoad ??= (async () => {
    const existing = await LocalStorage.getItem<string>(KEYS.salt);
    const salt = existing ?? randomBytes(16).toString("hex");
    if (!existing) await LocalStorage.setItem(KEYS.salt, salt);
    // The same salt keys the speed-test history (networkKey).
    setNetworkSalt(salt);
    return salt;
  })().catch((error: unknown) => {
    saltLoad = null;
    throw error;
  });
  return saltLoad;
}
