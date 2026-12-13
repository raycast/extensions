import { loadSummary } from "../utils/api";
import { breakdown, type Dimension, type InsightRange } from "../utils/insights";

type Input = {
  /** Which dimension to rank by time spent. */
  dimension: Dimension;
  /** Defaults to Last 7 Days. Last 30 Days requires WakaTime Pro. */
  range?: InsightRange;
};

export default async function getTimeBreakdown({ dimension, range = "Last 7 Days" }: Input) {
  const summary = await loadSummary(range);
  return { range, dimension, items: breakdown(summary, dimension) };
}
