import { formatPercentDisplay, toDisplayPercent, type PercentageDisplayMode } from "../agents/percentage-display.ts";
import type { CursorUsage } from "./types.ts";

export interface CursorBadge {
  /** Always the remaining share, whatever the display mode: the icon's colour is keyed to headroom. */
  remainingForIcon: number;
  text: string;
  tooltip: string;
}

interface Gauge {
  name: string;
  remaining: number;
}

/** Whole numbers stay whole; anything else gets at most one decimal place, without a trailing ".0". */
export function formatPercent(value: number): string {
  if (Number.isInteger(value)) return `${value}`;
  const rounded = value.toFixed(1);
  return rounded.endsWith(".0") ? rounded.slice(0, -2) : rounded;
}

/** The Auto and API pools when Cursor splits the plan; otherwise null. */
function poolGauges(usage: CursorUsage): Gauge[] | null {
  const pools: Gauge[] = [];
  if (usage.auto) pools.push({ name: "Auto", remaining: usage.auto.percentageRemaining });
  if (usage.api) pools.push({ name: "API", remaining: usage.api.percentageRemaining });
  return pools.length > 0 ? pools : null;
}

/** The menu bar badge: each pool by name when there are pools, else the single total (or request) meter. */
export function formatCursorAccessory(usage: CursorUsage, mode: PercentageDisplayMode): CursorBadge {
  const shown = (remaining: number): string => formatPercent(toDisplayPercent(remaining, mode));
  const described = (gauge: Gauge): string =>
    `${gauge.name}: ${formatPercentDisplay(gauge.remaining, mode, formatPercent)}`;

  const pools = poolGauges(usage);
  if (pools) {
    return {
      remainingForIcon: Math.min(...pools.map((pool) => pool.remaining)),
      text: pools.map((pool) => `${pool.name} ${shown(pool.remaining)}%`).join("  "),
      tooltip: pools.map(described).join(" | "),
    };
  }

  const total: Gauge = {
    name: usage.legacyRequests ? "Requests" : "Total",
    remaining: usage.total.percentageRemaining,
  };
  return { remainingForIcon: total.remaining, text: `${shown(total.remaining)}%`, tooltip: described(total) };
}
