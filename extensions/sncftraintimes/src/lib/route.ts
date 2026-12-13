import { formatClock, type Section } from "./trains.ts";

const ROW = 28;
const TOP = 16;
const WIDTH = 360;
const BASE_X = 0;
const REAL_X = 44;
const MARKER_X = 88;
const DOT_X = 118;
const NAME_X = 134;
const GREY = "#8E8E93";
const ORANGE = "#FF9F0A";
const TEXT = { dark: "#ECECF1", light: "#1F1F23" };

type Row =
  | { kind: "stop"; name: string; base: Date; real: Date; departure: Date; color: string; section: number }
  | { kind: "change" };

const escapeXml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

function toRows(sections: Section[]): Row[] {
  return sections.flatMap((section, index): Row[] => {
    const color = section.train?.color ? `#${section.train.color}` : GREY;
    const stops = section.stops.map((stop, i): Row => {
      // The last stop of a section shows its arrival, the others their departure
      const arrival = i > 0 && i === section.stops.length - 1;
      return {
        kind: "stop",
        name: stop.name,
        base: arrival ? stop.baseArrivalTime : stop.baseDepartureTime,
        real: arrival ? stop.arrivalTime : stop.departureTime,
        departure: stop.departureTime,
        color,
        section: index,
      };
    });
    return index > 0 ? [{ kind: "change" }, ...stops] : stops;
  });
}

function markerRow(rows: Row[], now: Date): number {
  let marker = rows.findIndex((row) => row.kind === "stop");
  rows.forEach((row, i) => {
    if (row.kind === "stop" && row.departure <= now) marker = i;
  });
  return marker;
}

export function routeSvg(sections: Section[], now: Date, appearance: "light" | "dark"): string {
  const rows = toRows(sections);
  const y = (i: number) => TOP + i * ROW;
  const text = TEXT[appearance];
  const marker = markerRow(rows, now);

  const connectors = rows.slice(1).map((row, i) => {
    const previous = rows[i];
    if (row.kind === "stop" && previous.kind === "stop") {
      return `<line x1="${DOT_X}" y1="${y(i)}" x2="${DOT_X}" y2="${y(i + 1)}" stroke="${row.color}" stroke-width="4"/>`;
    }
    // Around a change: dashed grey from the previous stop to the next one
    return `<line x1="${DOT_X}" y1="${y(i)}" x2="${DOT_X}" y2="${y(i + 1)}" stroke="${GREY}" stroke-width="2" stroke-dasharray="3 3"/>`;
  });

  const body = rows.map((row, i) => {
    if (row.kind === "change") {
      return `<g transform="translate(0 ${y(i)})"><text x="${NAME_X}" y="4" fill="${GREY}" font-style="italic">Change</text></g>`;
    }
    const scheduled = formatClock(row.base);
    const actual = formatClock(row.real);
    const times =
      scheduled === actual
        ? `<text x="${BASE_X}" y="4" fill="${text}">${scheduled}</text>`
        : `<text x="${BASE_X}" y="4" fill="${GREY}">${scheduled}</text>` +
          `<line x1="${BASE_X}" y1="0" x2="${BASE_X + 34}" y2="0" stroke="${GREY}" stroke-width="1.5"/>` +
          `<text x="${REAL_X}" y="4" fill="${ORANGE}">${actual}</text>`;
    return (
      `<g transform="translate(0 ${y(i)})">${times}` +
      (i === marker ? `<text x="${MARKER_X}" y="5">🚆</text>` : "") +
      `<circle cx="${DOT_X}" cy="0" r="5" fill="${row.color}"/>` +
      `<text x="${NAME_X}" y="4" fill="${text}">${escapeXml(row.name)}</text></g>`
    );
  });

  const height = 2 * TOP + Math.max(rows.length - 1, 0) * ROW;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" ` +
    `font-family="-apple-system, Helvetica, sans-serif" font-size="13">` +
    connectors.join("") +
    body.join("") +
    `</svg>`
  );
}

export function routeMarkdown(sections: Section[], now: Date, appearance: "light" | "dark"): string {
  return `![Route](data:image/svg+xml;base64,${Buffer.from(routeSvg(sections, now, appearance)).toString("base64")})`;
}
