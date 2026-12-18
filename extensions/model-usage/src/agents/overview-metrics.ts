/**
 * Which quota rows each agent shows in the All models overview, and in what order. Set from the
 * Choose Metrics view and kept in LocalStorage. Rows are keyed by their card label ("5h Limit",
 * "Weekly Quota"…) per provider, so one choice covers every account of that provider.
 * Pure — no @raycast/api — so it runs under `node --test`.
 */
import type { UsageCard, UsageCardRow } from "./usage-card.ts";

export const OVERVIEW_METRICS_KEY = "overview-metrics";

export interface AgentMetricPrefs {
  /** Base metrics excluded from the overview. New base metrics are visible by default. */
  hidden: string[];
  /** Analytics are opt-in so the overview stays compact. */
  enabled?: string[];
  /** Preferred order of labels; labels not listed keep their place after the listed ones. */
  order: string[];
}

export type OverviewMetricPrefs = Record<string, AgentMetricPrefs>;

const EMPTY: AgentMetricPrefs = { hidden: [], order: [] };

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function parseOverviewMetricPrefs(raw: unknown): OverviewMetricPrefs {
  if (!raw) return {};
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const prefs: OverviewMetricPrefs = {};
    for (const [agentId, value] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = (value ?? {}) as Record<string, unknown>;
      prefs[agentId] = {
        hidden: stringList(entry.hidden),
        ...(entry.enabled && Array.isArray(entry.enabled) ? { enabled: stringList(entry.enabled) } : {}),
        order: stringList(entry.order),
      };
    }
    return prefs;
  } catch {
    return {};
  }
}

export function getAgentMetricPrefs(prefs: OverviewMetricPrefs, agentId: string): AgentMetricPrefs {
  return prefs[agentId] ?? EMPTY;
}

/** Orders labels by the saved order; unlisted labels follow in their original order. */
export function orderLabels(labels: string[], order: string[]): string[] {
  const rank = (label: string) => {
    const index = order.indexOf(label);
    return index === -1 ? order.length + labels.indexOf(label) : index;
  };
  return [...new Set(labels)].sort((a, b) => rank(a) - rank(b));
}

/** The card with hidden rows removed and the rest in the saved order (as one section). */
export function applyAgentMetricPrefs(card: UsageCard, prefs: AgentMetricPrefs): UsageCard {
  if (!prefs.hidden.length && !prefs.order.length && !card.sections.some((section) => section.some((row) => row.group)))
    return card;
  const sections = card.sections
    .map((section) => section.filter((row) => !row.group || prefs.enabled?.includes(row.label)))
    .filter((section) => section.length);
  if (prefs.hidden.length === 0 && prefs.order.length === 0) return { ...card, sections };
  const rows = sections.flat();
  const byLabel = new Map<string, UsageCardRow>();
  for (const row of rows) if (!byLabel.has(row.label)) byLabel.set(row.label, row);
  const ordered = orderLabels(
    rows.map((row) => row.label),
    prefs.order,
  )
    .filter((label) => !prefs.hidden.includes(label))
    .map((label) => byLabel.get(label) as UsageCardRow);
  return { ...card, sections: ordered.length > 0 ? [ordered] : [] };
}

export function toggleMetric(
  prefs: OverviewMetricPrefs,
  agentId: string,
  label: string,
  optional = false,
): OverviewMetricPrefs {
  const current = getAgentMetricPrefs(prefs, agentId);
  if (optional) {
    const active = current.enabled ?? [];
    const enabled = active.includes(label) ? active.filter((item) => item !== label) : [...active, label];
    return { ...prefs, [agentId]: { ...current, enabled } };
  }
  const hidden = current.hidden.includes(label)
    ? current.hidden.filter((item) => item !== label)
    : [...current.hidden, label];
  return { ...prefs, [agentId]: { ...current, hidden } };
}

/** Moves a label one step within `labels` (the order currently shown) and saves that full order. */
export function moveMetric(
  prefs: OverviewMetricPrefs,
  agentId: string,
  labels: string[],
  label: string,
  direction: "up" | "down",
): OverviewMetricPrefs {
  const current = getAgentMetricPrefs(prefs, agentId);
  const order = orderLabels(labels, current.order);
  const index = order.indexOf(label);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || target < 0 || target >= order.length) return prefs;
  [order[index], order[target]] = [order[target], order[index]];
  return { ...prefs, [agentId]: { ...current, order } };
}

export function resetAgentMetrics(prefs: OverviewMetricPrefs, agentId: string): OverviewMetricPrefs {
  const next = { ...prefs };
  delete next[agentId];
  return next;
}
