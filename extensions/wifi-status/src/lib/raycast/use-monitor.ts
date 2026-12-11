import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import type { CollectPlan } from "../collect";
import { historyPoint, type HistoryPoint, type MetricId } from "../model";
import {
  ActivityHold,
  Debouncer,
  MEDIAN_WINDOW,
  ScaleTracker,
  smoothReadings,
  withStableTones,
  type ScaleKey,
} from "../calm";
import type { Readings } from "../types";
import { checkIpv6, measureMtu, getPublicIp } from "../collect";
import { exec } from "../exec";
import type { Ipv6Reading, MtuReading, PublicIpReading } from "../types";
import { collectOnce } from "./context";
import { sameNetwork } from "../network";
import { PauseGate } from "../pause";

async function slowChecks() {
  const [mtu, publicIp, ipv6] = await Promise.all([
    measureMtu(exec).catch(() => null),
    getPublicIp(exec).catch(() => null),
    checkIpv6(exec).catch(() => null),
  ]);
  return { mtu, publicIp, ipv6 };
}

const HISTORY = 90; // 90 refreshes of ~2 s = the last 3 minutes
/** A pause this long (a speed test, sleep) starts the charts and medians again: older samples aren't "now". */
const GAP_MS = 30_000;

/** The activity verdicts' hold, reset with the rest on a new network (the main view applies it). */
export function activityHold(): ActivityHold {
  return shared.calm.hold;
}

/**
 * Which checks run in refresh number `n` (one refresh takes about 2 seconds). The first refresh only pings,
 * so the verdict appears within about 2 seconds. MTU and public IP never run inside a refresh: they can take
 * many seconds when the line is bad, so they run on their own (see `slowChecks`).
 */
function planFor(n: number): CollectPlan {
  return {
    pingCount: 10,
    connections: n % 5 === 1, // every ~10 s: lsof, netstat
    medium: n % 5 === 1, // DNS source and consistency, VPN, login page
    slow: false,
    names: n % 30 === 1,
    scan: n % 150 === 2, // every ~5 min: nearby networks (the radio leaves its channel for a few seconds)
  };
}

interface Snapshot {
  /** Calm readings: the median of the last 5 samples, with debounced tones (calm.ts). */
  readings: Readings | null;
  /** The latest sample as measured (for fixes, reports and the next collect). */
  raw: Readings | null;
  /** Raw samples of the last minute (the charts draw their running median). */
  history: HistoryPoint[];
  /** Each chart's fixed y-scale, with hysteresis. */
  scales: Partial<Record<ScaleKey, [number, number]>>;
  refreshing: boolean;
}

/** The charts the main view draws (one per layer, and the Overview's at-a-glance trends). */
const CHART_METRICS: MetricId[] = [
  "rssi",
  "snr",
  "noise",
  "linkRate",
  "routerPing",
  "routerJitter",
  "routerLoss",
  "internetPing",
  "internetJitter",
  "internetLoss",
  "dnsLookup",
  "openConnections",
];

/**
 * One measuring loop per extension process, shared by every view that shows live readings: a second view
 * must never start a second set of pings (that would double the traffic and skew both). The loop runs while
 * at least one view is subscribed.
 */
const shared = {
  snapshot: { readings: null, raw: null, history: [], scales: {}, refreshing: true } as Snapshot,
  /** The last raw samples for the medians, the tone debouncer and the chart scales: reset on a new network. */
  calm: { window: [] as Readings[], debouncer: new Debouncer(), scales: new ScaleTracker(), hold: new ActivityHold() },
  /** Access point changes this session (needs Location for the access point's address). */
  roams: { bssid: null as string | null, count: 0, lastAt: null as number | null },
  slow: { mtu: null, publicIp: null, ipv6: null, at: 0, running: false } as {
    mtu: MtuReading | null;
    publicIp: PublicIpReading | null;
    ipv6: Ipv6Reading | null;
    at: number;
    running: boolean;
  },
  listeners: new Set<(s: Snapshot) => void>(),
  running: false,
  forceFull: false,
  forceSlow: false,
  slowGeneration: 0,
  nudge: () => undefined as void,
  /** The last measurement error shown, so a lasting one isn't toasted every refresh. */
  lastError: null as string | null,
};

/** Who keeps the live measurements paused; the last one to let go wakes the loop. */
const gate = new PauseGate(() => shared.nudge());

/**
 * Pauses the live measurements for `owner` ("speed-test", "nearby-scan", "radar-scan"): the pings, connection counts
 * and the Wi-Fi scan would add traffic to a speed test, take the radio during a scan, and loaded latency would land
 * in the history. Each owner pauses and resumes on its own; the measurements resume once no owner is left. Pausing
 * resolves when the measurement cycle under way has ended, so `await pauseMonitor(owner, true)` before starting.
 */
