/**
 * Resolves the widget's "Agent 1/2/3" and "Fill By" preferences. Pure — no
 * @raycast/api — so it runs under `node --test`.
 *
 * Slot values: "auto" (next visible agent, headline metric), "none" (hidden),
 * "<agentId>" (headline metric) or "<agentId>:<metricKey>" (see WIDGET_METRICS).
 */
import { isDefaultAgentId } from "./order.ts";
import type { PercentageDisplayMode } from "./percentage-display.ts";
import type { AgentId } from "./types.ts";
import { HEADLINE_METRIC, WIDGET_METRICS } from "./widget-metrics.ts";

export const MAX_WIDGET_AGENTS = 3;

export interface WidgetSlot {
  agentId: AgentId;
  /** A WIDGET_METRICS key for the agent, or HEADLINE_METRIC. */
  metric: string;
}

type ParsedSlot = WidgetSlot | "auto" | null;

export function parseWidgetSlot(value: string | undefined): ParsedSlot {
  if (value === undefined || value === "auto") return "auto";
  const [agentId, metric] = value.split(":", 2);
  if (!isDefaultAgentId(agentId)) return null;
  const known = metric !== undefined && WIDGET_METRICS[agentId].some((m) => m.key === metric);
  return { agentId, metric: known ? metric : HEADLINE_METRIC };
}

/**
 * Explicit slots keep their place; "auto" slots take the next visible agent
 * (in the user's order) that no explicit slot uses; "none" and unknown values
 * are skipped. The same agent may appear with different metrics, but exact
 * duplicates are dropped. At most MAX_WIDGET_AGENTS slots are returned.
 */
export function resolveWidgetSlots(
  values: readonly (string | undefined)[],
  order: readonly AgentId[],
  isVisible: (id: AgentId) => boolean,
): WidgetSlot[] {
  const parsed = values.slice(0, MAX_WIDGET_AGENTS).map(parseWidgetSlot);
  const explicitAgents = new Set(parsed.flatMap((slot) => (slot && slot !== "auto" ? [slot.agentId] : [])));
  const autoPool = order.filter((id) => isVisible(id) && !explicitAgents.has(id));

  const result: WidgetSlot[] = [];
  for (const slot of parsed) {
    const resolved: WidgetSlot | undefined =
      slot === "auto"
        ? autoPool.length
          ? { agentId: autoPool.shift()!, metric: HEADLINE_METRIC }
          : undefined
        : (slot ?? undefined);
    if (resolved && !result.some((r) => r.agentId === resolved.agentId && r.metric === resolved.metric)) {
      result.push(resolved);
    }
  }
  return result;
}

export function resolveWidgetFillMode(
  value: string | undefined,
  extensionMode: PercentageDisplayMode,
): PercentageDisplayMode {
  return value === "used" || value === "remaining" ? value : extensionMode;
}
