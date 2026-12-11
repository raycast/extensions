import { Coordinates, FoodCourtOption } from "./foodcourts";

export function metres(a: Coordinates, b: Coordinates): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

export type RankedCourt = FoodCourtOption & { distanceMetres?: number };

/** Food courts nearest first when the user's location is known, with the distance in metres. */
export function rankCourts(courts: FoodCourtOption[], at?: Coordinates): RankedCourt[] {
  if (!at) return courts;
  return courts
    .map((c) => ({ ...c, distanceMetres: c.coordinates ? metres(at, c.coordinates) : undefined }))
    .sort((a, b) => (a.distanceMetres ?? Infinity) - (b.distanceMetres ?? Infinity));
}

export function coordinatesOf(input: { latitude?: number; longitude?: number }): Coordinates | undefined {
  const { latitude, longitude } = input;
  return typeof latitude === "number" && typeof longitude === "number" && Math.abs(latitude) <= 90
    ? { latitude, longitude }
    : undefined;
}
