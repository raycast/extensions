export interface Coordinates {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6371;

/** Straight-line distance in kilometers (Haversine formula). */
export function distanceInKm(from: Coordinates, to: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(deltaLongitude / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type DistanceUnit = "metric" | "imperial";

const FEET_PER_KM = 3280.84;
const MILES_PER_KM = 0.621371;

/** Metric: "350 m" below one kilometer, "1.2 km" above. Imperial: "500 ft" below 0.1 mile, "0.4 mi" above. */
export function formatDistance(km: number, unit: DistanceUnit = "metric"): string {
  if (unit === "imperial") {
    const miles = km * MILES_PER_KM;
    return miles < 0.1 ? `${Math.round((km * FEET_PER_KM) / 10) * 10} ft` : `${miles.toFixed(1)} mi`;
  }
  const meters = Math.round((km * 1000) / 10) * 10;
  return meters < 1000 ? `${meters} m` : `${km.toFixed(1)} km`;
}

/** Reads a coordinate that a person typed. A decimal comma is accepted. Returns undefined when it is not valid. */
export function parseCoordinate(text: string | undefined, limit: 90 | 180): number | undefined {
  const normalized = text?.trim().replace(",", ".");
  if (!normalized) return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : undefined;
}
