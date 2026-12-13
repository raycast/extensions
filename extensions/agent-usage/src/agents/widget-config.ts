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
export const WIDGET_ACCOUNTS_KEY = "widget-accounts";

export interface WidgetSlot {
  agentId: AgentId;
  /** A WIDGET_METRICS key for the agent, or HEADLINE_METRIC. */
  metric: string;
  accountId?: string;
}

export interface WidgetAccountSelection {
  agentId: AgentId;
  accountId: string;
}

export interface WidgetAccountField {
  index: number;
  agentId: AgentId;
  metric: string;
  accountId?: string;
  options: { id: string; label: string }[];
}

export const AUTOMATIC_ACCOUNT = "first-available-account";

export function widgetAccountLabels(rows: readonly { accountLabel?: string; accountDisplayName?: string }[]): string[] {
  const labels = rows.map(({ accountLabel, accountDisplayName }) =>
    accountDisplayName && accountDisplayName !== accountLabel && accountLabel
      ? `${accountLabel} (${accountDisplayName})`
      : (accountLabel ?? accountDisplayName ?? ""),
  );
  return labels.map((label, index) =>
    label && labels.indexOf(label) !== labels.lastIndexOf(label) ? `${label} (${index + 1})` : label,
  );
}

export function duplicateWidgetPin(fields: WidgetAccountField[], values: Record<string, string>): string | undefined {
  const pinned = new Map<string, number>();
  for (const { index, agentId, metric } of fields) {
    const accountId = values[`account-${index}`];
    if (!accountId || accountId === AUTOMATIC_ACCOUNT) continue;
    const key = JSON.stringify([agentId, metric, accountId]);
    const previous = pinned.get(key);
    if (previous !== undefined) {
      return `Agent ${previous + 1} already shows this account and quota. Choose another account or Automatic for Agent ${index + 1}.`;
    }
    pinned.set(key, index);
  }
}

export function parseWidgetAccountSelections(raw: string | undefined): (WidgetAccountSelection | undefined)[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.slice(0, MAX_WIDGET_AGENTS).map((entry) => {
      if (isDefaultAgentId(entry?.agentId) && typeof entry.accountId === "string" && entry.accountId) {
        return { agentId: entry.agentId, accountId: entry.accountId };
      }
    });
  } catch {
    return [];
  }
}

type ParsedSlot = WidgetSlot | "auto" | null;

export function parseWidgetSlot(value: string | undefined, account?: WidgetAccountSelection): ParsedSlot {
  if (value === undefined || value === "auto") return "auto";
  const [agentId, metric] = value.split(":", 2);
  if (!isDefaultAgentId(agentId)) return null;
  const known = metric !== undefined && WIDGET_METRICS[agentId].some((m) => m.key === metric);
  const slot = { agentId, metric: known ? metric : HEADLINE_METRIC };
  return account?.agentId === agentId ? { ...slot, accountId: account.accountId } : slot;
}

/**
 * Explicit slots keep their place; "auto" slots take the next visible agent
 * (in the user's order) that no explicit slot uses; "none" and unknown values
 * are skipped. Repeated slots are kept so they can be assigned accounts once usage is loaded.
 * At most MAX_WIDGET_AGENTS slots are returned.
 */
export function resolveWidgetSlots(
  values: readonly (string | undefined)[],
  order: readonly AgentId[],
  isVisible: (id: AgentId) => boolean,
  accounts: readonly (WidgetAccountSelection | undefined)[] = [],
): WidgetSlot[] {
  const parsed = values.slice(0, MAX_WIDGET_AGENTS).map((value, index) => parseWidgetSlot(value, accounts[index]));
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
    if (resolved) result.push(resolved);
  }
  return result;
}

export function resolveWidgetFillMode(
  value: string | undefined,
  extensionMode: PercentageDisplayMode,
): PercentageDisplayMode {
  return value === "used" || value === "remaining" ? value : extensionMode;
}
