import { Coordinates } from "./geo";

// The Esri export service returns an image for any bounding box, without an API key.
// A map tile cannot do this: a tile has a fixed position, so the station would not be in the center.
// The dark Esri base map has almost no street names at this scale, so light and dark use the same street map.
const ESRI_EXPORT = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/export";

const WIDTH = 640;
const HEIGHT = 300;
/** Height of the map in degrees of latitude: some streets around the station. */
const LATITUDE_SPAN = 0.005;

/** The credit that the map service asks for (its copyright text, shortened to the main sources). */
export const MAP_ATTRIBUTION =
  "Map: Esri, HERE, Garmin, USGS, © OpenStreetMap contributors, and the GIS User Community. The station is in the center.";

export function stationMapUrl({ latitude, longitude }: Coordinates): string {
  // A degree of longitude gets shorter near the poles. Without this factor the map looks stretched.
  const longitudeScale = Math.max(Math.cos((latitude * Math.PI) / 180), 0.05);
  const longitudeSpan = (LATITUDE_SPAN * (WIDTH / HEIGHT)) / longitudeScale;
  const bbox = [
    longitude - longitudeSpan / 2,
    latitude - LATITUDE_SPAN / 2,
    longitude + longitudeSpan / 2,
    latitude + LATITUDE_SPAN / 2,
  ];
  const params = new URLSearchParams({
    bbox: bbox.map((value) => value.toFixed(5)).join(","),
    bboxSR: "4326",
    size: `${WIDTH},${HEIGHT}`,
    format: "jpg",
    f: "image",
  });
  return `${ESRI_EXPORT}?${params}`;
}

/** The source of the networks and stations. The CityBikes API asks apps to credit it. */
export const CITYBIKES_URL = "https://citybik.es";

export function appleMapsUrl({ latitude, longitude }: Coordinates): string {
  return `https://maps.apple.com/?q=${latitude},${longitude}`;
}

export function googleMapsUrl({ latitude, longitude }: Coordinates): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
}
