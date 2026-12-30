import { cached, request } from "../project-insights/api";
import { ProjectSelection, timeWindow } from "../project-insights/types";
export const METRICS = [
  { id: "lcp_ms", name: "LCP", label: "Largest Contentful Paint", good: 2500, poor: 4000, unit: "ms" },
  { id: "inp_ms", name: "INP", label: "Interaction to Next Paint", good: 200, poor: 500, unit: "ms" },
  { id: "cls", name: "CLS", label: "Cumulative Layout Shift", good: 0.1, poor: 0.25, unit: "score" },
  { id: "fcp_ms", name: "FCP", label: "First Contentful Paint", good: 1800, poor: 3000, unit: "ms" },
  { id: "ttfb_ms", name: "TTFB", label: "Time to First Byte", good: 800, poor: 1800, unit: "ms" },
] as const;
export type SpeedMetric = (typeof METRICS)[number] & { value?: number; error?: string };
export function rating(metric: SpeedMetric): "Good" | "Needs Improvement" | "Poor" | "No Data" {
  if (metric.value === undefined) return "No Data";
  return metric.value <= metric.good ? "Good" : metric.value <= metric.poor ? "Needs Improvement" : "Poor";
}
export function formatMetric(metric: SpeedMetric) {
  if (metric.value === undefined) return "—";
  return metric.unit === "score"
    ? metric.value.toFixed(2)
    : metric.value >= 1000
      ? `${(metric.value / 1000).toFixed(2)}s`
      : `${Math.round(metric.value)}ms`;
}
export function loadSpeedInsights(
  selection: ProjectSelection,
  force = false,
): Promise<{ metrics: SpeedMetric[]; updatedAt: number }> {
  return cached(
    "speed-insights-metrics-v2",
    selection,
    async () => {
      const window = timeWindow(selection.period);
      const metrics: SpeedMetric[] = await Promise.all(
        METRICS.map(async (metric) => {
          try {
            const id = `vercel.speed_insights.${metric.id}`;
            // Match the current Vercel CLI's canonical metrics query format.
            const url = new URL("https://api.vercel.com/metrics/v1");
            url.searchParams.set("teamId", selection.ownerId);
            const bucketMs = 24 * 60 * 60_000;
            const result = await request<{ summary: { values: Record<string, unknown> }[] }>(url, {
              scope: { ownerId: selection.ownerId, projectIds: [selection.projectId] },
              timeRange: {
                start: window.since,
                end: window.until,
              },
              bucketSeconds: bucketMs / 1000,
              filter: "environment:production",
              metrics: { value: { metric: id, aggregation: "p75" } },
              outputs: ["value"],
            });
            if (!Array.isArray(result.summary)) throw new Error("Vercel returned an invalid metric summary");
            if (result.summary.length > 1)
              throw new Error("Vercel returned grouped data for an ungrouped percentile query");
            if (result.summary.length === 0) return { ...metric };
            const value = result.summary[0]?.values?.value;
            if (value === null) return { ...metric };
            if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
              throw new Error("Vercel returned an invalid p75 value");
            return { ...metric, value };
          } catch (error) {
            return { ...metric, error: error instanceof Error ? error.message : "Metric unavailable" };
          }
        }),
      );
      if (metrics.every((metric) => metric.error)) throw new Error(metrics[0].error);
      return { metrics, updatedAt: Date.now() };
    },
    force,
  );
}
