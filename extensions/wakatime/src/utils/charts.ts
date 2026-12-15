import type { activity, breakdown } from "./insights";

const palettes = {
  dark: {
    surface: "#20232D",
    ink: "#F4F6FF",
    muted: "#B4BCD2",
    grid: "#393F51",
    series: ["#65E2C0", "#8B9DFF", "#FFB873", "#DE9CFF", "#72C9FF", "#838CA5"],
  },
  light: {
    surface: "#F1F4FA",
    ink: "#162033",
    muted: "#505E78",
    grid: "#D6DDEB",
    series: ["#00816C", "#5262D4", "#BD5E14", "#9647B5", "#1679AB", "#758299"],
  },
};
type Theme = keyof typeof palettes;

function label(x: number, y: number, value: string, fill: string, size = 14, anchor = "start", weight = 500) {
  const text = value
    .replace(/\p{Cc}/gu, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return `<text x="${x}" y="${y}" fill="${fill}" text-anchor="${anchor}" font-family="Helvetica Neue, Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="${weight}">${text}</text>`;
}

function card(theme: Theme, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="244" viewBox="0 0 480 244">
    <rect width="480" height="244" rx="18" fill="${palettes[theme].surface}"/>${content}</svg>`;
}

export function shortTime(seconds: number) {
  if (seconds < 60) return seconds > 0 ? "<1m" : "0m";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours && minutes % 60 === 0 ? `${hours}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function dailyChart({ days, totalSeconds, dailyAverageSeconds }: ReturnType<typeof activity>, theme: Theme) {
  const { ink, muted, series, grid } = palettes[theme];
  const peak = Math.max(0, ...days.map((day) => day.seconds));
  if (!peak) return "";
  if (days.length === 1) {
    const blocks = Array.from({ length: 24 }, (_, i) => {
      const x = 24 + (i % 12) * 36;
      const y = 102 + Math.floor(i / 12) * 46;
      const fraction = Math.min(1, Math.max(0, totalSeconds / 3600 - i));
      return `<rect x="${x}" y="${y}" width="30" height="38" rx="5" fill="${grid}"/>
        <rect x="${x}" y="${y}" width="${30 * fraction}" height="38" rx="5" fill="${series[0]}"/>`;
    });
    return card(
      theme,
      [
        label(24, 36, "Time logged", muted),
        label(24, 75, shortTime(totalSeconds), ink, 32, "start", 700),
        ...blocks,
        label(24, 220, "Each block represents one hour of a 24-hour day", muted),
      ].join(""),
    );
  }
  const step = 432 / days.length;
  const width = Math.min(38, step * 0.68);
  const y = (seconds: number) => 202 - (seconds / peak) * 110;
  const bars = days.map(({ date, seconds }, i) => {
    const x = 24 + step * (i + 0.5);
    const top = y(seconds);
    const color = seconds === peak ? series[0] : series[1];
    const tick =
      days.length <= 7
        ? new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })
        : date.slice(-2);
    return [
      `<rect x="${x - width / 2}" y="92" width="${width}" height="110" rx="${Math.min(6, width / 2)}" fill="${grid}"/>`,
      seconds
        ? `<rect x="${x - width / 2}" y="${top}" width="${width}" height="${202 - top}" rx="${Math.min(6, width / 2)}" fill="${color}"/>`
        : "",
      days.length <= 7 || i % Math.ceil(days.length / 8) === 0 ? label(x, 226, tick, muted, 14, "middle") : "",
    ].join("");
  });
  return card(
    theme,
    [
      label(24, 30, "Total time", muted),
      label(24, 62, shortTime(totalSeconds), ink, 26, "start", 700),
      label(456, 30, "Daily average", muted, 14, "end"),
      label(456, 62, shortTime(dailyAverageSeconds), ink, 22, "end", 600),
      ...bars,
      `<path d="M24 ${y(dailyAverageSeconds)} H456" stroke="${ink}" stroke-opacity=".65" stroke-dasharray="4 5" fill="none"/>`,
    ].join(""),
  );
}

export function shareChart(items: ReturnType<typeof breakdown>, theme: Theme) {
  if (!items.length) return "";
  const { ink, muted, grid, series } = palettes[theme];
  const slices = items.slice(0, 5);
  if (items.length > 5) {
    const rest = items.slice(5);
    slices.push({
      name: "Others",
      seconds: rest.reduce((sum, item) => sum + item.seconds, 0),
      percent: rest.reduce((sum, item) => sum + item.percent, 0),
    });
  }
  const radius = 76;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const rows = slices.map(({ name, percent }, i) => {
    const length = (circumference * percent) / 100;
    const gap = slices.length === 1 ? 0 : Math.min(4, length / 3);
    const y = 127 + (i - (slices.length - 1) / 2) * 34;
    const title = fitName(name, 144);
    const segment = `<circle cx="110" cy="122" r="${radius}" stroke="${series[i]}" fill="none" stroke-width="19" stroke-dasharray="${length - gap} ${circumference}" stroke-dashoffset="${-offset}" transform="rotate(-90 110 122)"/>`;
    offset += length;
    return [
      segment,
      `<circle cx="228" cy="${y - 5}" r="5" fill="${series[i]}"/>`,
      label(243, y, title, ink, 15),
      label(458, y, percent < 0.1 ? "<0.1%" : `${+percent.toFixed(1)}%`, muted, 15, "end", 600),
    ].join("");
  });
  return card(
    theme,
    [
      `<circle cx="110" cy="122" r="${radius}" fill="none" stroke="${grid}" stroke-width="19"/>`,
      ...rows,
      label(110, 120, shortTime(items.reduce((sum, item) => sum + item.seconds, 0)), ink, 22, "middle", 700),
      label(110, 143, "Total", muted, 14, "middle"),
    ].join(""),
  );
}

// Reserve extra room for wide glyphs. The text list below retains full names.
function fitName(name: string, width: number) {
  let result = "";
  for (const char of name) {
    width -= /[MW@#%]|[^\x20-\x7e]/.test(char) ? 16 : 10;
    if (width < 0) return result + "…";
    result += char;
  }
  return result;
}

export function rankingChart(items: ReturnType<typeof breakdown>, theme: Theme) {
  if (!items.length) return "";
  const { ink, muted, grid, series } = palettes[theme];
  const top = items.slice(0, 5);
  const rows = top.map(({ name, seconds, percent }, i) => {
    const y = 116 + (i - (top.length - 1) / 2) * 44;
    return [
      label(24, y, fitName(name, 300), ink, 15),
      label(456, y, shortTime(seconds), muted, 15, "end", 600),
      `<rect x="24" y="${y + 9}" width="432" height="8" rx="4" fill="${grid}"/>`,
      `<rect x="24" y="${y + 9}" width="${4.32 * percent}" height="8" rx="4" fill="${series[i]}"/>`,
    ].join("");
  });
  return card(theme, rows.join(""));
}
