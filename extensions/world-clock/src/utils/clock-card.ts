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
