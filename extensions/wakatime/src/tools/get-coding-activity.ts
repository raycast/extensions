import { loadSummary } from "../utils/api";
import { activity, type InsightRange } from "../utils/insights";

type Input = {
  /** Defaults to Last 7 Days. Last 30 Days requires WakaTime Pro. */
  range?: InsightRange;
};

export default async function getCodingActivity({ range = "Last 7 Days" }: Input) {
  return { range, ...activity(await loadSummary(range)) };
}
