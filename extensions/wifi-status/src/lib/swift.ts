import { chmod } from "node:fs/promises";
import type { Exec } from "./exec";
import type { NamesResult, NearbyNetwork, WiFiSnapshot } from "./types";

/**
 * Calls an `@raycast` function of the compiled Swift helper the same way Raycast's Swift bridge does:
 * `<binary> <function> <json argument>...`, result as JSON on stdout. Calling the binary directly (instead
 * of the generated `swift:` import) lets the radar stream lines, and lets the dev probe use the same code.
 */
export async function runSwift<T>(exec: Exec, binary: string, fn: string, args: unknown[] = [], timeoutMs = 15_000) {
  await ensureExecutable(binary);
  const result = await exec(binary, [fn, ...args.map((a) => JSON.stringify(a))], { timeoutMs });
  if (result.code !== 0) {
    const message = (result.stderr || result.stdout).trim().split("\n").at(-1) || `exit ${result.code}`;
    throw new Error(`Swift ${fn} failed: ${message}`);
  }
  const out = result.stdout.trim();
  return (out ? JSON.parse(out) : null) as T;
}

/** Swift's encoder leaves out nil values; this turns them into explicit nulls. */
export function normalizeSnapshot(raw: Partial<WiFiSnapshot> | null): WiFiSnapshot | null {
  if (!raw) return null;
  return {
    interfaceName: raw.interfaceName ?? null,
    powerOn: raw.powerOn ?? false,
    associated: raw.associated ?? false,
    rssi: raw.rssi ?? null,
    noise: raw.noise ?? null,
    txRate: raw.txRate ?? null,
    txPower: raw.txPower ?? null,
    channel: raw.channel ?? null,
    band: raw.band ?? null,
    channelWidth: raw.channelWidth ?? null,
    phyMode: raw.phyMode ?? null,
    security: raw.security ?? null,
    countryCode: raw.countryCode ?? null,
    ssid: raw.ssid ?? null,
    bssid: raw.bssid ?? null,
    expensive: raw.expensive ?? false,
    constrained: raw.constrained ?? false,
  };
}

export function normalizeNetworks(raw: Partial<NearbyNetwork>[] | null): NearbyNetwork[] {
  return (raw ?? []).map((n) => ({
    ssid: n.ssid ?? null,
    bssid: n.bssid ?? null,
    rssi: n.rssi ?? -100,
    noise: n.noise ?? -100,
    channel: n.channel ?? 0,
    band: n.band ?? null,
    channelWidth: n.channelWidth ?? null,
  }));
}

export function normalizeNames(raw: Partial<NamesResult> | null): NamesResult | null {
  if (!raw) return null;
  return {
    authorization: raw.authorization ?? "notDetermined",
    ssid: raw.ssid ?? null,
    bssid: raw.bssid ?? null,
    networks: raw.networks ? normalizeNetworks(raw.networks) : null,
  };
}

const madeExecutable = new Set<string>();

/** Raycast's own bridge does the same before every call: an installed asset may lack the execute bit. */
export async function ensureExecutable(binary: string): Promise<void> {
  if (madeExecutable.has(binary)) return;
  await chmod(binary, 0o755).catch(() => undefined);
  madeExecutable.add(binary);
}
