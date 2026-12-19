import { Coordinates, Qibla } from "adhan";

export const KAABA_LATITUDE = 21.4225;
export const KAABA_LONGITUDE = 39.8262;
const EARTH_RADIUS_KM = 6371.0088;
const KM_TO_MILES = 0.621371;

const COMPASS_POINTS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;

export interface QiblaInfo {
  bearingDegrees: number;
  cardinal: string;
  distanceKm: number;
  distanceMiles: number;
  isAtKaaba: boolean;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateDistanceToKaabaKm(latitude: number, longitude: number): number {
  const dLat = toRadians(KAABA_LATITUDE - latitude);
  const dLon = toRadians(KAABA_LONGITUDE - longitude);
  const lat1 = toRadians(latitude);
  const lat2 = toRadians(KAABA_LATITUDE);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateQiblaInfo(latitude: number, longitude: number): QiblaInfo {
  const distanceKm = calculateDistanceToKaabaKm(latitude, longitude);
  const isAtKaaba = distanceKm < 0.25;
  const rawBearing = Qibla(new Coordinates(latitude, longitude));
  const bearingDegrees = ((rawBearing % 360) + 360) % 360;
  const index = Math.round(bearingDegrees / 22.5) % 16;

  return {
    bearingDegrees,
    cardinal: COMPASS_POINTS[index],
    distanceKm,
    distanceMiles: distanceKm * KM_TO_MILES,
    isAtKaaba,
  };
}

export function formatQiblaBearing(info: QiblaInfo): string {
  return `${info.bearingDegrees.toFixed(1)}° ${info.cardinal}`;
}

export function buildQiblaCompassSvgDataUri(bearingDegrees: number, label: string): string {
  const angle = Math.round(bearingDegrees * 10) / 10;
  const escapedLabel = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <rect width="320" height="320" rx="24" fill="#18181B"/>
  <circle cx="160" cy="150" r="106" fill="none" stroke="#3F3F46" stroke-width="2"/>
  <circle cx="160" cy="150" r="88" fill="none" stroke="#27272A" stroke-width="1" stroke-dasharray="4 6"/>
  <text x="160" y="34" text-anchor="middle" fill="#A1A1AA" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">N</text>
  <text x="160" y="276" text-anchor="middle" fill="#71717A" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">S</text>
  <text x="282" y="155" text-anchor="middle" fill="#71717A" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">E</text>
  <text x="38" y="155" text-anchor="middle" fill="#71717A" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">W</text>
  <g transform="rotate(${angle} 160 150)">
    <line x1="160" y1="150" x2="160" y2="58" stroke="#E8B45A" stroke-width="4" stroke-linecap="round"/>
    <polygon points="160,46 150,68 170,68" fill="#E8B45A"/>
    <line x1="160" y1="150" x2="160" y2="212" stroke="#52525B" stroke-width="2.5" stroke-linecap="round"/>
  </g>
  <circle cx="160" cy="150" r="7" fill="#E8B45A"/>
  <circle cx="160" cy="150" r="3" fill="#18181B"/>
  <text x="160" y="302" text-anchor="middle" fill="#F2F2F4" font-family="Inter, -apple-system, sans-serif" font-size="14" font-weight="600">${escapedLabel}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
