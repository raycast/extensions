import { analyzeChannels, type ChannelReport } from "../channels";
import { getRoute, getWifi, scanNetworks } from "../collect";
import { exec } from "../exec";
import { readNames, SWIFT_BINARY } from "./helper-app";
import { loadAuthorization, saveAuthorization } from "./storage";
import { pauseMonitor } from "./use-monitor";

export interface NearbyScan {
  report: ChannelReport;
  gateway: string | null;
  total: number;
  named: boolean;
  at: number;
}

let scans = 0;

/** Scans nearby networks (with names when Location is allowed). The live measurements pause meanwhile. */
export async function scanNearby(): Promise<NearbyScan> {
  const ctx = { exec, swiftBinary: SWIFT_BINARY, internetTarget: "1.1.1.1" };
  const wifi = await getWifi(ctx);
  const route = await getRoute(exec, wifi?.interfaceName ?? null);
  const authorized = (await loadAuthorization()) === "authorized";
  // A scan takes the radio off its channel for a moment: the live measurements wait meanwhile.
  // Its own owner per scan: one scan ending never resumes the measurements while another still runs.
  const owner = `nearby-scan-${++scans}`;
  await pauseMonitor(owner, true);
  let names: Awaited<ReturnType<typeof readNames>> | null = null;
  let networks;
  try {
    names = authorized ? await readNames(true).catch(() => null) : null;
    if (names) await saveAuthorization(names.authorization);
    networks = names?.networks ?? (await scanNetworks(ctx));
  } finally {
    void pauseMonitor(owner, false);
  }
  const withNames = wifi && names ? { ...wifi, ssid: names.ssid, bssid: names.bssid } : wifi;
  return {
    report: analyzeChannels(networks, withNames),
    gateway: route.gateway,
    total: networks.length,
    named: Boolean(names?.networks),
    at: Date.now(),
  };
}
