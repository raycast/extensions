export const SLIDER_SEGMENTS = 32;

export function displayLabel(name: string): string {
  return name.replace(/\s+/g, " ").replace(/[\\`*_{}[\]()#+.!|~<>-]/g, "\\$&");
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function formatPercent(value: number): string {
  // MonitorControl stores Float values; remove conversion noise at half-tenths.
  const percent = Math.round(Math.round(clamp01(value) * 1_000_000) / 1000) / 10;
  return Number.isInteger(percent) ? `${percent}%` : `${percent.toFixed(1)}%`;
}

export function formatStep(step: number): string {
  return `${Number((step * 100).toFixed(4))}%`;
}

export function sliderBar(value: number, segments = SLIDER_SEGMENTS): string {
  const filled = Math.round(clamp01(value) * segments);
  return "█".repeat(filled) + "░".repeat(segments - filled);
}

export function stepValue(current: number, direction: -1 | 1, step: number): number {
  return clamp01(Math.round((current + direction * step) * 10000) / 10000);
}
