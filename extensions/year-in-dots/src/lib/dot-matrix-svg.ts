import { formatPercent, formatWeekLabel, formatWeekRemainder, type CalendarMetrics } from "./date-progress";
import { raycastIconPaths } from "./raycast-icons";

export interface ThemedSvgSource {
  light: string;
  dark: string;
}

function toSvgDataUri(svg: string): string {
  const base64 = Buffer.from(svg, "utf8").toString("base64");
  return `data:image/svg+xml;base64,${base64}`;
}

// Read the months in three rows of four, or the quarters in two rows of two.
function calendarIcon(current: number, columns: number, rows: number, dark: boolean): string {
  const past = dark ? "#F5F5F7" : "#111113";
  const active = dark ? "#FF8A3D" : "#E85D04";
  const future = dark ? "#48484A" : "#C7C7CC";
  const step = 64 / columns;
  const dots = Array.from({ length: columns * rows }, (_, i) => {
    const x = ((i % columns) + 0.5) * step;
    const y = 32 + (Math.floor(i / columns) - (rows - 1) / 2) * step;
    const fill = i + 1 < current ? past : i + 1 === current ? active : future;
    return `<circle cx="${x}" cy="${y}" r="${columns === 4 ? 5.5 : 9}" fill="${fill}"/>`;
  });
  return toSvgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${dots.join("")}</svg>`,
  );
}

export function buildMonthDotIcon(month: number): ThemedSvgSource {
  return { light: calendarIcon(month, 4, 3, false), dark: calendarIcon(month, 4, 3, true) };
}

export function buildQuarterDotIcon(quarter: CalendarMetrics["quarter"]): ThemedSvgSource {
  return { light: calendarIcon(quarter, 2, 2, false), dark: calendarIcon(quarter, 2, 2, true) };
}

const cardWidth = 452;
// Leave room for the Markdown image margins in Raycast's Detail view.
const cardHeight = 316;
const paddingX = 30;
const paddingY = 28;
const headingHeight = 16;
const headingGap = 24;
const dateGap = 56;
const rowStep = 56;

function calendarDots(metrics: CalendarMetrics, dark: boolean) {
  const cols = 23;
  const rows = Math.ceil(metrics.totalDays / cols);
  const top = paddingY + headingHeight + headingGap;
  const width = cardWidth - 2 * paddingX;
  const height = cardHeight - paddingY - top;

  // The outer dots touch the padding.
  const diameterRatio = 0.6;
  const pitch = Math.min(width / (cols - 1 + diameterRatio), height / (rows - 1 + diameterRatio));
  const diameter = pitch * diameterRatio;
  const dx = (width - diameter) / (cols - 1);
  const dy = (height - diameter) / (rows - 1);
  const x0 = paddingX + diameter / 2;
  const y0 = top + diameter / 2;
  const past = dark ? "#F5F5F7" : "#18181B";
  const today = dark ? "#FF8A3D" : "#E85D04";
  const future = dark ? "#414144" : "#D1D1D5";

  return Array.from({ length: metrics.totalDays }, (_, i) => {
    const x = x0 + (i % cols) * dx;
    const y = y0 + Math.floor(i / cols) * dy;
    const fill = i + 1 < metrics.dayOfYear ? past : i + 1 === metrics.dayOfYear ? today : future;
    return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(diameter / 2).toFixed(2)}" fill="${fill}"/>`;
  }).join("");
}

export function buildCalendarDetail(metrics: CalendarMetrics, appearance: "light" | "dark") {
  const dark = appearance === "dark";
  const fg = dark ? "#F5F5F7" : "#18181B";
  const muted = dark ? "#AFAFB3" : "#606066";
  const edge = dark ? "#303033" : "#DEDEE2";
  const colors = dark ? ["#FF9F32", "#AE91FF", "#57C0FF", "#62CD9C"] : ["#C56400", "#7754C7", "#0079B0", "#168464"];
  const percent = formatPercent(metrics.yearFraction);
  const rows = [
    [
      metrics.isLeapYear ? "Day of Year · Leap Year" : "Day of Year",
      `${metrics.dayOfYear} of ${metrics.totalDays} · ${metrics.daysRemaining}d left`,
      raycastIconPaths.Sun,
    ],
    [
      formatWeekLabel(metrics),
      `${metrics.weekNumber} of ${metrics.totalWeeks} · ${formatWeekRemainder(metrics)}`,
      raycastIconPaths.Clock,
    ],
    [
      "Month",
      `${metrics.monthName.slice(0, 3)} · Day ${metrics.dayOfMonth} of ${metrics.monthTotalDays}`,
      raycastIconPaths.Calendar,
    ],
    [
      "Quarter",
      `Q${metrics.quarter} · Day ${metrics.quarterDay} of ${metrics.quarterTotalDays}`,
      raycastIconPaths.PieChart,
    ],
  ];
  const dateY = 48;
  const sidebar = rows
    .map(([label, value, iconPath], i) => {
      const y = dateY + dateGap + 9 + i * rowStep;
      return `<g transform="translate(486 ${y})">
      <text font-size="11.6" font-weight="550" fill="${muted}">${label}</text>
      <path transform="translate(0 11)" fill="${colors[i]}" fill-rule="evenodd" d="${iconPath}"/>
      <text x="22" y="23.5" font-size="13.5" font-weight="530">${value}</text>
    </g>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="716" height="${cardHeight}" viewBox="0 0 716 ${cardHeight}" font-family="-apple-system, BlinkMacSystemFont, sans-serif" fill="${fg}">
    <rect x=".65" y=".65" width="${cardWidth - 1.3}" height="${cardHeight - 1.3}" rx="23" fill="${dark ? "#1C1C1E" : "#FFFFFF"}" stroke="${edge}" stroke-width="1.25"/>
    <g font-size="20" font-weight="650">
      <text x="${paddingX}" y="${paddingY + 15}">${metrics.year}</text>
      <text x="${cardWidth - paddingX}" y="${paddingY + 15}" text-anchor="end">${percent}</text>
    </g>
    ${calendarDots(metrics, dark)}
    <path d="M469 1V${cardHeight}" stroke="${edge}"/>
    <text x="486" y="16" font-size="16" font-weight="500">${metrics.weekday}</text>
    <text x="485" y="${dateY}" font-size="27" font-weight="620">${metrics.monthName} ${metrics.dayOfMonth}</text>
    ${sidebar}
  </svg>`;
  const description = [
    "Year in Dots · Daily Grid",
    `${metrics.dateLabel}, ${metrics.year}`,
    percent,
    ...rows.map(([label, value]) => `${label}: ${value}`),
  ].join(". ");
  return { uri: toSvgDataUri(svg), description };
}
