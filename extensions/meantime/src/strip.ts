// The picture in the side panel: one 0–24 track per zone, Savvy Time and Elsewhen
// style. Night, a twilight fade into the real daylight, working hours warmer, and a
// marker at each zone's local time. The selected zone sits on a quiet card. Pure:
// returns an SVG string, so it can be rendered and checked outside Raycast.
import type { DateTime } from "luxon";

import { sunHours } from "./time.ts";

export type StripRow = {
  iana: string;
  label: string;
  time: string; // already formatted
  note?: string; // "+1 day", "Typed"
  selected: boolean;
};

type Palette = {
  ink: string;
  muted: string;
  faint: string;
  card: string;
  night: string;
  day: string;
  work: string;
  marker: string;
  ring: string;
};

const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    ink: "#1d1d1f",
    muted: "#7a7a80",
    faint: "#b8b8be",
    card: "#00000009",
    night: "#c9d3e8",
    day: "#f8e9b8",
    work: "#f0c24a",
    marker: "#1d1d1f",
    ring: "#ffffff",
  },
  dark: {
    ink: "#f5f5f7",
    muted: "#9a9aa1",
    faint: "#5c5c63",
    card: "#ffffff0c",
    night: "#262e45",
    day: "#5d5130",
    work: "#b38a2a",
    marker: "#ffffff",
    ring: "#1c1c1e",
  },
};

const WIDTH = 640;
const PAD_X = 14;
const TRACK_X = PAD_X;
const TRACK_W = WIDTH - PAD_X * 2;
const ROW_TALL = 58;
const ROW_COMPACT = 42; // more than five zones: tighter rows, so the details below still show
const TRACK_H = 12;
const TOP = 6;
const WORK: [number, number] = [9 * 60, 17 * 60];
const TWILIGHT = 50; // minutes either side of sunrise and sunset

const x = (minutes: number) => TRACK_X + (minutes / 1440) * TRACK_W;
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function mix(a: string, b: string, t: number): string {
  const n = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// How light it is at a minute of the local day: 0 at night, 1 in daylight, a ramp
// through twilight. Works across midnight.
function lightAt(minute: number, sun: ReturnType<typeof sunHours>): number {
  if (sun === "day") return 1;
  if (sun === "night") return 0;
  const { rise, set } = sun ?? { rise: 6 * 60, set: 18 * 60 };
  let best = 0;
  for (const shift of [-1440, 0, 1440]) {
    const r = rise + shift;
    const s = (set < rise ? set + 1440 : set) + shift;
    const up = Math.min(1, Math.max(0, (minute - (r - TWILIGHT)) / (2 * TWILIGHT)));
    const down = Math.min(1, Math.max(0, (s + TWILIGHT - minute) / (2 * TWILIGHT)));
    best = Math.max(best, Math.min(up, down));
  }
  return best;
}

function trackGradient(id: string, sun: ReturnType<typeof sunHours>, c: Palette): string {
  const minutes = new Set<number>();
  for (let m = 0; m <= 1440; m += 15) minutes.add(m);
  // Crisp edges at the start and end of the working day.
  for (const edge of WORK) {
    minutes.add(edge - 0.01);
    minutes.add(edge);
  }
  const sorted = [...minutes].sort((a, b) => a - b);
  const colors = sorted.map((m) => {
    const working = m >= WORK[0] && m < WORK[1];
    return mix(c.night, working ? c.work : c.day, lightAt(m, sun));
  });
  // A run of one colour needs only its two ends: night and midday are flat, so
  // most stops go, and the picture shrinks without changing a pixel.
  const stops = sorted
    .map((m, i) => ({ m, color: colors[i] }))
    .filter(({ color }, i) => i === 0 || i === colors.length - 1 || color !== colors[i - 1] || color !== colors[i + 1])
    .map(({ m, color }) => `<stop offset="${(m / 1440).toFixed(4)}" stop-color="${color}"/>`);
  return `<linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">${stops.join("")}</linearGradient>`;
}

export function stripSvg(rows: StripRow[], moment: DateTime, dark: boolean, clock24 = false): string {
  const c = dark ? PALETTES.dark : PALETTES.light;
  const compact = rows.length > 5;
  const ROW_H = compact ? ROW_COMPACT : ROW_TALL;
  const height = TOP + rows.length * ROW_H + 22;
  const defs: string[] = [
    `<filter id="lift" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#000" flood-opacity="${dark ? 0.6 : 0.25}"/></filter>`,
  ];
  const parts: string[] = [];

  rows.forEach((row, i) => {
    const top = TOP + i * ROW_H;
    const trackY = top + (compact ? 21 : 30);
    const textY = top + (compact ? 14 : 19);
    const local = moment.setZone(row.iana);
    const now = local.hour * 60 + local.minute;
    const id = `track${i}`;
    defs.push(trackGradient(id, sunHours(row.iana, moment), c));

    if (row.selected) {
      parts.push(
        `<rect x="2" y="${top - (compact ? 2 : 0)}" width="${WIDTH - 4}" height="${ROW_H - (compact ? 3 : 6)}" rx="10" fill="${c.card}"/>`,
      );
    }

    // The place, a quiet note ("+1 day", "Typed") after it, and the time.
    const labelColor = row.selected ? c.ink : c.muted;
    const labelWeight = row.selected ? 650 : 550;
    parts.push(
      `<text x="${TRACK_X + 2}" y="${textY}" font-size="13" font-weight="${labelWeight}" fill="${labelColor}">${esc(row.label)}` +
        (row.note ? `<tspan font-size="11" font-weight="500" fill="${c.faint}" dx="6">${esc(row.note)}</tspan>` : "") +
        `</text>`,
    );
    parts.push(
      `<text x="${TRACK_X + TRACK_W - 2}" y="${textY + 1}" font-size="${row.selected ? 15 : 13}" font-weight="${row.selected ? 700 : 550}" fill="${labelColor}" text-anchor="end" style="font-variant-numeric: tabular-nums">${esc(row.time)}</text>`,
    );

    // The track: night, twilight, daylight and working hours in one gradient.
    parts.push(
      `<rect x="${TRACK_X}" y="${trackY}" width="${TRACK_W}" height="${TRACK_H}" rx="${TRACK_H / 2}" fill="url(#${id})"/>`,
    );

    // The marker at this zone's local time.
    const mx = x(now);
    parts.push(
      `<rect x="${mx - 2.5}" y="${trackY - 5}" width="5" height="${TRACK_H + 10}" rx="2.5" fill="${c.marker}" stroke="${c.ring}" stroke-width="1.5" filter="url(#lift)"/>`,
    );
  });

  // The hours, once, under the last track.
  const axisY = TOP + rows.length * ROW_H + 8;
  const labels = clock24 ? ["00", "06", "12", "18", "24"] : ["12a", "6a", "12p", "6p", "12a"];
  labels.forEach((label, k) => {
    const anchor = k === 0 ? "start" : k === labels.length - 1 ? "end" : "middle";
    parts.push(
      `<text x="${x(k * 360)}" y="${axisY}" font-size="10.5" font-weight="500" fill="${c.faint}" text-anchor="${anchor}" style="font-variant-numeric: tabular-nums">${label}</text>`,
    );
  });

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" ` +
    `font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif"><defs>${defs.join("")}</defs>${parts.join("")}</svg>`
  );
}
