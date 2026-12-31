import type { Station } from "./api";
import type { FavoriteGroup } from "./favorites";

/** `docks` is null when the network does not report docks for the station. */
export type StationCounts = { regular: number; ebikes: number; docks: number | null; total: number };

/** Classic bikes, e-bikes and empty docks of a station. Networks that do not split bikes report only `free_bikes`. */
export function getStationCounts(station: Station): StationCounts {
  const ebikes = station.extra.ebikes ?? 0;
  const regular = station.extra.normal_bikes ?? Math.max(0, station.free_bikes - ebikes);
  const docks = station.empty_slots;
  return { regular, ebikes, docks, total: regular + ebikes };
}

/** Some networks (for example dockless ones) report no docks at all. */
export function networkHasDocks(stations: Station[]): boolean {
  return stations.some((station) => station.empty_slots !== null);
}

export function networkHasEbikes(stations: Station[]): boolean {
  return stations.some((station) => station.extra.has_ebikes === true);
}

/**
 * A network without e-bikes has classic bikes only. A network with e-bikes counts as a classic-bike network
 * only if a station has a classic bike (some networks are e-bike only).
 */
export function networkHasRegularBikes(stations: Station[]): boolean {
  if (!networkHasEbikes(stations)) return true;
  return stations.some((station) => getStationCounts(station).regular > 0);
}

export type AvailabilityLevel = "none" | "low" | "good";

export function availabilityLevel(count: number): AvailabilityLevel {
  if (count >= 6) return "good";
  if (count >= 1) return "low";
  return "none";
}

/** The group with this name (case and outer spaces ignored). Without a name: the first group that has stations. */
export function selectFavoriteGroup(groups: FavoriteGroup[], preferredName?: string): FavoriteGroup | undefined {
  const wanted = preferredName?.trim().toLowerCase();
  if (wanted) return groups.find((group) => group.name.trim().toLowerCase() === wanted);
  return groups.find((group) => group.stationIds.length > 0);
}

export type WidgetStation = StationCounts & {
  id: string;
  name: string;
  online: boolean;
  latitude: number;
  longitude: number;
};

/** The stations of a group, in the order of the group, with custom names applied. */
export function buildWidgetStations(
  group: FavoriteGroup,
  stations: Station[],
  renames: Record<string, string>,
  limit = 12,
): WidgetStation[] {
  const byId = new Map(stations.map((station) => [station.id, station]));
  const rows: WidgetStation[] = [];
  for (const stationId of group.stationIds) {
    if (rows.length >= limit) break;
    const station = byId.get(stationId);
    if (!station) continue;
    rows.push({
      id: station.id,
      name: renames[station.id]?.trim() || station.name,
      online: station.extra.online ?? true,
      latitude: station.latitude,
      longitude: station.longitude,
      ...getStationCounts(station),
    });
  }
  return rows;
}
