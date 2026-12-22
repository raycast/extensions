import type { Service, Unit, UsageItem } from "./mflare";

export const SERVICE_NAMES: Record<Service, string> = {
  workers: "Workers",
  durable_objects: "Durable Objects",
  kv: "KV",
  r2: "R2",
  d1: "D1",
  browser_run: "Browser Run",
  stream: "Stream",
};

export const METRIC_TITLES: Record<string, string> = {
  requests: "Requests",
  buildMinutes: "Build Minutes",
  browserTime: "Browser Time",
  crawlJobs: "Crawl Jobs",
  minutesDelivered: "Minutes Delivered",
  observabilityEvents: "Observability Events",
  classA: "Class A Operations",
  classB: "Class B Operations",
  storage: "Storage",
  rowsRead: "Rows Read",
  rowsWritten: "Rows Written",
  reads: "Reads",
  writes: "Writes",
  deletes: "Deletes",
  lists: "Lists",
  duration: "Duration",
  cpuTime: "CPU Time",
};

export const ERROR_REASONS: Record<string, string> = {
  rate_limited: "rate limited",
};

export function periodText(item: UsageItem): string {
  if (!item.resets) return "Current size";
  return item.period.kind === "daily" ? "Daily" : "Monthly";
}

export function amountText(item: UsageItem): string {
  const used = formatValue(item.used, item.unit);
  return item.quota === null ? used : `${used} / ${formatValue(item.quota, item.unit)}`;
}

export function formatValue(value: number, unit: Unit): string {
  switch (unit) {
    case "bytes":
      return formatBytes(value);
    case "minutes":
      return `${formatNumber(value, 1)} min`;
    case "milliseconds":
      return `${formatNumber(value, 0)} ms`;
    case "gigabyte_seconds":
      return `${formatNumber(value, 1)} GB-s`;
    default:
      return formatNumber(value, 0);
  }
}

// Cloudflare counts storage in decimal units: the 10 GB R2 Quota is 10,000,000,000 bytes.
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1000 && index < units.length - 1) {
    value /= 1000;
    index += 1;
  }
  return `${formatNumber(value, index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatNumber(value: number, fractionDigits: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: fractionDigits });
}

export function formatPercent(percent: number): string {
  const text = percent < 10 && percent > 0 ? percent.toFixed(1) : Math.round(percent).toString();
  return `${text}%`;
}

export function titleCase(metric: string): string {
  const words = metric.replace(/([a-z])([A-Z])/g, "$1 $2");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
