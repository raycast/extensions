import { type PlistValue, unarchive } from "./bplist";

/** Follows `path` through the fields of an unarchived object; undefined where a step is missing. */
function get(value: PlistValue | undefined, ...path: string[]): PlistValue | undefined {
  for (const key of path) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      value instanceof Date ||
      Buffer.isBuffer(value)
    ) {
      return undefined;
    }
    value = (value as Record<string, PlistValue>)[key];
  }
  return value;
}

const text = (value: PlistValue | undefined) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/**
 * The place Photos shows for an item, from its reverse-geocoded `PLRevGeoLocationInfo`: the town
 * and the country, else the first named place, else the address.
 */
export function placeFrom(info: PlistValue): string | undefined {
  const town =
    text(get(info, "postalAddress", "_city")) ??
    text(get(info, "postalAddress", "_subAdministrativeArea")) ??
    text(get(info, "postalAddress", "_state"));
  const country = text(get(info, "postalAddress", "_country"));
  if (town || country) return [...new Set([town, country].filter(Boolean))].join(", ");
  const places = get(info, "mapItem", "sortedPlaceInfos");
  const named = Array.isArray(places) ? places.map((place) => text(get(place, "name"))).find(Boolean) : undefined;
  return named ?? text(get(info, "addressString"));
}

/** The place in Photos' reverse-geocode archive, or undefined when it has none or can't be read. */
export function readPlace(archive: Buffer): string | undefined {
  try {
    return placeFrom(unarchive(archive));
  } catch {
    return undefined;
  }
}
