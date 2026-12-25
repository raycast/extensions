import { environment } from "@raycast/api";
import { Call, Plan, Tires } from "./api";
import { tireName } from "./tires";

const WIDTH = 420;
const LEFT = 78;
const RIGHT = 366;
const ROW = 30;
/** Space between a chart and the text above it. */
const GAP = 10;

const dark = environment.appearance === "dark";
const TEXT = dark ? "#EDEDED" : "#1F1F1F";
const MUTED = dark ? "#9A9A9A" : "#6B6B6B";
const TRACK = dark ? "#4A4A4A" : "#D5D5D5";
const MISS = dark ? "#FF8A80" : "#B3261E";
const TIRE_FILLS: Record<string, string> = {
  SOFT: "#E5383B",
  MEDIUM: "#F2C230",
  HARD: dark ? "#F0F0F0" : "#BDBDBD",
  INTERMEDIATE: "#3FA652",
  WET: "#2F7DD1",
};
const tireFill = (compound: string) => TIRE_FILLS[compound] ?? "#8A8A8A";

const middle = (row: number) => row * ROW + ROW / 2;

const escape = (content: string) => content.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function label(x: number, y: number, content: string, color = TEXT, anchor = "start") {
  return `<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}">${escape(content)}</text>`;
}

const text = (x: number, row: number, content: string, color = TEXT, anchor = "start") =>
  label(x, middle(row) + 4, content, color, anchor);

