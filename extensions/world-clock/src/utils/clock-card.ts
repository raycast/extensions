import { format } from "date-fns";
import { Timezone } from "../types/types";

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif";

// Draws a timezone's time as a 4:3 card with a large digital or analog clock, light by day and dark at night.
// `unixtime` is already shifted so that its local fields show the timezone's time.
export const buildClockCard = (timezone: Pick<Timezone, "date_time" | "unixtime">, style: "Digital" | "Analog") => {
  const date = new Date(timezone.unixtime);
  const hour = date.getHours();
  const minute = date.getMinutes();
  const isDay = hour >= 6 && hour < 18;
  const background = isDay ? "#fbfbfd" : "#1c1c1e";
  const primary = isDay ? "#1d1d1f" : "#f5f5f7";
  const secondary = isDay ? "#86868b" : "#8e8e93";
  const accent = isDay ? "#f5a623" : "#6e9bff";

  const clock =
    style === "Analog"
      ? buildAnalogClock(hour, minute, primary, secondary, accent)
      : `<text x="400" y="328" text-anchor="middle" fill="${primary}" font-family="${FONT}" font-size="128" font-weight="680" letter-spacing="-6">${timezone.date_time}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="${background}" />
  ${clock}
  <text x="400" y="512" text-anchor="middle" fill="${secondary}" font-family="${FONT}" font-size="32" font-weight="500">${format(date, "EEE, MMM d")}</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const buildAnalogClock = (hour: number, minute: number, primary: string, secondary: string, accent: string) => {
  const hourAngle = ((hour % 12) + minute / 60) * 30;
  const minuteAngle = minute * 6;
  const ticks = Array.from(
    { length: 12 },
    (_, index) =>
      `<line x1="0" y1="-130" x2="0" y2="-144" stroke="${secondary}" stroke-width="5" stroke-linecap="round" transform="rotate(${index * 30})" opacity="0.5" />`,
  ).join("");

  return `<g transform="translate(400 286)">
    <circle r="150" fill="none" stroke="${secondary}" stroke-width="6" opacity="0.25" />
    ${ticks}
    <line x1="0" y1="10" x2="0" y2="-84" stroke="${primary}" stroke-width="12" stroke-linecap="round" transform="rotate(${hourAngle})" />
    <line x1="0" y1="16" x2="0" y2="-120" stroke="${primary}" stroke-width="8" stroke-linecap="round" transform="rotate(${minuteAngle})" />
    <circle r="9" fill="${accent}" />
  </g>`;
};

const GRAY = "#8e8e93";
const DAYLIGHT = "#f5a623";
const NIGHT = "#6e8bff";

const toBase64Image = (svg: string, query: string) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}?${query}`;

// Draws text black in an SVG and lets Raycast tint it with its own text color, so the text can be larger
// than a Markdown heading and still follows light and dark mode, also after a theme switch.
const buildThemedText = (text: string, size: number, height: number, tint: "primary" | "secondary") => {
  const width = Math.ceil(text.length * size * 0.62);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${size * 1.25}" viewBox="0 0 ${width} ${size * 1.25}">
  <text x="${width / 2}" y="${size * 0.95}" text-anchor="middle" fill="#000" font-family="${FONT}" font-size="${size}" font-weight="${tint === "primary" ? 650 : 500}" letter-spacing="${-size / 40}">${text}</text>
</svg>`;
  return `![${text}](${toBase64Image(svg, `raycast-tint-color=raycast-${tint}-text&raycast-height=${height}`)})`;
};

// A 24-hour bar labeled 0 to 24, with daylight from 6:00 to 18:00 and a dot at the current hour.
// Its colors read on both light and dark windows, because Raycast ignores prefers-color-scheme in SVGs.
const buildDayBar = (date: Date) => {
  const thickness = 22;
  const radius = 22.7;
  // Side padding fits the dot, with its stroke, at 0:00 and 24:00.
  const x0 = Math.ceil(radius + 1);
  const width = 800 - 2 * x0;
  const barY = 25;
  const labelY = 70;
  const xAt = (hour: number) => x0 + (hour / 24) * width;
  const hour = date.getHours() + date.getMinutes() / 60;
  const isDay = hour >= 6 && hour < 18;
  const top = barY - thickness / 2;
  const ticks = [6, 12, 18]
    .map(
      (tick) =>
        `<line x1="${xAt(tick)}" y1="${top}" x2="${xAt(tick)}" y2="${top + thickness}" stroke="${GRAY}" stroke-opacity="0.6" stroke-width="2" />`,
    )
    .join("");
  const labels = [0, 6, 12, 18, 24]
    .map(
      (label, i) =>
        `<text x="${xAt(label)}" y="${labelY}" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}" fill="${GRAY}" font-family="${FONT}" font-size="24" font-weight="500">${label}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="78" viewBox="0 0 800 78">
  <rect x="${x0}" y="${top}" width="${width}" height="${thickness}" rx="${thickness / 2}" fill="${GRAY}" opacity="0.25" />
  <rect x="${xAt(6)}" y="${top}" width="${width / 2}" height="${thickness}" rx="${thickness / 2}" fill="${DAYLIGHT}" opacity="0.45" />
  ${ticks}
  <circle cx="${xAt(hour)}" cy="${barY}" r="${radius}" fill="${isDay ? DAYLIGHT : NIGHT}" stroke="${GRAY}" stroke-opacity="0.35" stroke-width="2" />
  ${labels}
</svg>`;
  return `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="${format(date, "HH:mm")}" width="400" />`;
};

// "Tomorrow, Mon, Dec 21 · 13h ahead", compared with this computer's own time.
// Both wall clocks are read as UTC, so this computer's daylight saving rules never shift the difference.
const describeDate = (dateTime: string) => {
  const now = new Date();
  const date = new Date(dateTime);
  const there = Date.parse(`${dateTime}Z`);
  const here = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );
  const minutes = Math.round((there - here) / 60000 / 15) * 15;
  const abs = Math.abs(minutes);
  const offset =
    minutes === 0
      ? "Same time as here"
      : `${Math.floor(abs / 60)}h${abs % 60 ? ` ${abs % 60}m` : ""} ${minutes > 0 ? "ahead" : "behind"}`;
  const days = Math.floor(there / 86400000) - Math.floor(here / 86400000);
  // Timezones can be two calendar days apart, such as Pago Pago and Kiritimati; then the date alone says it.
  const day = days === 1 ? "Tomorrow, " : days === -1 ? "Yesterday, " : "";
  return `${day}${format(date, "EEE, MMM d")}  ·  ${offset}`;
};

// Markdown for the List detail: a large time, the day bar, and the date with the time difference.
// `time` is formatted for the user's 12 or 24 hour preference; `dateTime` is the timezone's wall-clock time.
export const buildClockDetail = (time: string, dateTime: string) => {
  return [
    buildThemedText(time, 120, 72, "primary"),
    buildDayBar(new Date(dateTime)),
    buildThemedText(describeDate(dateTime), 40, 22, "secondary"),
  ].join("\n\n");
};
