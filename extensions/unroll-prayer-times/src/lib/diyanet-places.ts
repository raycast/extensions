import index from "./diyanet-places.json";

/**
 * Diyanet's places in Denmark (ids as ezanvakti uses them), as in the Unroll app. Diyanet's own calendar is only
 * read in Denmark; everywhere else AlAdhan gives the times.
 */
type Row = [id: string, country: string, lat: number, lng: number, tr: string, en: string, da: string];

const PLACES = index.places as Row[];

/** Past this distance AlAdhan's times, worked out for the spot, are closer than Diyanet's point. */
const MAX_KM = 50;

export function km(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The Diyanet place whose calendar to read: only in Denmark, and only within MAX_KM. */
export function diyanetPlaceFor(lat: number, lng: number, country: string | undefined): string | undefined {
  if (country && country.toUpperCase() !== "DK") return undefined;
  let best: Row | undefined;
  let bestKm = Infinity;
  for (const row of PLACES) {
    if (Math.abs(row[2] - lat) > 1) continue;
    const d = km(lat, lng, row[2], row[3]);
    if (d < bestKm) {
      bestKm = d;
      best = row;
    }
  }
  return best && bestKm <= MAX_KM ? best[0] : undefined;
}
