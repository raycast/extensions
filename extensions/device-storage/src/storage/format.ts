import { Color } from "@raycast/api";
import { StorageSnapshot, UnitSystem } from "./types";

const DECIMAL_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;
const BINARY_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"] as const;
const COMPACT_UNITS = ["B", "K", "M", "G", "T", "P"] as const;

export function resolveUnitBase(
  unitSystem: UnitSystem,
  platform: string = process.platform,
): { base: 1000 | 1024; suffixStyle: "decimal" | "binary" } {
  if (unitSystem === "decimal") {
    return { base: 1000, suffixStyle: "decimal" };
  }
  if (unitSystem === "binary") {
    return { base: 1024, suffixStyle: "binary" };
  }
  if (platform === "win32") {
    return { base: 1024, suffixStyle: "binary" };
  }
  return { base: 1000, suffixStyle: "decimal" };
}

export function formatBytes(
  bytes: number,
  unitSystem: UnitSystem = "auto",
  platform: string = process.platform,
): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  const { base, suffixStyle } = resolveUnitBase(unitSystem, platform);
  const units = suffixStyle === "binary" ? BINARY_UNITS : DECIMAL_UNITS;

  let index = Math.floor(Math.log(bytes) / Math.log(base));
  index = Math.max(0, Math.min(index, units.length - 1));

  const value = bytes / Math.pow(base, index);

  if (index === 0 || index === 1) {
    return `${Math.round(value)} ${units[index]}`;
  }
  if (index === 2) {
    return `${value.toFixed(1)} ${units[index]}`;
  }
  return `${value.toFixed(2)} ${units[index]}`;
}

export function formatCompactBytes(
  bytes: number,
  unitSystem: UnitSystem = "auto",
  platform: string = process.platform,
): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0B";
  }

  const { base } = resolveUnitBase(unitSystem, platform);
  let index = Math.floor(Math.log(bytes) / Math.log(base));
  index = Math.max(0, Math.min(index, COMPACT_UNITS.length - 1));

  const value = bytes / Math.pow(base, index);
  if (index === 0 || value >= 100) {
    return `${Math.round(value)}${COMPACT_UNITS[index]}`;
  }
  if (value >= 10) {
    return `${Math.round(value)}${COMPACT_UNITS[index]}`;
  }
  return `${value.toFixed(1)}${COMPACT_UNITS[index]}`;
}

export function formatPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return "0.0%";
  }
  const pct = Math.max(0, Math.min(100, (part / total) * 100));
  return `${pct.toFixed(1)}%`;
}

export function getUsageColor(fraction: number): Color {
  if (fraction >= 0.9) {
    return Color.Red;
  }
  if (fraction >= 0.75) {
    return Color.Orange;
  }
  return Color.Green;
}

export function formatRelativeTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "Never";
  }

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSeconds < 45) {
    return "Just now";
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function buildClipboardSummary(snapshot: StorageSnapshot, unitSystem: UnitSystem): string {
  const { volume, categories, platform } = snapshot;
  const header = `${volume.name}: ${formatBytes(volume.usedBytes, unitSystem, platform)} of ${formatBytes(volume.totalBytes, unitSystem, platform)} used (${formatBytes(volume.availableBytes, unitSystem, platform)} available)`;
  const lines = [...categories]
    .filter((c) => c.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .map(
      (c) =>
        `- ${c.label}: ${formatBytes(c.bytes, unitSystem, platform)} (${formatPercent(c.bytes, volume.totalBytes)})`,
    );
  return [header, ...lines].join("\n");
}
