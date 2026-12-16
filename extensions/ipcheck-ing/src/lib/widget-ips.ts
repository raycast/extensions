import { getPreferenceValues } from "@raycast/api";
import { geoLookupTargets } from "./collect";
import { fetchGeo, trustedGeo } from "./geo";
import { getLocalIPs } from "./local-ips";
import { fetchFromSource, findSource, IP_SOURCES, SourceResult } from "./sources";
import { GeoInfo, IPEntry, SourceFailure } from "./types";

export type AlsoShow = Preferences.Widgets.MyIp["alsoShow"];

/** One address on the card, however many sources reported it. */
export interface WidgetIP {
  entry: IPEntry;
  /** Every source or network interface that reported this address. */
  sources: string[];
  geo?: GeoInfo;
}

export interface WidgetIPs {
  /** Set when the first source has no answer. Its place is kept, never given to another IP. */
  firstFailure?: SourceFailure;
  ips: WidgetIP[];
}

const UNKNOWN_SOURCE: SourceResult = { failure: { source: "IPCheck", message: "Select the first IP again" } };

/**
 * Addresses and their locations in one promise: Raycast saves the card and may stop the widget
 * at the first render that isn't loading, so a second lookup chained after it could be cut off.
 */
export async function loadWidgetIPs(firstSourceId: string, alsoShow: AlsoShow): Promise<WidgetIPs> {
  const first = findSource(firstSourceId);
  const preferences = getPreferenceValues<Preferences.Widgets.MyIp>();
  const others =
    alsoShow === "none" ? [] : IP_SOURCES.filter((source) => source.id !== first?.id && preferences[source.id]);

  const [firstResult, ...otherResults] = await Promise.all([
    first ? fetchFromSource(first) : UNKNOWN_SOURCE,
    ...others.map(fetchFromSource),
  ]);

  const entries = [firstResult, ...otherResults].flatMap((result) => result.entry ?? []);
  if (alsoShow === "all") entries.push(...getLocalIPs());

  // A failed lookup costs only the city: the source's own country still labels the IP.
  const geo = await fetchGeo(geoLookupTargets(entries)).catch(() => undefined);

  return {
    firstFailure: firstResult.failure,
    ips: mergeByIP(entries).map((merged) => ({ ...merged, geo: trustedGeo(merged.entry, geo) })),
  };
}

/** Keeps the order of first appearance. */
function mergeByIP(entries: IPEntry[]): WidgetIP[] {
  const merged = new Map<string, WidgetIP>();

  for (const entry of entries) {
    const existing = merged.get(entry.ip);
    if (existing) {
      existing.sources.push(entry.source);
    } else {
      merged.set(entry.ip, { entry, sources: [entry.source] });
    }
  }

  return [...merged.values()];
}
