const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

/** Splits a byte count into a display value and unit, e.g. 5_583_457_484 → { value: "5.2", unit: "GB" }. */
export function splitBytes(bytes: number, decimals = 1): { value: string; unit: string } {
  if (!Number.isFinite(bytes) || bytes <= 0) return { value: "0", unit: "B" };
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const scaled = bytes / 1024 ** exponent;
  const value = exponent === 0 ? String(Math.round(scaled)) : trimZeros(scaled.toFixed(decimals));
  return { value, unit: BYTE_UNITS[exponent] };
}

export function formatBytes(bytes: number, decimals = 1): string {
  const { value, unit } = splitBytes(bytes, decimals);
  return `${value} ${unit}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatCount(count: number): string {
  return Math.round(count).toLocaleString("en-US");
}

/** Human duration such as "2h 5m", "4m 12s" or "8s". */
export function formatSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 1) return totalSeconds > 0 ? "<1s" : "0s";
  const s = Math.round(totalSeconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Parses a .NET TimeSpan string ("hh:mm:ss.fffffff" or "d.hh:mm:ss.fffffff") into seconds. */
export function parseTimeSpan(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = /^(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(value.trim());
  if (!match) return undefined;
  const [, days, hours, minutes, seconds] = match;
  return Number(days ?? 0) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

export function formatRatio(ratio: number | undefined): string {
  if (ratio === undefined || !Number.isFinite(ratio)) return "—";
  return ratio >= 100 ? ratio.toFixed(0) : ratio.toFixed(2);
}

export function formatPercent(value: number): string {
  return `${trimZeros(value.toFixed(value >= 10 ? 0 : 1))}%`;
}

/** Basename of a Soulseek path, which may use backslashes or slashes. */
export function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

/** Parent directory of a Soulseek path, keeping its original separators. */
export function dirname(path: string): string {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index >= 0 ? path.slice(0, index) : "";
}

function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}
