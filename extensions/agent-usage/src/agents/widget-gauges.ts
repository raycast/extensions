/**
 * Turns agent readings into `Widget.Gauges.Item` specs for the widget's
 * slots. Pure — no @raycast/api — so it runs under `node --test`.
 */
import type { Color } from "@raycast/api";

import { formatDuration } from "./format.ts";
import type { PercentageDisplayMode } from "./percentage-display.ts";
import type { AgentId } from "./types.ts";
import type { WidgetSlot } from "./widget-config.ts";
import { WIDGET_ICONS, formatWidgetPercent, getWidgetFillFraction, getWidgetUsageColor } from "./widget-icon.ts";
import { HEADLINE_METRIC, WIDGET_METRICS } from "./widget-metrics.ts";
import type { WidgetWindow } from "./widget-windows.ts";

/** Raycast colors for the gauges, passed in so this module stays importable outside Raycast. */
export interface WidgetColorTokens {
  SecondaryText: Color.ColorLike;
  Green: Color.ColorLike;
  Yellow: Color.ColorLike;
  Red: Color.ColorLike;
}

export interface WidgetDisplayOptions {
  mode: PercentageDisplayMode;
  showName: boolean;
  showReset: boolean;
  /** Draw time (ms since epoch); reset countdowns are computed against it. */
  now: number;
  colors: WidgetColorTokens;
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
  accountLabel?: string;
  /** Agent Usage row to select when opening details (`${agentId}-${accountId}` for multi-account providers). */
  rowId?: string | null;
  /** The provider is turned off in Agent Usage, so it has no row to open. */
  hiddenInList?: boolean;
}

export interface WidgetGaugeSpec {
  id: string;
  agentId: AgentId;
  /** Agent Usage row id to select when the gauge is opened; undefined when the provider is hidden there. */
  detailsId?: string;
  title: string;
  subtitle?: string;
  value: string;
  fraction?: number;
  /** Ring and reading color; also the icon's tint. */
  color: Color.ColorLike;
  /** Provider logo asset, tinted with `color`. */
  icon: { source: string; tintColor: Color.ColorLike };
  tooltip: string;
}

interface Reading {
  key?: string;
  label?: string;
  remaining: number | null;
  resetsAt?: number;
  /** The selected quota isn't reported for this agent/account (e.g. Droid Premium on a plan without it). */
  unavailable?: boolean;
}

/**
 * The tightest limit: the lowest reported window, falling back to the accessory
 * percentage only for providers that report no windows.
 */
function headline(agent: WidgetAgentReading): Reading {
  const tightest = agent.windows.reduce<WidgetWindow | undefined>(
    (min, w) => (min === undefined || w.remaining < min.remaining ? w : min),
    undefined,
  );
  return { remaining: tightest?.remaining ?? agent.remaining ?? null, resetsAt: tightest?.resetsAt };
}

/** A chosen quota keeps its identity: when it isn't reported, it shows as unavailable instead of another quota. */
function pickReading(agent: WidgetAgentReading, metric: string): Reading {
  if (metric === HEADLINE_METRIC) return headline(agent);
  const window = agent.windows.find((w) => w.key === metric);
  if (window) return window;
  const definition = WIDGET_METRICS[agent.id].find((m) => m.key === metric);
  // Without any usage (error, not configured) there's nothing to compare against; show the provider's state.
  const hasUsage = agent.windows.length > 0 || agent.remaining !== null;
  return { key: metric, label: definition?.label ?? metric, remaining: null, unavailable: hasUsage };
}

/** "2h 10m" until `resetsAt`, measured at draw time so cached readings don't freeze the countdown. */
export function formatWidgetCountdown(resetsAt: number | undefined, now: number): string | undefined {
  if (resetsAt === undefined || !Number.isFinite(resetsAt)) return undefined;
  const seconds = Math.floor((resetsAt - now) / 1000);
  return seconds <= 0 ? "now" : formatDuration(seconds);
}

