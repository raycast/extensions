import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getOidConfig } from "./constants";
import { fetchPrinterStats, PrinterStats } from "./snmp-client";

export interface PrinterReading {
  stats: PrinterStats;
  fetchedAt: number;
}

// Raycast stops a widget refresh after 30 seconds, so fail before that to keep showing the last reading.
const READ_TIMEOUT_MS = 25_000;

const fetchPrinterReading = async (host: string, community: string): Promise<PrinterReading> => {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The printer took too long to respond")), READ_TIMEOUT_MS);
  });

  try {
    const oidConfig = getOidConfig(getPreferenceValues<Preferences>());
    const stats = await Promise.race([fetchPrinterStats(host, community, oidConfig), timeout]);
    return { stats, fetchedAt: Date.now() };
  } finally {
    clearTimeout(timer);
  }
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
