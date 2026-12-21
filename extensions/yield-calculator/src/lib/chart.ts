import { formatCompactMoney, formatYears } from "./format";
import { Snapshot } from "./yield";

const WIDTH = 640;
const HEIGHT = 250;
const PLOT = { left: 62, right: 628, top: 36, bottom: 222 };

const THEMES = {
  light: { deposited: "#1baf7a", interest: "#7c4dff", text: "#5f5e5a", grid: "#00000018" },
  dark: { deposited: "#199e70", interest: "#8b68f5", text: "#b4b2a9", grid: "#ffffff20" },
};

/** Rounds up to a value that halves into a readable axis label. */
function niceCeiling(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].find((candidate) => candidate * magnitude >= value) ?? 10;
  return step * magnitude;
}

/** Stacked area chart of deposits and interest, as a Markdown image. */
export function renderChart(schedule: Snapshot[], appearance: "light" | "dark"): string {
  const theme = THEMES[appearance];
  const end = schedule[schedule.length - 1];
  const max = niceCeiling(end.balance);

  const x = (years: number) => PLOT.left + (years / end.years) * (PLOT.right - PLOT.left);
  const y = (amount: number) => PLOT.bottom - (amount / max) * (PLOT.bottom - PLOT.top);
  const line = (key: "deposited" | "balance") =>
    schedule.map((point) => `${x(point.years).toFixed(1)},${y(point[key]).toFixed(1)}`);

  const deposited = line("deposited");
  const balance = line("balance");
  const label = (text: string, left: number, top: number, anchor = "start") =>
    `<text x="${left}" y="${top}" text-anchor="${anchor}" fill="${theme.text}">${text}</text>`;

  const grid = [0, 0.5, 1].map((ratio) => {
    const top = y(max * ratio);
    return `<line x1="${PLOT.left}" x2="${PLOT.right}" y1="${top}" y2="${top}" stroke="${theme.grid}"/>${label(formatCompactMoney(max * ratio), PLOT.left - 8, top + 4, "end")}`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="-apple-system, Segoe UI, sans-serif" font-size="11">
${grid.join("\n")}
<polygon points="${PLOT.left},${PLOT.bottom} ${deposited.join(" ")} ${PLOT.right},${PLOT.bottom}" fill="${theme.deposited}" fill-opacity="0.3"/>
<polygon points="${balance.join(" ")} ${[...deposited].reverse().join(" ")}" fill="${theme.interest}" fill-opacity="0.35"/>
<polyline points="${deposited.join(" ")}" fill="none" stroke="${theme.deposited}" stroke-width="2"/>
<polyline points="${balance.join(" ")}" fill="none" stroke="${theme.interest}" stroke-width="2"/>
<rect x="${PLOT.left}" y="8" width="10" height="10" rx="3" fill="${theme.deposited}"/>${label("Deposited", PLOT.left + 16, 17)}
<rect x="${PLOT.left + 90}" y="8" width="10" height="10" rx="3" fill="${theme.interest}"/>${label("Interest", PLOT.left + 106, 17)}
${label("Today", PLOT.left, HEIGHT - 8)}
${label(formatYears(end.years), PLOT.right, HEIGHT - 8, "end")}
</svg>`;

  return `![Balance over time](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}
