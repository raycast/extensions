export type Row = { dimensions: { type: string; value: string | null }[]; metrics: { type: string; value: number }[] };

// ENTIRE_RANGE ends at least a day ago. Use one complete hourly bucket for recent data, not an average of percentiles.
export function reportWindow(hours: string, until?: string) {
  const hour = 3600000;
  const recent = hours === "1";
  const end = until ? Date.parse(until) : Math.floor(Date.now() / hour) * hour - (recent ? 0 : 24 * hour);
  return {
    from: new Date(end - Number(hours) * hour).toISOString(),
    to: new Date(end).toISOString(),
    resolution: recent ? "HOUR" : "ENTIRE_RANGE",
  };
}

export function metricValues(row: Row) {
  return Object.fromEntries(row.metrics.map((m) => [m.type, m.value]));
}

function measures(row: Row) {
  const values = metricValues(row);
  const count = values.REQUEST_COUNT ?? values.FETCH_COUNT;
  const errors = values.REQUEST_WITH_ERROR_COUNT ?? values.FETCH_WITH_ERRORS_COUNT;
  const latency = values.REQUEST_LATENCY_P90_MS ?? values.FETCH_LATENCY_P90_MS;
  return {
    count,
    rate: count > 0 && errors != null ? errors / count : undefined,
    latency: count > 0 ? latency : undefined,
    errors: values.ERROR_COUNT,
    executions: values.OBSERVED_EXECUTION_COUNT,
  };
}

export function metricChanges(current: Row, previous: Row) {
  const a = measures(current);
  const b = measures(previous);
  return {
    count: a.count != null && b.count != null ? a.count - b.count : undefined,
    errorRatePoints: a.rate != null && b.rate != null ? (a.rate - b.rate) * 100 : undefined,
    p90Ms: a.latency != null && b.latency != null ? a.latency - b.latency : undefined,
  };
}

export function metrics(row: Row) {
  const { count, rate, latency, errors, executions } = measures(row);
  return {
    count: count?.toLocaleString() ?? "—",
    errorRate: rate?.toLocaleString(undefined, { style: "percent", maximumFractionDigits: 2 }) ?? "—",
    latency: latency != null ? latency.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " ms" : "—",
    errors: errors?.toLocaleString() ?? "—",
    executions: executions?.toLocaleString() ?? "—",
  };
}
