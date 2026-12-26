import classifyPoint from "robust-point-in-polygon";
import { Boundary, CONTINENT_BOUNDARIES, Continent, isContinent } from "../continents";
import { normalizeCount } from "../params";
import { joinLines } from "../types";

const MAX_SAMPLING_ATTEMPTS = 5000;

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
  const n = normalizeCount(count);
  let boundaries: Boundary[] = [];
  if (continent !== undefined) {
    if (!isContinent(continent)) {
      throw new Error(`Unknown region: "${continent}".`);
    }
    boundaries = CONTINENT_BOUNDARIES[continent];
  }
  const bbox = boundaries.length > 0 ? getBoundingBox(boundaries) : null;

  return joinLines(
    Array.from({ length: n }, () => {
      let lat = 0;
      let lon = 0;
      if (bbox && continent !== undefined) {
        let matched = false;
        for (let attempts = 0; attempts < MAX_SAMPLING_ATTEMPTS; attempts++) {
          const candidateLat = Math.random() * (bbox.maxLat - bbox.minLat) + bbox.minLat;
          const candidateLon = Math.random() * (bbox.maxLon - bbox.minLon) + bbox.minLon;
          if (boundaries.some((b) => classifyPoint(b, [candidateLat, candidateLon]) !== 1)) {
            lat = candidateLat;
            lon = candidateLon;
            matched = true;
            break;
          }
        }
        if (!matched) {
          throw new Error(`Failed to generate coordinates within ${continent}.`);
        }
      } else {
        lat = (Math.asin(2 * Math.random() - 1) * 180) / Math.PI;
        lon = Math.random() * 360 - 180;
      }
      return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }),
  );
}
