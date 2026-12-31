import type { AccountMetric, PostMetrics, ResourceUsage } from "@publishq/sdk";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");

export function formatCount(value: number): string {
  return value >= 10_000 ? compact.format(value) : full.format(value);
}

export function labelFromKey(key: string): string {
  const spaced = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function postMetricRows(metrics: PostMetrics): { label: string; value: string }[] {
  return [
    { label: "Views", value: formatCount(metrics.views) },
    { label: "Likes", value: formatCount(metrics.likes) },
    { label: "Comments", value: formatCount(metrics.comments) },
    { label: "Shares", value: formatCount(metrics.shares) },
    ...Object.entries(metrics.extraMetrics ?? {}).map(([key, value]) => ({
      label: labelFromKey(key),
      value: formatCount(value),
    })),
  ];
}

export function accountMetricText(metric: Pick<AccountMetric, "value" | "valueAtStart">): string {
  if (metric.value === null) return "No data yet";
  const value = formatCount(metric.value);
  if (metric.valueAtStart === null) return value;
  const change = metric.value - metric.valueAtStart;
  if (change === 0) return `${value} (no change)`;
  return `${value} (${change > 0 ? "+" : "-"}${formatCount(Math.abs(change))})`;
}

export function formatUsage(usage: ResourceUsage): string {
  return usage.limit === "unlimited"
    ? `${formatCount(usage.current)} (unlimited)`
    : `${formatCount(usage.current)} of ${formatCount(usage.limit)}`;
}

/** 0 to 1, for a progress icon; unlimited counts as empty. */
export function usageFraction(usage: ResourceUsage): number {
  if (usage.limit === "unlimited" || usage.limit <= 0) return 0;
  return Math.min(1, usage.current / usage.limit);
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

export function formatStorage(usedBytes: number, limitBytes: unknown): string {
  return typeof limitBytes === "number"
    ? `${formatBytes(usedBytes)} of ${formatBytes(limitBytes)}`
    : `${formatBytes(usedBytes)} (unlimited)`;
}
