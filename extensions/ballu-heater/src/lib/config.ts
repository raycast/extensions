import { logger } from "@chrismessina/raycast-logger";
import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { discoverHeater } from "./discovery";
import type { HeaterState } from "./dps";
import { HeaterError } from "./errors";
import type { HeaterSettings } from "./heater";
import { Heater } from "./heater";
import type { WatchResult } from "./level-watch";
import { watchStateChange } from "./level-watch";
import type { DeviceConfig } from "./transport";
import { TIMEOUT_MS, withDevice } from "./transport";

const log = logger.child("[config]");

export function loadConfig(): { device: DeviceConfig; settings: HeaterSettings } {
  const prefs = getPreferenceValues<Preferences>();
  const config = {
    device: {
      id: prefs.deviceId.trim(),
      key: prefs.localKey.trim(),
      // Empty means "find the heater automatically".
      ip: (prefs.ipAddress ?? "").trim(),
      version: prefs.protocolVersion ?? "3.5",
    },
    settings: {
      displayUnit: prefs.temperatureUnit ?? "follow",
      preventOverheating: prefs.preventOverheating ?? true,
    },
  };
  // Only the non-secret settings: never the device config, which holds the id, key and IP address.
  log.debug("Config loaded", { ...config.settings, protocolVersion: config.device.version });
  return config;
}

/** Shortest connection attempt worth starting; less than this and the call rejects timeout instead. */
const MIN_ATTEMPT_MS = 500;
/** Longest a network search may take inside one call. */
const DISCOVERY_MS = 3000;
/** Longest the cached discovered address may try to connect, so a search and a retry still fit in the budget. */
const CACHED_ATTEMPT_MS = 2500;

/** LocalStorage key for the address discovery last found. Used only when the IP Address preference is empty. */
export const DISCOVERED_IP_KEY = "discoveredIp";

/** Searches the network for the heater and caches its address. Rejects not-found when nothing answers. */
async function discoverAndCache(deviceId: string, timeoutMs: number): Promise<string> {
  const found = await discoverHeater(deviceId, { timeoutMs });
  if (!found) throw new HeaterError("not-found");
  await LocalStorage.setItem(DISCOVERED_IP_KEY, found.ip);
  log.debug("Cached the discovered address", { version: found.version });
  return found.ip;
}

/** A failure before anything was sent: the address didn't answer, so trying another one can't repeat a write. */
const isConnectFailure = (e: unknown) =>
  e instanceof HeaterError && e.stage === "connect" && (e.code === "unreachable" || e.code === "timeout");

/**
 * Runs `fn` against the heater. The address is, in order: `options.ip`, the IP Address preference (never rediscovered),
 * the cached discovered address, or a fresh search. The cached address gets only part of the budget. If it fails to
 * connect (unreachable or timeout, before anything was sent), it is removed from the cache first, then searched for
 * again once and the operation retried once in the time left. If no time is left, the next call searches.
 */
export async function openHeater<T>(
  fn: (heater: Heater) => Promise<T>,
  options: { timeoutMs?: number; ip?: string } = {},
): Promise<T> {
  const { device, settings } = loadConfig();
  const { ip: override } = options;
  // One deadline for the whole call, so a failed cached address plus a search plus a second connection can never
  // stretch past the operation's budget (Codex R14-1). Each step gets only the time that is left.
  const deadline = performance.now() + Math.min(options.timeoutMs ?? TIMEOUT_MS, TIMEOUT_MS);
  const left = () => deadline - performance.now();
  const run = (ip: string, connectTimeoutMs?: number) => {
    const ms = left();
    if (ms < MIN_ATTEMPT_MS) throw new HeaterError("timeout");
    return withDevice({ ...device, ip }, (io) => fn(new Heater(io, settings)), { timeoutMs: ms, connectTimeoutMs });
  };
  const search = () => {
    const ms = Math.min(DISCOVERY_MS, left() - MIN_ATTEMPT_MS);
    if (ms <= 0) throw new HeaterError("timeout");
    return discoverAndCache(device.id, ms);
  };

  if (override) return run(override);
  if (device.ip) return run(device.ip);

  const cached = await LocalStorage.getItem<string>(DISCOVERED_IP_KEY);
  if (!cached) {
    log.debug("No saved address, searching the network");
    return run(await search());
  }
  try {
    return await run(cached, CACHED_ATTEMPT_MS);
  } catch (e) {
    if (!isConnectFailure(e)) throw e;
    // Forget it before anything else, so a call that runs out of time here still leaves the next one to search.
    await LocalStorage.removeItem(DISCOVERED_IP_KEY);
    log.info("Cached address didn't connect, cleared it and searching the network again");
    return run(await search());
  }
}

/**
 * After a confirmed mode change, re-reads the heater a few times. `state` is the latest full state it read (the one
 * where the power level changed, otherwise the last successful read); `failed` means a read failed or time ran out
 * before a change was seen. Each read's connection closes by itself at the time left in the watch.
 */
export function watchStateAfterModeChange(before: HeaterState): Promise<WatchResult<HeaterState>> {
  return watchStateChange(before.level, (budgetMs) => openHeater((h) => h.getState(), { timeoutMs: budgetMs }));
}
