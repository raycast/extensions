import { LocalStorage } from "@raycast/api";
import { dataplaneEnabled, dataplaneSummary, getDataplane, peerForDevice } from "../api/surge";
import {
  SETUP_GUIDE_KINDS,
  backgroundTtlMs,
  listDevices,
  resolveSelfDevice,
  resolveTailnetScope,
  widgetContextKey,
} from "../api/tscli";
import { dataplaneBadge, Device, SurgeDataplane } from "../types";
import { deviceLabel, deviceStateLabel, primaryIp, relTime, sortDevices } from "./format";

/** Shared device-widget snapshot (NFR-1 cadence gate; see `widget-devices.tsx`). */
export interface WidgetDeviceRow {
  label: string;
  ip?: string;
  online: boolean;
  full: string;
  /** FR-B9: local (Surge) path badge, only when opt-in is on and peer is live */
  badge?: string;
  /** N21: row is the resolved "this machine" device */
  self?: boolean;
}
export interface DevicesSnapshot {
  /** epoch ms of the underlying fetch — cadence gate across widget runs */
  at: number;
  /** tailnet/self-binding/Surge/cadence fingerprint; a mismatch invalidates the snapshot */
  ctx: string;
  errored: boolean;
  /** FR-C6: errored specifically due to a cold-start setup failure (binary/version/credentials) */
  setup?: boolean;
  items: WidgetDeviceRow[];
}

export const DEVICES_SNAPSHOT_KEY = "widget-devices-snapshot";
export const DEVICE_ROWS_CAP = 12;

/**
 * Widgets wake on a 1m platform tick for RENDER freshness (command-driven
 * snapshot syncs appear within a minute), but their own background PULL is
 * floored at 2m — `max(refreshInterval, 2m)` — so the 1m tick never silently
 * multiplies API load (review #35673 P1: 5m→1m ticks would otherwise pull
 * every wake at the default 1m cadence).
 */
export const WIDGET_PULL_FLOOR_MS = 2 * 60_000;
export function widgetPullTtlMs(): number {
  return Math.max(backgroundTtlMs(), WIDGET_PULL_FLOOR_MS);
}

export function buildDeviceRows(devices: Device[], dp: SurgeDataplane | null, selfId?: string): WidgetDeviceRow[] {
  return sortDevices(devices)
    .slice(0, DEVICE_ROWS_CAP)
    .map((d) => ({
      label: deviceLabel(d),
      ip: primaryIp(d),
      online: d.online,
      full: d.ips.join(", "),
      badge: dp ? dataplaneBadge(peerForDevice(dp, d.id, d.name, d.ips)) : undefined,
      self: !!selfId && d.id === selfId,
    }));
}

/**
 * Refresh the devices-widget snapshot from a foreground device view.
 * Rationale: the widget only refetches at its background cadence, so a user who
 * just changed network state (e.g. disconnected Surge) and confirmed it in All
 * Devices / My Devices would still see stale widget rows until the next tick —
 * ambiguous. A successful foreground fetch counts as a freshness signal: rewrite
 * the snapshot (`at = now`, current context fingerprint) so the next widget
 * paint serves the same data the user just saw. All adapter reads here are cache
 * hits behind the foreground fetch. Best-effort: a failure (or a still-loading
 * dataplane error) must never poison the snapshot — the widget then just falls
 * back to its normal tick. Only full-tailnet fetches should call this (a subset
 * list like Exit Nodes would clobber the widget content).
 */
export async function syncDevicesWidgetSnapshot(): Promise<void> {
  try {
    const [devices, dp, self] = await Promise.all([
      listDevices(),
      dataplaneEnabled() ? getDataplane() : Promise.resolve(null),
      resolveSelfDevice(),
    ]);
    const snapshot: DevicesSnapshot = {
      at: Date.now(),
      ctx: await widgetContextKey(),
      errored: false,
      items: buildDeviceRows(devices, dp, self.device?.id),
    };
    await LocalStorage.setItem(DEVICES_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore — widget keeps its last good snapshot and next scheduled tick
  }
}

/** Shared status-widget snapshot (cadence gate semantics identical to devices). */
export interface StatusData {
  title: string;
  subtitle: string;
  online: boolean;
}
export interface StatusSnapshot extends StatusData {
  at: number;
  ctx: string;
  /** true when resolution failed; failed snapshots are never persisted */
  errored: boolean;
  /** FR-C6: errored specifically due to a cold-start setup failure */
  setup?: boolean;
}

export const STATUS_SNAPSHOT_KEY = "widget-status-snapshot";

/** Pure card-field builder from already-resolved inputs (shared by widget fetch and command sync). */
export function buildStatusFields(
  device: Device | undefined,
  tailnet?: string,
  dp?: SurgeDataplane | null,
): StatusData {
  // FR-B9: local (Surge) path summary, opt-in only
  const localBit = dp ? (dp.derpOnly ? "local: DERP-only" : dataplaneSummary(dp)) : undefined;
  if (device) {
    const online = device.online;
    const ip = primaryIp(device);
    const bits = [deviceStateLabel(device), ip, tailnet, localBit].filter(Boolean);
    const subtitle =
      bits.join(" · ") + (device.online ? "" : device.lastSeen ? ` · seen ${relTime(device.lastSeen)}` : "");
    return { title: `${deviceLabel(device)}${online ? "" : " · offline"}`, subtitle, online };
  }
  return { title: "Tailscale · not bound", subtitle: "Open My Devices and pick this machine", online: false };
}

export async function buildStatusData(): Promise<Omit<StatusSnapshot, "ctx">> {
  try {
    const [{ device }, tailnet, dp] = await Promise.all([
      resolveSelfDevice({ ttlMs: backgroundTtlMs() }),
      resolveTailnetScope(),
      dataplaneEnabled() ? getDataplane() : Promise.resolve(null),
    ]);
    return { at: Date.now(), errored: false, ...buildStatusFields(device, tailnet, dp) };
  } catch (e: any) {
    return {
      at: Date.now(),
      errored: true,
      setup: (SETUP_GUIDE_KINDS as readonly string[]).includes(e?.kind),
      title: "Tailscale (tscli)",
      subtitle: `⚠️ ${String(e?.message ?? e)
        .split("\n")[0]
        .slice(0, 60)}`,
      online: false,
    };
  }
}

/**
 * Refresh the status-widget snapshot from the Status command run, REUSING the
 * data the command already fetched (device / tailnet / dataplane) — a sync must
 * never trigger a second round of probes for the same tick.
 * Provenance invariant: every snapshot write is backed by a fetch at most one
 * cadence TTL old, and each widget still self-refetches whenever the snapshot
 * age exceeds `refreshInterval` (gate in the widget `load()`) with or without
 * foreground activity — syncs ADD freshness, they never replace the pull.
 * Best-effort; errored state is never persisted (widget falls back to its tick).
 */
export async function syncStatusWidgetSnapshot(
  device: Device | undefined,
  tailnet: string | undefined,
  dp: SurgeDataplane | null,
): Promise<void> {
  try {
    const fresh: StatusSnapshot = {
      at: Date.now(),
      ctx: await widgetContextKey(),
      errored: false,
      ...buildStatusFields(device, tailnet, dp),
    };
    await LocalStorage.setItem(STATUS_SNAPSHOT_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
}
