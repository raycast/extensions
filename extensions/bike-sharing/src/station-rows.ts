import type { Station } from "./api";
import { Coordinates, distanceInKm } from "./geo";
import { getStationCounts, StationCounts } from "./station-data";

export const SORT_OPTIONS = ["name", "distance", "regular", "ebikes", "docks", "total"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

/** A station with the values that the list shows and sorts by. */
export interface StationRow {
  station: Station;
  customName?: string;
  counts: StationCounts;
  online: boolean;
  /** Kilometers from the saved location. Undefined without a saved location. */
  distance?: number;
}

export function buildStationRows(
  stations: Station[],
  renames: Record<string, string>,
  location: Coordinates | undefined,
): StationRow[] {
  return stations.map((station) => ({
    station,
    customName: renames[station.id]?.trim() || undefined,
    counts: getStationCounts(station),
    online: station.extra.online ?? true,
    distance: location ? distanceInKm(location, station) : undefined,
  }));
}

export function rowTitle(row: StationRow): string {
  return row.customName ?? row.station.name;
}

/** Returns a sorted copy. Counts sort from high to low, names from A to Z, distances from near to far. */
export function sortRows(rows: StationRow[], sortBy: SortOption): StationRow[] {
  return [...rows].sort((a, b) => {
    if (sortBy === "name") return rowTitle(a).localeCompare(rowTitle(b), undefined, { numeric: true });
    if (sortBy === "distance") return (a.distance ?? Infinity) - (b.distance ?? Infinity) || 0;
    // A station without dock data goes after the stations with 0 docks.
    return (b.counts[sortBy] ?? -1) - (a.counts[sortBy] ?? -1);
  });
}
