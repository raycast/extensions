import type { CompletedState, DirectionSummaries, Histogram, StateSummaries } from "../api/types";

// Time ranges and bucket counts mirror slskd's web UI (src/web/src/components/Dashboard/Dashboard.jsx).
export const RANGES = [
  { id: "24h", title: "24 Hours", short: "24h", days: 1, buckets: 24 },
  { id: "7d", title: "7 Days", short: "7d", days: 7, buckets: 84 },
  { id: "30d", title: "30 Days", short: "30d", days: 30, buckets: 60 },
  { id: "90d", title: "90 Days", short: "90d", days: 90, buckets: 90 },
  { id: "180d", title: "180 Days", short: "180d", days: 180, buckets: 90 },
  { id: "1y", title: "1 Year", short: "1y", days: 365, buckets: 100 },
  { id: "all", title: "All Time", short: "All", days: undefined, buckets: 100 },
] as const;

export type RangeId = (typeof RANGES)[number]["id"];
export type Range = (typeof RANGES)[number];

export const DEFAULT_RANGE: RangeId = "30d";

export function getRange(id: string | undefined): Range {
  return RANGES.find((range) => range.id === id) ?? RANGES.find((range) => range.id === DEFAULT_RANGE)!;
}

export function rangeBounds(range: Range, now = new Date()): { start: Date; end: Date } {
  const start = range.days === undefined ? new Date(0) : new Date(now.getTime() - range.days * 86_400_000);
  return { start, end: now };
}

// ---------------------------------------------------------------------------
// Aggregation helpers (same formulas as HistoricalStatistics.jsx)
// ---------------------------------------------------------------------------

const ERROR_STATES: CompletedState[] = ["Errored", "Cancelled", "TimedOut"];

function all(states: StateSummaries | undefined) {
  return Object.values(states ?? {}).filter((summary) => summary !== undefined);
}

export const totalBytes = (states?: StateSummaries) => all(states).reduce((sum, s) => sum + (s.totalBytes ?? 0), 0);
export const totalCount = (states?: StateSummaries) => all(states).reduce((sum, s) => sum + (s.count ?? 0), 0);
const errorCount = (states?: StateSummaries) =>
  ERROR_STATES.reduce((sum, state) => sum + (states?.[state]?.count ?? 0), 0);

export interface HistoryStats {
  downloadedBytes: number;
  downloadedFiles: number;
  uploadedBytes: number;
  uploadedFiles: number;
  /** Uploaded ÷ downloaded bytes; undefined when nothing was downloaded. */
  shareRatio: number | undefined;
  distinctPeers: number;
}

export function computeStats(summary: DirectionSummaries): HistoryStats {
  const downloadedBytes = totalBytes(summary.Download);
  const uploadedBytes = totalBytes(summary.Upload);
  return {
    downloadedBytes,
    downloadedFiles: totalCount(summary.Download),
    uploadedBytes,
    uploadedFiles: totalCount(summary.Upload),
    shareRatio: downloadedBytes > 0 ? uploadedBytes / downloadedBytes : undefined,
    distinctPeers: (summary.Upload?.Succeeded?.distinctUsers ?? 0) + (summary.Download?.Succeeded?.distinctUsers ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Chart metrics
// ---------------------------------------------------------------------------

export type Unit = "bytes" | "count" | "speed" | "seconds" | "percent" | "ratio";

// Series colors are slskd's own (HISTORY_SERIES in src/web/src/components/Dashboard/HistoricalStatistics.jsx).
export interface SeriesDefinition {
  name: string;
  color: string;
  /** Value for one bucket; null leaves a gap in the line. */
  value: (bucket: DirectionSummaries) => number | null;
}

export interface MetricDefinition {
  id: string;
  title: string;
  unit: Unit;
  series: SeriesDefinition[];
}

const errorRate = (states?: StateSummaries) => {
  const count = totalCount(states);
  return count > 0 ? (errorCount(states) / count) * 100 : 0;
};

export const METRICS: MetricDefinition[] = [
  {
    id: "size",
    title: "Size",
    unit: "bytes",
    series: [
      { name: "Upload Size", color: "#21ba45", value: (b) => totalBytes(b.Upload) },
      { name: "Download Size", color: "#2185d0", value: (b) => totalBytes(b.Download) },
    ],
  },
  {
    id: "count",
    title: "Count",
    unit: "count",
    series: [
      { name: "Upload Count", color: "#6435c9", value: (b) => totalCount(b.Upload) },
      { name: "Download Count", color: "#e03997", value: (b) => totalCount(b.Download) },
    ],
  },
  {
    id: "speed",
    title: "Speed",
    unit: "speed",
    series: [
      { name: "Upload Speed", color: "#f2711c", value: (b) => b.Upload?.Succeeded?.averageSpeed ?? 0 },
      { name: "Download Speed", color: "#fbbd08", value: (b) => b.Download?.Succeeded?.averageSpeed ?? 0 },
    ],
  },
  {
    id: "errors",
    title: "Errors",
    unit: "count",
    series: [
      { name: "Upload Errors", color: "#db2828", value: (b) => errorCount(b.Upload) },
      { name: "Download Errors", color: "#a333c8", value: (b) => errorCount(b.Download) },
    ],
  },
  {
    id: "error-rate",
    title: "Error Rate",
    unit: "percent",
    series: [
      { name: "Upload Error Rate", color: "#d4500a", value: (b) => errorRate(b.Upload) },
      { name: "Download Error Rate", color: "#1aa9b0", value: (b) => errorRate(b.Download) },
    ],
  },
  {
    id: "queue-wait",
    title: "Upload Queue Wait",
    unit: "seconds",
    series: [{ name: "Upload Queue Wait", color: "#8e44ad", value: (b) => b.Upload?.Succeeded?.averageWait ?? 0 }],
  },
  {
    id: "share-ratio",
    title: "Share Ratio",
    unit: "ratio",
    series: [
      {
        name: "Share Ratio",
        color: "#b5cc18",
        value: (b) => {
          const down = totalBytes(b.Download);
          return down > 0 ? totalBytes(b.Upload) / down : null;
        },
      },
    ],
  },
];

export const DEFAULT_METRIC = "size";

export function getMetric(id: string | undefined): MetricDefinition {
  return METRICS.find((metric) => metric.id === id) ?? METRICS[0];
}

export interface ChartSeries {
  name: string;
  color: string;
  values: (number | null)[];
}

export interface ChartData {
  times: Date[];
  series: ChartSeries[];
  unit: Unit;
}

/** Turns the histogram into time-ordered series for one metric. */
export function buildChartData(histogram: Histogram, metric: MetricDefinition): ChartData {
  const entries = Object.entries(histogram)
    .map(([key, bucket]) => ({ time: new Date(key), bucket }))
    .filter(({ time }) => !Number.isNaN(time.getTime()))
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  return {
    times: entries.map(({ time }) => time),
    unit: metric.unit,
    series: metric.series.map((definition) => ({
      name: definition.name,
      color: definition.color,
      values: entries.map(({ bucket }) => definition.value(bucket)),
    })),
  };
}
