import type { BusyApi } from "../api/busy-api";
import { BusyError, toBusyError } from "../api/errors";
import type { DeviceStatus, TimerSnapshot } from "../types/schemas";
import type { Brightness } from "../types/display";
import { compareVersions } from "../utils/version";
import { getRunningApp, listApps } from "./apps";

/** First HTTP API with display, timer, brightness, volume, asset and sound endpoints as used here. */
export const MIN_API_VERSION = "23.0.0";
/** First HTTP API that documents the `apps/*` endpoints and reports the running app (firmware 1.6.2). */
export const APPS_API_VERSION = "29.1.0";
export const APPS_FIRMWARE_VERSION = "1.6.2";

/** A value that is loaded on its own, so one failed endpoint does not hide the others. */
export type Reading<T> = { ok: true; value: T } | { ok: false; error: BusyError };

export async function read<T>(load: Promise<T>): Promise<Reading<T>> {
  try {
    return { ok: true, value: await load };
  } catch (error) {
    return { ok: false, error: toBusyError(error) };
  }
}

export interface RunningApp {
  id: string;
  name: string;
}

export interface Dashboard {
  status: DeviceStatus;
  name: Reading<string>;
  runningApp: Reading<RunningApp | null>;
  brightness: Reading<Brightness>;
  volume: Reading<number>;
  timer: Reading<TimerSnapshot>;
  screen: Reading<Buffer>;
}

export async function getDashboard(api: BusyApi): Promise<Dashboard> {
  // Status goes first: when it fails, the device is offline or locked and the rest would fail too.
  const status = await api.status();
  const [name, runningApp, brightness, volume, timer, screen] = await Promise.all([
    read(api.name().then((result) => result.name)),
    read(getNamedRunningApp(api)),
    read(getBrightness(api)),
    read(api.volume().then((result) => result.volume)),
    read(api.snapshot()),
    read(getFrontScreen(api)),
  ]);
  return { status, name, runningApp, brightness, volume, timer, screen };
}

async function getNamedRunningApp(api: BusyApi): Promise<RunningApp | null> {
  const id = await getRunningApp(api);
  if (!id) return null;
  const apps = await read(listApps(api));
  return { id, name: (apps.ok && apps.value.find((app) => app.id === id)?.name) || id };
}

export async function getBrightness(api: BusyApi): Promise<Brightness> {
  const { value } = await api.brightness();
  return value === "auto" ? "auto" : Number(value);
}

export async function getFrontScreen(api: BusyApi): Promise<Buffer> {
  const pixels = Buffer.from(await api.frontScreen(), "base64");
  if (pixels.length !== 72 * 16 * 3) {
    throw new BusyError("invalid-response", "The display image has an unexpected size.");
  }
  return pixels;
}

export interface Compatibility {
  apiVersion: string;
  supported: boolean;
  appsSupported: boolean;
}

export function getCompatibility(apiVersion: string): Compatibility {
  return {
    apiVersion,
    supported: compareVersions(apiVersion, MIN_API_VERSION) >= 0,
    appsSupported: compareVersions(apiVersion, APPS_API_VERSION) >= 0,
  };
}

export interface ConnectionReport {
  reachable: Reading<Compatibility>;
  /** Null when the device was not reachable, so the password was not checked. */
  access: Reading<DeviceStatus> | null;
}

/** `version` needs no password, so it separates network problems from password problems. */
export async function testConnection(api: BusyApi): Promise<ConnectionReport> {
  const reachable = await read(
    api.version().then(
      (result) => getCompatibility(result.api_semver),
      (error: unknown) => {
        const { kind } = toBusyError(error);
        if (kind === "offline" || kind === "timeout" || kind === "auth") throw error;
        throw new BusyError("config", "The device at this address does not answer like a BUSY Bar.");
      },
    ),
  );
  return { reachable, access: reachable.ok ? await read(api.status()) : null };
}
