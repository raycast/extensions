/**
 * Warning level for the widget's gauges, keyed to how much quota REMAINS.
 * Pure — no @raycast/api — so it runs under `node --test`; `widget-icon.ts`
 * maps the level to a Raycast `Color`.
 */
export type WidgetUsageLevel = "green" | "yellow" | "red";

/** Same cut-offs as the rest of the extension: green above 50% left, red at 20% or less. */
export function getWidgetUsageLevel(percentRemaining: number): WidgetUsageLevel {
  if (percentRemaining > 50) return "green";
  if (percentRemaining > 20) return "yellow";
  return "red";
}