function buildSpec(slot: WidgetSlot, agent: WidgetAgentReading, options: WidgetDisplayOptions): WidgetGaugeSpec {
  const { mode } = options;
  const reading = pickReading(agent, slot.metric);
  const resetsIn = formatWidgetCountdown(reading.resetsAt, options.now);
  const remaining = reading.remaining;
  const fraction = remaining === null ? null : getWidgetFillFraction(remaining, mode);
  const color = getWidgetUsageColor(remaining, options.colors);
  const value = reading.unavailable
    ? "N/A"
    : remaining === null
      ? agent.text || "—"
      : formatWidgetPercent(remaining, mode);
  const metricName = reading.label ? `${agent.name} ${reading.label}` : agent.name;
  const name = agent.accountLabel ? `${metricName} · ${agent.accountLabel}` : metricName;
  const accountRow = agent.rowId ?? (slot.accountId && `${slot.agentId}-${slot.accountId}`);
  const metricId = slot.metric === HEADLINE_METRIC ? slot.agentId : `${slot.agentId}-${slot.metric}`;

  const subtitleParts = [
    options.showName ? name : undefined,
    options.showReset && resetsIn ? `↻ ${resetsIn}` : undefined,
  ].filter(Boolean);

  const tooltipLines = [
    reading.unavailable ? `${name}: not reported for this account` : `${name}: ${value}`,
    resetsIn ? (resetsIn === "now" ? "Resets now" : `Resets in ${resetsIn}`) : undefined,
    // `formatWidgetPercent` already names the mode, so don't repeat it here.
    ...agent.windows
      .filter((w) => w.key !== reading.key)
      .map((w) => `${w.label}: ${formatWidgetPercent(w.remaining, mode)}`),
    agent.windows.length === 0 ? agent.detail : undefined,
    agent.hiddenInList ? `Hidden in Agent Usage — turn on "Show ${agent.name}" to open its details` : undefined,
  ].filter(Boolean);

  return {
    id: accountRow && accountRow !== slot.agentId ? JSON.stringify([accountRow, slot.metric]) : metricId,
    agentId: slot.agentId,
    // A hidden provider has no row in Agent Usage; selecting it would land on an unrelated one.
    ...(agent.hiddenInList || agent.rowId === null ? {} : { detailsId: agent.rowId ?? slot.agentId }),
    title: name,
    ...(subtitleParts.length ? { subtitle: subtitleParts.join(" · ") } : {}),
    value,
    ...(fraction === null ? {} : { fraction }),
    color,
    icon: { source: WIDGET_ICONS[slot.agentId], tintColor: color },
    tooltip: tooltipLines.join("\n"),
  };
}

export function buildWidgetGauges(
  slots: readonly WidgetSlot[],
  readings: ReadonlyMap<string, WidgetAgentReading>,
  options: WidgetDisplayOptions,
): WidgetGaugeSpec[] {
  const pinned = slots.map((slot) => {
    const first = readings.get(slot.agentId);
    if (!first || !slot.accountId) return undefined;
    const agent = readings.get(`${slot.agentId}-${slot.accountId}`) ?? {
      id: first.id,
      name: first.name,
      hiddenInList: first.hiddenInList,
      rowId: null,
      remaining: null,
      text: "Account not found",
      windows: [],
      detail: "Pick an account using Choose Widget Accounts.",
    };
    return buildSpec(slot, agent, options);
  });
  // Reserve explicit account/quota pairs even when their slots come later.
  const reserved = new Set(pinned.flatMap((gauge) => (gauge ? [gauge.id] : [])));
  const shown = new Set<string>();
  return slots.flatMap((slot, index) => {
    const selected = pinned[index];
    if (selected) {
      if (shown.has(selected.id)) return [];
      shown.add(selected.id);
      return [selected];
    }

    const first = readings.get(slot.agentId);
    if (!first) return [];
    for (const agent of [first, ...readings.values()]) {
      if (agent.id !== slot.agentId) continue;
      const gauge = buildSpec(slot, agent, options);
      if (reserved.has(gauge.id) || shown.has(gauge.id)) continue;
      shown.add(gauge.id);
      return [gauge];
    }
    return [];
  });
}
