import classifyPoint from "robust-point-in-polygon";
import { Boundary, CONTINENT_BOUNDARIES, Continent } from "../continents";
import { joinLines } from "../types";

function getBoundingBox(boundaries: Boundary[]) {
  let minLat = 90;
  let maxLat = -90;
  let minLon = 180;
  let maxLon = -180;
  for (const boundary of boundaries) {
    for (const [lat, lon] of boundary) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
  }
  return { minLat, maxLat, minLon, maxLon };
}

export function generateRandomCoordinates(continent: Continent | undefined, count: number): string {
  const n = Math.max(1, Math.min(1000, Math.floor(count || 1)));
  const boundaries = continent ? (CONTINENT_BOUNDARIES[continent] ?? []) : [];
  const bbox = boundaries.length > 0 ? getBoundingBox(boundaries) : null;

  return joinLines(
    Array.from({ length: n }, () => {
      let lat: number;
      let lon: number;
      if (bbox) {
        let attempts = 0;
        do {
          lat = Math.random() * (bbox.maxLat - bbox.minLat) + bbox.minLat;
          lon = Math.random() * (bbox.maxLon - bbox.minLon) + bbox.minLon;
          attempts++;
        } while (attempts < 1000 && !boundaries.find((b) => classifyPoint(b, [lat, lon]) !== 1));
      } else {
        lat = Math.random() * 180 - 90;
        lon = Math.random() * 360 - 180;
      }
      return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }),
  );
}