function image(alt: string, height: number, shapes: string[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height + GAP}" viewBox="0 ${-GAP} ${WIDTH} ${height + GAP}" font-family="-apple-system, Helvetica, sans-serif" font-size="12">${shapes.join("")}</svg>`;
  return `![${alt}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

/** Where a driver qualified, was predicted and finished. The band is the model's average error. */
export function positionChart(
  row: { qualified: number | null; predicted: number; finished: number | null },
  drivers: number,
  error: number,
  color: string,
): string {
  const x = (position: number) =>
    LEFT + ((Math.min(Math.max(position, 1), drivers) - 1) / (drivers - 1)) * (RIGHT - LEFT);
  const lines: [string, number | null][] = [
    ["Qualified", row.qualified],
    ["Predicted", row.predicted],
    ["Finished", row.finished],
  ];
  return image(
    "Qualified, predicted and finished positions",
    lines.length * ROW,
    lines.flatMap(([label, position], line) => {
      const y = middle(line);
      const predicted = label === "Predicted";
      const band = [x(row.predicted - error), x(row.predicted + error)];
      return [
        text(0, line, label, MUTED),
        `<line x1="${LEFT}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${TRACK}" stroke-width="2"/>`,
        predicted
          ? `<rect x="${band[0]}" y="${y - 6}" width="${band[1] - band[0]}" height="12" rx="6" fill="${color}" opacity="0.35"/>`
          : "",
        position === null
          ? ""
          : `<circle cx="${x(position)}" cy="${y}" r="${predicted ? 8 : 6}" fill="${predicted ? color : MUTED}"/>`,
        text(WIDTH, line, position === null ? "–" : `P${position}`, TEXT, "end"),
      ];
    }),
  );
}

/** Seconds lost as a stint gets longer. Labels read off the chosen stint. */
export function wearChart(lost: Tires["seconds_lost"], chosen: string): string {
  const [top, bottom, right] = [10, 168, 300];
  const stints = Object.keys(lost).map(Number);
  const totals = Object.values(lost).flatMap((stint) => Object.values(stint).map((loss) => loss.stint_total));
  const [low, high] = [Math.min(0, ...totals), Math.max(1, ...totals)];
  const x = (laps: number) => 24 + (laps / Math.max(...stints)) * (right - 24);
  const y = (seconds: number) => bottom - ((seconds - low) / (high - low)) * (bottom - top);
  const lines = (["SOFT", "MEDIUM", "HARD"] as const)
    .map((compound) => ({
      compound,
      points: stints.flatMap((laps) => {
        const loss = lost[laps][compound];
        return loss ? [{ laps, seconds: loss.stint_total }] : [];
      }),
    }))
    .filter(({ points }) => points.length > 0)
    .sort((a, b) => b.points[b.points.length - 1].seconds - a.points[a.points.length - 1].seconds);
  // Compounds often wear alike, so labels are stacked instead of sitting on the line ends.
  const labels = lines.map(({ compound }, i) => {
    const seconds = lost[chosen][compound]?.stint_total;
    const at = top + 16 + i * 24;
    return (
      `<circle cx="318" cy="${at}" r="5" fill="${tireFill(compound)}"/>` +
      label(329, at + 4, tireName(compound), MUTED) +
      label(WIDTH, at + 4, seconds === undefined ? "–" : `${seconds.toFixed(1)} s`, TEXT, "end")
    );
  });
  return image("Seconds lost as the stint gets longer", 190, [
    `<line x1="${x(0)}" y1="${y(0)}" x2="${right}" y2="${y(0)}" stroke="${TRACK}" stroke-width="1"/>`,
    `<line x1="${x(Number(chosen))}" y1="${top}" x2="${x(Number(chosen))}" y2="${bottom}" stroke="${MUTED}" stroke-width="1" stroke-dasharray="3 3"/>`,
    ...[0, ...stints].map((laps) =>
      label(x(laps), 186, String(laps), laps === Number(chosen) ? TEXT : MUTED, "middle"),
    ),
    label(318, 186, "laps", MUTED),
    ...lines.map(
      ({ compound, points }) =>
        `<polyline points="${[{ laps: 0, seconds: 0 }, ...points].map((p) => `${x(p.laps)},${y(p.seconds)}`).join(" ")}" fill="none" stroke="${tireFill(compound)}" stroke-width="2.5" stroke-linejoin="round"/>` +
        points
          .map((p) => `<circle cx="${x(p.laps)}" cy="${y(p.seconds)}" r="3.5" fill="${tireFill(compound)}"/>`)
          .join(""),
    ),
    ...labels,
  ]);
}

/** One line per driver, from `from` to `to`. Only moves bigger than the model's average error get color. */
export function raceChart(
  drivers: { driver: string; color: string; from: number | null; to: number | null }[],
  titles: [string, string],
  error: number,
): string {
  const step = 12.5;
  const last = Math.max(...drivers.flatMap(({ from, to }) => [from ?? 1, to ?? 1]));
  const y = (position: number) => 14 + position * step;
  const [left, right] = [66, WIDTH - 66];
  const rows = drivers.map((row) => ({
    ...row,
    big: row.from !== null && row.to !== null && Math.abs(row.from - row.to) > error,
  }));
  return image(`Each driver from ${titles[0].toLowerCase()} to ${titles[1].toLowerCase()}`, y(last) + 8, [
    label(0, 11, titles[0], MUTED),
    label(WIDTH, 11, titles[1], MUTED, "end"),
    // Colored lines are drawn last so they sit on top.
    ...rows
      .sort((a, b) => Number(a.big) - Number(b.big))
      .map(({ driver, color, from, to, big }) => {
        const ink = big ? TEXT : MUTED;
        const stroke = big ? color : TRACK;
        return [
          from === null ? "" : label(18, y(from) + 4, String(from), MUTED, "end") + label(28, y(from) + 4, driver, ink),
          to === null
            ? ""
            : label(WIDTH - 18, y(to) + 4, String(to), MUTED) + label(WIDTH - 28, y(to) + 4, driver, ink, "end"),
          from === null || to === null
            ? ""
            : `<path d="M${left} ${y(from)} C${WIDTH / 2} ${y(from)} ${WIDTH / 2} ${y(to)} ${right} ${y(to)}" fill="none" stroke="${stroke}" stroke-width="${big ? 2.5 : 1.5}" stroke-linecap="round"/>`,
        ].join("");
      }),
  ]);
}

/** One square per race with the predicted winner: filled if they won, otherwise where they finished. */
export function scorecardChart(calls: Call[]): string {
  const [columns, width, height] = [8, 49, 44];
  return image(
    "Predicted winners, race by race",
    Math.ceil(calls.length / columns) * (height + 4),
    calls.map(({ round, driver, raced, finished }, i) => {
      const x = (i % columns) * (width + 4);
      const y = Math.floor(i / columns) * (height + 4);
      const won = finished === 1;
      return (
        `<rect x="${x + 0.5}" y="${y + 0.5}" width="${width - 1}" height="${height - 1}" rx="4" fill="${won ? "#1B7F45" : "none"}" stroke="${won ? "#1B7F45" : TRACK}"/>` +
        `<g font-size="10">` +
        label(x + 6, y + 16, String(round), won ? "#FFFFFF" : MUTED) +
        label(
          x + width - 6,
          y + 16,
          !raced ? "" : won ? "✓" : finished === null ? "DNS" : `P${finished}`,
          won ? "#FFFFFF" : MISS,
          "end",
        ) +
        "</g>" +
        label(x + 6, y + 35, driver, won ? "#FFFFFF" : raced ? TEXT : MUTED)
      );
    }),
  );
}

/** Each plan's stints on a shared lap axis. */
export function planChart(
  plans: { label: string; plan: Pick<Plan, "tyres" | "pit_laps">; laps: number }[],
  raceLaps: number,
): string {
  const x = (lap: number) => LEFT + (lap / raceLaps) * (WIDTH - LEFT);
  return image(
    "Stints by tire",
    plans.length * ROW,
    plans.flatMap(({ label, plan, laps }, row) => [
      text(0, row, label, MUTED),
      ...plan.tyres.map((compound, stint) => {
        const start = x(plan.pit_laps[stint - 1] ?? 0);
        const width = Math.max(0, x(plan.pit_laps[stint] ?? laps) - start - 2);
        const ink = ["SOFT", "WET", "INTERMEDIATE"].includes(compound) ? "#FFFFFF" : "#1F1F1F";
        return (
          `<rect x="${start}" y="${middle(row) - 10}" width="${width}" height="20" rx="3" fill="${tireFill(compound)}"/>` +
          (width > 18 ? text(start + width / 2, row, compound[0], ink, "middle") : "")
        );
      }),
    ]),
  );
}
