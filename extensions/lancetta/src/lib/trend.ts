import { QuotaEmpty, quotaEmptyState } from "./gauges";
import { HistoryWindow, Point, windowSeries } from "./history";
import { currentAdvice, formatSpan, isStale, refusalOf, shownPercent, Snapshot } from "./snapshot";
import { readAgo, resetLabel, runOutAt, Tone, toneOf, whenLabel, WINDOWS } from "./windows";

/** The most points a chart draws: Raycast keeps the last 120 and drops the rest. */
export const MAX_POINTS = 120;

/** Under this, a forecast is red rather than yellow: the agent stops within the hour. */
const URGENT_SECONDS = 3600;

/** Text, an icon, or both, at the end of a chart's line of text: the widget gives each its colour and symbol. */
export type TrendAccessory = { text?: string; tone?: Tone; icon?: "clock" | "runOut" | "noHistory"; tooltip?: string };

/**
 * One chart of the Quota Trend widget, as plain data so it can be checked without Raycast:
 * the widget turns each `tone` into a colour with `BAND_COLOR`.
 */
export type QuotaTrend = {
  id: string;
  title: string;
  /** The window from its opening to now on an even time grid, as the card's value reads: used, or left. */
  points: number[];
  tone?: Tone;
  /** The value now, then Lancetta's forecast or, without one, the reset; a clock when the reading is old. */
  accessories: TrendAccessory[];
};

/**
 * The card's charts, in the gauges' order: each agent Lancetta watches, its 5-hour window then
 * its week, each drawn from its opening to now. A window the plan does not have, or one with no
 * reset yet, has no chart; neither has an agent with no reading. `history` is null when the
 * export failed: the charts keep their numbers and say why there is no line.
 */
export function quotaTrends(
  snapshot: Snapshot,
  history: Record<string, HistoryWindow[]> | null,
  now: number,
  showLeft: boolean,
): QuotaTrend[] {
  const advice = currentAdvice(snapshot, now);
  return snapshot.agents.flatMap(({ agent, reading }) => {
    if (!reading) return [];
    const stale = isStale(reading.observedAt, now);
    return WINDOWS.filter(({ key }) => !reading[key].absent && reading[key].resetsAt).map(({ key, label, span }) => {
      const window = reading[key];
      const resetsAt = window.resetsAt!;
      const used = window.usedPercent;
      const opensAt = resetsAt - span;
      // with Lancetta closed past the reset the snapshot still holds the old window: draw it to its end
      const drawnTo = Math.min(now, resetsAt);
      const runsOut = runOutAt(advice, agent, key, window, now);
      const accessories: TrendAccessory[] = [
        // the bare number: at two charts a page "used" would push the title out ("C.."); the tooltip says which
        {
          text: used === null ? "unknown" : `${Math.round(showLeft ? 100 - used : used)}%`,
          tooltip:
            [
              used === null ? null : shownPercent(used, showLeft),
              reading.blocked ? `Refused by the account. ${refusalOf(reading)}.` : null,
            ]
              .filter(Boolean)
              .join(". ") || undefined,
        },
        // an icon, not text: the time would push the title out ("Claud..."), and the tooltip has room for it
        runsOut
          ? {
              icon: "runOut",
              tone: runsOut - now < URGENT_SECONDS ? "high" : "mid",
              tooltip: `At this pace it runs out ${whenLabel(runsOut, now)}, ${formatSpan(resetsAt - runsOut)} before the reset.`,
            }
          : { text: resetLabel(resetsAt, now, key) },
      ];
      if (stale) accessories.push({ icon: "clock", tooltip: readAgo(reading, now) });
      if (!history) accessories.push({ icon: "noHistory", tooltip: "Lancetta's history could not be read." });
      const series = history ? windowSeries(history[agent] ?? [], { kind: key }, opensAt, drawnTo) : [];
      return {
        id: `${agent}.${key}`,
        title: `${agent} ${label}`,
        points: timeline(series, opensAt, drawnTo).map((v) => (showLeft ? 100 - v : v)),
        tone: toneOf(reading, used),
        accessories,
      };
    });
  });
}

/**
 * The readings on `MAX_POINTS` evenly spaced moments from the opening, or the first reading when
 * Lancetta started later, to `to`, each carrying the last reading before it: Raycast spaces points
 * evenly, so a burst of readings or a night asleep must not stretch or squeeze the time. Nothing
 * is drawn before the first reading, where the use is not known; no reading, no line.
 */
export function timeline(readings: Point[], from: number, to: number): number[] {
  const start = readings.length ? Math.max(from, readings[0].at) : to;
  if (to <= start) return [];
  const step = (to - start) / (MAX_POINTS - 1);
  const points: number[] = [];
  let next = 0;
  let value = readings[0].used;
  for (let k = 0; k < MAX_POINTS; k++) {
    const at = start + k * step;
    while (next < readings.length && readings[next].at <= at) value = readings[next++].used;
    points.push(value);
  }
  return points;
}

/**
 * The empty state when the snapshot was read but no window has a line: no agent watched, an
 * agent with no reading (signed out, waiting for approval), or no window opened yet.
 */
export function trendEmptyState(snapshot: Snapshot): QuotaEmpty {
  if (snapshot.agents.length === 0) return quotaEmptyState();
  const problem = snapshot.agents.find((a) => !a.reading && a.problem)?.problem;
  if (problem)
    return { title: problem.title, subtitle: "Show Quota says why; Troubleshooting helps.", fix: "troubleshoot" };
  if (snapshot.agents.every((a) => !a.reading)) {
    return { title: "Waiting for a Reading", subtitle: "Lancetta reads each agent after it starts.", fix: null };
  }
  return { title: "No Window Open Yet", subtitle: "A window opens with the agent's next request.", fix: null };
}