export function pauseMonitor(owner: string, on: boolean): Promise<void> {
  return gate.set(owner, on);
}

function publish(patch: Partial<Snapshot>) {
  shared.snapshot = { ...shared.snapshot, ...patch };
  for (const l of shared.listeners) l(shared.snapshot);
}

async function loop() {
  shared.running = true;
  let n = 0;
  while (shared.listeners.size > 0) {
    if (gate.paused) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 500);
        shared.nudge = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      continue;
    }
    publish({ refreshing: true });
    const ended = gate.begin();
    try {
      const plan = shared.forceFull ? { ...planFor(1), connections: true, medium: true, names: true } : planFor(n);
      shared.forceFull = false;
      // MTU and public IP: started at most once a minute in the background, merged when they arrive.
      if (!shared.slow.running && (shared.forceSlow || Date.now() - shared.slow.at > 60_000)) {
        shared.forceSlow = false;
        shared.slow.running = true;
        const generation = ++shared.slowGeneration;
        void slowChecks().then((slow) => {
          // A run started on the previous network must not overwrite the reset after a switch.
          if (generation !== shared.slowGeneration) return;
          shared.slow = { ...slow, at: Date.now(), running: false };
          shared.nudge();
        });
      }
      const last = shared.snapshot.raw;
      const previous = last
        ? {
            ...last,
            mtu: shared.slow.mtu ?? last.mtu,
            publicIp: shared.slow.publicIp ?? last.publicIp,
            ipv6: shared.slow.ipv6 ?? last.ipv6,
          }
        : null;
      const collected = await collectOnce(previous, plan);
      // Roams: the access point changed while the network stayed the same.
      const bssid = collected.names?.bssid ?? collected.wifi?.bssid ?? null;
      if (
        bssid &&
        shared.roams.bssid &&
        bssid !== shared.roams.bssid &&
        sameNetwork(previous ?? collected, collected)
      ) {
        shared.roams.count++;
        shared.roams.lastAt = collected.at;
      }
      if (bssid) shared.roams.bssid = bssid;
      const r = { ...collected, session: { roams: shared.roams.count, lastRoamAt: shared.roams.lastAt } };
      // Joined another network: the old MTU and public IP no longer apply; measure them again.
      const switched = Boolean(previous && !sameNetwork(previous, r));
      if (switched) {
        shared.slowGeneration++;
        shared.slow = { mtu: null, publicIp: null, ipv6: null, at: 0, running: false };
        shared.roams = { bssid: null, count: 0, lastAt: null };
        shared.forceSlow = true;
        shared.forceFull = true;
      }
      // The last minutes' charts, medians and held tones belong to the old network, or to before a long gap
      // (a speed test, sleep): start them again.
      const gap = Boolean(last && r.at - last.at > GAP_MS);
      if (switched || gap) {
        shared.calm.window = [];
        shared.calm.debouncer.reset();
        shared.calm.scales.reset();
        shared.calm.hold.reset();
      }
      const kept = switched || gap ? [] : shared.snapshot.history;
      const history = kept.concat(historyPoint(r)).slice(-HISTORY);
      shared.calm.window = shared.calm.window.concat(r).slice(-MEDIAN_WINDOW);
      const calm = withStableTones(smoothReadings(shared.calm.window)!, shared.calm.debouncer);
      const scales = shared.calm.scales.all(history, Date.now(), CHART_METRICS);
      publish({ readings: calm, raw: r, history, scales, refreshing: false });
      shared.lastError = null;
    } catch (error) {
      // First, before the toast: a failed cycle must never leave the spinner on.
      publish({ refreshing: false });
      // Once per distinct problem, not every 2 seconds while it lasts.
      const message = error instanceof Error ? error.message : String(error);
      if (message !== shared.lastError) {
        shared.lastError = message;
        await showFailureToast(error, { title: "Couldn't measure the connection" });
      }
    } finally {
      ended();
    }
    n++;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 200);
      shared.nudge = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
  shared.running = false;
}

/** Live readings, refreshed about every 2 seconds while any view uses them. */
export function useMonitor() {
  const [snapshot, setSnapshot] = useState<Snapshot>(shared.snapshot);
  useEffect(() => {
    shared.listeners.add(setSnapshot);
    if (!shared.running) void loop();
    return () => {
      shared.listeners.delete(setSnapshot);
    };
  }, []);
  /** Runs the slow checks (names, MTU, public IP) in the next refresh, e.g. after a fix. */
  const refreshAll = () => {
    shared.forceFull = true;
    shared.forceSlow = true;
    shared.nudge();
  };
  return { ...snapshot, refreshAll };
}
