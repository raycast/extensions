// Esri's ArcGIS Online export endpoint renders a basemap image for a bounding box with no
// API key. It is used over the OSM tile server because a tile is snapped to a fixed grid —
// the location would sit somewhere inside it rather than at the centre, which is misleading
// on a map with no marker. A bbox lets us centre exactly on the reported coordinates.
const BASEMAP = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/export";

const WIDTH = 640;
const HEIGHT = 360;

/** Height of the view in degrees of latitude — roughly a "which region is this" zoom. */
const LATITUDE_SPAN = 2.4;

export const MAP_ATTRIBUTION = "Map tiles © Esri — centered on the reported coordinates";

/**
 * Stands in for the map while it downloads: a 640×360 PNG of one translucent grey, which reads on
 * both themes. Same size and same format as the map, so Raycast keeps it on screen until the map
 * is ready and nothing moves when they swap.
 */
export const MAP_PLACEHOLDER =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAAFoAQMAAAD9/NgSAAAAA1BMVEWAgICQdD0xAAAAAXRSTlMmkutdmwAAADJJREFUeNrtwQENAAAAwqD3T+3sARQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAN3HoAAEwzlS7AAAAAElFTkSuQmCC";

/**
 * Where to download the map from. Markdown gives no signal for when an image has loaded, so
 * the view fetches it itself rather than handing this URL to Raycast.
 */
export function staticMapURL(lat: number, lon: number): string {
  // Degrees of longitude shrink towards the poles, so the bbox has to be widened by
  // 1/cos(latitude) for the image not to come out stretched.
  const latitudeRadians = (Math.min(Math.abs(lat), 85) * Math.PI) / 180;
  const longitudeSpan = (LATITUDE_SPAN * (WIDTH / HEIGHT)) / Math.max(Math.cos(latitudeRadians), 0.05);

  const bbox = [lon - longitudeSpan / 2, lat - LATITUDE_SPAN / 2, lon + longitudeSpan / 2, lat + LATITUDE_SPAN / 2];

  const params = new URLSearchParams({
    bbox: bbox.map((value) => value.toFixed(4)).join(","),
    bboxSR: "4326",
    size: `${WIDTH},${HEIGHT}`,
    format: "png",
    transparent: "false",
    f: "image",
  });

  return `${BASEMAP}?${params.toString()}`;
}
