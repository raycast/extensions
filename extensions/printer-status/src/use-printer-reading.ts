import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getOidConfig, OidConfig } from "./constants";
import { fetchPrinterStats, PrinterStats } from "./snmp-client";

export interface PrinterReading {
  stats: PrinterStats;
  fetchedAt: number;
}

const fetchPrinterReading = async (host: string, community: string, oidConfig: OidConfig): Promise<PrinterReading> => {
  const stats = await fetchPrinterStats(host, community, oidConfig);
  return { stats, fetchedAt: Date.now() };
};

/** Reads the configured printer. The last reading is cached and stays available when the printer is offline. */
export const usePrinterReading = () => {
  const preferences = getPreferenceValues<Preferences>();
  // The arguments are the cache key, so a reading made with other OIDs is never reused.
  const args: Parameters<typeof fetchPrinterReading> = [
    preferences.printerIp,
    preferences.snmpCommunity || "public",
    getOidConfig(preferences),
  ];
  return useCachedPromise(fetchPrinterReading, args, {
    failureToastOptions: { title: "Failed to fetch printer status" },
  });
};

export const formatReadingTime = (fetchedAt: number): string =>
  new Date(fetchedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
