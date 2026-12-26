import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getOidConfig } from "./constants";
import { fetchPrinterStats, PrinterStats } from "./snmp-client";

export interface PrinterReading {
  stats: PrinterStats;
  fetchedAt: number;
}

const fetchPrinterReading = async (host: string, community: string): Promise<PrinterReading> => {
  const stats = await fetchPrinterStats(host, community, getOidConfig(getPreferenceValues<Preferences>()));
  return { stats, fetchedAt: Date.now() };
};

/** Reads the configured printer. The last reading is cached and stays available when the printer is offline. */
export const usePrinterReading = () => {
  const { printerIp, snmpCommunity } = getPreferenceValues<Preferences>();
  return useCachedPromise(fetchPrinterReading, [printerIp, snmpCommunity || "public"], {
    failureToastOptions: { title: "Failed to fetch printer status" },
  });
};

export const formatReadingTime = (fetchedAt: number): string =>
  new Date(fetchedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
