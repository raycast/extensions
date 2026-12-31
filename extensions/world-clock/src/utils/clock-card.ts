import { format } from "date-fns";

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif";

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

// The day ("Tomorrow") and offset ("13h ahead") of a wall-clock time, compared with this computer's own time.
// Both wall clocks are read as UTC, so this computer's daylight saving rules never shift the difference.
export const describeDifference = (dateTime: string) => {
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
  const day = days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : "";
  return { day, date: format(date, "EEE, MMM d"), offset };
};

// "Tomorrow, Mon, Dec 21 · 13h ahead"
const describeDate = (dateTime: string) => {
  const { day, date, offset } = describeDifference(dateTime);
  return `${day ? `${day}, ` : ""}${date}  ·  ${offset}`;
};

// "Tomorrow · 13h ahead", or "Same time as here", for Grid subtitles.
export const describeShortDifference = (dateTime: string) => {
  const { day, offset } = describeDifference(dateTime);
  return day ? `${day} · ${offset}` : offset;
};

// A 4:3 Grid card on a transparent background: the time, large, over a mini 24-hour bar.
// Raycast ignores prefers-color-scheme in SVGs, so each card is drawn once per appearance.
export const buildGridCard = (
  time: string,
  dateTime: string,
  style: "Digital" | "Analog",
  appearance: "light" | "dark",
) => {
  const date = new Date(dateTime);
  const hour = date.getHours() + date.getMinutes() / 60;
  const isDay = hour >= 6 && hour < 18;
  const primary = appearance === "light" ? "#1d1d1f" : "#f5f5f7";
  const muted = GRAY;
  const dot = isDay ? DAYLIGHT : NIGHT;

  // Mini day bar, without labels, from 0:00 to 24:00.
  const barY = style === "Analog" ? 536 : 450;
  const thickness = 32;
  const radius = 32;
  const x0 = 110;
  const width = 800 - 2 * x0;
  const xAt = (h: number) => x0 + (h / 24) * width;
  const top = barY - thickness / 2;
  const bar = `<rect x="${x0}" y="${top}" width="${width}" height="${thickness}" rx="${thickness / 2}" fill="${muted}" opacity="0.25" />
  <rect x="${xAt(6)}" y="${top}" width="${width / 2}" height="${thickness}" rx="${thickness / 2}" fill="${DAYLIGHT}" opacity="0.45" />
  <circle cx="${xAt(hour)}" cy="${barY}" r="${radius}" fill="${dot}" stroke="${GRAY}" stroke-opacity="0.35" stroke-width="3" />`;

  let clock: string;
  if (style === "Analog") {
    const minute = date.getMinutes();
    const hourAngle = ((date.getHours() % 12) + minute / 60) * 30;
    const ticks = Array.from(
      { length: 12 },
      (_, index) =>
        `<line x1="0" y1="-${index % 3 ? 164 : 152}" x2="0" y2="-178" stroke="${muted}" stroke-width="${index % 3 ? 6 : 9}" stroke-linecap="round" transform="rotate(${index * 30})" opacity="${index % 3 ? 0.45 : 0.8}" />`,
    ).join("");
    clock = `<g transform="translate(400 244)">
    <circle r="200" fill="none" stroke="${muted}" stroke-width="6" opacity="0.3" />
    ${ticks}
    <line x1="0" y1="14" x2="0" y2="-100" stroke="${primary}" stroke-width="22" stroke-linecap="round" transform="rotate(${hourAngle})" />
    <line x1="0" y1="20" x2="0" y2="-148" stroke="${primary}" stroke-width="14" stroke-linecap="round" transform="rotate(${minute * 6})" />
    <circle r="18" fill="${dot}" />
  </g>`;
  } else {
    // "06:57 PM" draws as a large "6:57" with a small "PM".
    const [digits, period] = time.split(" ");
    clock = `<text x="400" y="320" text-anchor="middle" fill="${primary}" font-family="${FONT}" font-size="${period ? 210 : 230}" font-weight="650" letter-spacing="-8">${period ? digits.replace(/^0/, "") : digits}${
      period ? `<tspan font-size="80" font-weight="600" letter-spacing="0" dx="14">${period}</tspan>` : ""
    }</text>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  ${clock}
  ${bar}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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
