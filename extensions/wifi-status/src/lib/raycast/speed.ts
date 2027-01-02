import { getGatewayMac, getRoute, getWifi } from "../collect";
import { meteredState, type Metered } from "../diagnose";
import { exec } from "../exec";
import { trafficPort } from "../fixes";
import { networkKey } from "../network";
import { runNetworkQuality, type SpeedProgress } from "../speedtest";
import type { Readings, SpeedResult } from "../types";
import { SWIFT_BINARY } from "./helper-app";
import { addKnownNetwork, addSpeedResult, loadAuthorization, loadSalt } from "./storage";
import { readNames } from "./helper-app";

/** The few readings a speed test needs: interface, router (network key), hotspot and Low Data Mode. */
export async function quickReadings(): Promise<Pick<Readings, "wifi" | "route" | "gatewayMac" | "names">> {
  const wifi = await getWifi({ exec, swiftBinary: SWIFT_BINARY, internetTarget: "1.1.1.1" }).catch(() => null);
  const route = await getRoute(exec, wifi?.interfaceName ?? null).catch(() => ({ gateway: null, interface: null }));
  const gatewayMac = await getGatewayMac(exec, route.gateway).catch(() => null);
  const names = (await loadAuthorization()) === "authorized" ? await readNames(false).catch(() => null) : null;
  return { wifi, route, gatewayMac, names };
}

/** Metered, unmetered or unknown (the Wi-Fi helper failed): only "unmetered" lets a test start unasked. */
export function metered(r: Pick<Readings, "wifi" | "route">): Metered {
  return meteredState(r);
}

export async function runSpeedTest(
  onProgress: (p: SpeedProgress) => void,
  r: Pick<Readings, "wifi" | "route" | "gatewayMac" | "names">,
  signal?: AbortSignal,
): Promise<SpeedResult> {
  const iface = trafficPort(r.route, r.wifi?.interfaceName ?? null);
  const outcome = await runNetworkQuality(onProgress, { interfaceName: iface, signal });
  await loadSalt();
  const key = networkKey(r);
  const result: SpeedResult = {
    ...outcome,
    at: Date.now(),
    networkKey: key,
    // Network names are not stored: the history is keyed by a hash of the router's address.
    networkName: null,
  };
  await addSpeedResult(result);
  if (key) await addKnownNetwork(key);
  return result;
}
