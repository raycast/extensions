import { excerpt, requireGraphRef } from "./ai-results";
import { loadReport, rowInfo, type Report } from "./insight-data";
import { metricValues, type Row } from "./insight-metrics";
import { studioUrl } from "./variant";

const sorts = {
  volume: "REQUEST_COUNT",
  errors: "REQUEST_WITH_ERROR_COUNT",
  latency: "REQUEST_LATENCY_P90_MS",
} as const;

export async function trafficReport(graphRef: string, report: Report, hours: string, sort: keyof typeof sorts) {
  requireGraphRef(graphRef);
  if (!["1", "24", "168"].includes(hours)) throw new Error("Choose a reporting window of 1, 24, or 168 hours.");
  const { rows, overview, from, to } = await loadReport(graphRef, report, hours, sorts[sort]);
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
    rows: excerpt(rows, 12, (row) => ({ ...rowInfo(row, report), metrics: data(row) })),
    variantTotals: overview ? data(overview) : undefined,
  };
}
