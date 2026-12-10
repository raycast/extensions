/**
 * Turns agent readings into `Widget.Gauges.Item` specs for the widget's
 * slots. Pure — no @raycast/api — so it runs under `node --test`.
 */
import type { PercentageDisplayMode } from "./percentage-display.ts";
import type { AgentId } from "./types.ts";
import type { WidgetSlot } from "./widget-config.ts";
import { WIDGET_GLYPHS } from "./widget-glyphs.ts";
import {
  WIDGET_OUTLINE_COLOR,
  buildWidgetIconSvg,
  formatWidgetPercent,
  getWidgetFillFraction,
  getWidgetUsageColor,
  toSvgDataUri,
} from "./widget-icon.ts";
import { HEADLINE_METRIC } from "./widget-metrics.ts";
import type { WidgetWindow } from "./widget-windows.ts";

export interface WidgetDisplayOptions {
  mode: PercentageDisplayMode;
  showName: boolean;
  showReset: boolean;
}

export interface WidgetAgentReading {
  id: AgentId;
  name: string;
  /** Headline REMAINING percent parsed from the provider accessory, or null (balance, error, mixed text). */
  remaining: number | null;
  /** Provider text shown when there is no percentage, e.g. "$4.20" or "Not Configured". */
  text: string;
  windows: WidgetWindow[];
  detail?: string;
}

export interface WidgetGaugeSpec {
  id: string;
  agentId: AgentId;
  title: string;
  subtitle?: string;
  value: string;
  fraction?: number;
  color: string;
  icon: string;
  tooltip: string;
}

interface Reading {
  key?: string;
  label?: string;
  remaining: number | null;
  resetsIn?: string;
}

/** The headline: the accessory percent, else the tightest window (e.g. Cursor's "Auto 40%  API 60%"). */
function headline(agent: WidgetAgentReading): Reading {
  const tightest = agent.windows.reduce<WidgetWindow | undefined>(
    (min, w) => (min === undefined || w.remaining < min.remaining ? w : min),
    undefined,
  );
  const remaining = agent.remaining ?? tightest?.remaining ?? null;
  // Borrow a reset time when the headline matches one of the windows.
  const match = remaining === null ? undefined : agent.windows.find((w) => Math.abs(w.remaining - remaining) < 0.5);
  return { remaining, resetsIn: match?.resetsIn };
}

function pickReading(agent: WidgetAgentReading, metric: string): Reading {
  if (metric !== HEADLINE_METRIC) {
    const window = agent.windows.find((w) => w.key === metric);
    if (window) return window;
  }
  return headline(agent);
}

function buildSpec(slot: WidgetSlot, agent: WidgetAgentReading, options: WidgetDisplayOptions): WidgetGaugeSpec {
  const { mode } = options;
  const reading = pickReading(agent, slot.metric);
  const remaining = reading.remaining;
  const fraction = remaining === null ? null : getWidgetFillFraction(remaining, mode);
  const color = remaining === null ? WIDGET_OUTLINE_COLOR : getWidgetUsageColor(remaining);
  const value = remaining === null ? agent.text || "—" : formatWidgetPercent(remaining, mode);
  const name = reading.label ? `${agent.name} ${reading.label}` : agent.name;

  const subtitleParts = [
    options.showName ? name : undefined,
    options.showReset && reading.resetsIn ? `↻ ${reading.resetsIn}` : undefined,
  ].filter(Boolean);

  const suffix = mode === "used" ? "used" : "left";
  const tooltipLines = [
    `${name}: ${value}${remaining === null ? "" : ` ${suffix}`}`,
    reading.resetsIn ? `Resets in ${reading.resetsIn}` : undefined,
    ...agent.windows
      .filter((w) => w.key !== reading.key)
      .map((w) => `${w.label}: ${formatWidgetPercent(w.remaining, mode)} ${suffix}`),
    agent.windows.length === 0 ? agent.detail : undefined,
  ].filter(Boolean);

  return {
    id: slot.metric === HEADLINE_METRIC ? slot.agentId : `${slot.agentId}-${slot.metric}`,
    agentId: slot.agentId,
    title: name,
    ...(subtitleParts.length ? { subtitle: subtitleParts.join(" · ") } : {}),
    value,
    ...(fraction === null ? {} : { fraction }),
    color,
    icon: toSvgDataUri(buildWidgetIconSvg(WIDGET_GLYPHS[slot.agentId], fraction, color)),
    tooltip: tooltipLines.join("\n"),
  };
}

export function buildWidgetGauges(
  slots: readonly WidgetSlot[],
  readings: ReadonlyMap<AgentId, WidgetAgentReading>,
  options: WidgetDisplayOptions,
): WidgetGaugeSpec[] {
  return slots.flatMap((slot) => {
    const agent = readings.get(slot.agentId);
    return agent ? [buildSpec(slot, agent, options)] : [];
  });
}
