import { excerpt, requireGraphRef } from "./ai-results";
import { loadPrevious, loadReport, rowInfo, type Report } from "./insight-data";
import { metricValues, type Row } from "./insight-metrics";
import { studioUrl } from "./variant";

const sorts = {
  volume: "REQUEST_COUNT",
  errors: "REQUEST_WITH_ERROR_COUNT",
  latency: "REQUEST_LATENCY_P90_MS",
} as const;

export async function trafficReport(
  graphRef: string,
  report: Report,
  hours: string,
  sort: keyof typeof sorts,
  comparePrevious = false,
) {
  requireGraphRef(graphRef);
  if (!["1", "24", "168"].includes(hours)) throw new Error("Choose a reporting window of 1, 24, or 168 hours.");
  if (comparePrevious && report.type !== "Operations" && report.type !== "Subgraphs")
    throw new Error("Compare operations or subgraphs, not individual clients.");
  const current = await loadReport(graphRef, report, hours, sorts[sort]);
  const { rows, overview, from, to } = current;
  const previous = comparePrevious ? await loadPrevious(graphRef, report, current) : undefined;
  function data(row: Row) {
    const m = metricValues(row);
    if (report.type === "Field") {
      return { requests: m.REQUEST_COUNT, errors: m.ERROR_COUNT, observedExecutions: m.OBSERVED_EXECUTION_COUNT };
    }
    if (report.type === "Subgraphs") {
      return { fetches: m.FETCH_COUNT, fetchesWithErrors: m.FETCH_WITH_ERRORS_COUNT, p90Ms: m.FETCH_LATENCY_P90_MS };
    }
    return {
      requests: m.REQUEST_COUNT,
      requestsWithErrors: m.REQUEST_WITH_ERROR_COUNT,
      p90Ms: m.REQUEST_LATENCY_P90_MS,
    };
  }
  return {
    graphRef,
    studioUrl: studioUrl(graphRef),
    from,
    to,
    serverLimit: 50,
    previousWindow: previous && {
      from: previous.from,
      to: previous.to,
      limited: previous.limited,
      scope: "Current ranking only. No previous match means unknown, not zero. Changes are current minus previous.",
    },
    rows: excerpt(rows, 12, (row) => {
      const match = previous?.match(row);
      return {
        ...rowInfo(row, report),
        metrics: data(row),
        previousMetrics: match && data(match.row),
        changes: match?.changes,
      };
    }),
    variantTotals: overview ? data(overview) : undefined,
  };
}
