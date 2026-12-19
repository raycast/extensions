import { period, providerRows, Quota, remainingPercent, summaryWindows } from "./model";

import type { QuotaStyle } from "./quota-meter";

export type ProviderRow = ReturnType<typeof providerRows>[number];
export type UsagePool = { name: string; accounts: string[] };
export type RingSettings = {
  style: QuotaStyle | "none";
  textColors: [string, string];
  pools: UsagePool[];
  providers: string[];
  grouping: "separate" | "provider" | "all" | "pools";
  calculation: "weighted" | "sum";
  weights: Record<string, number>;
  accountRefs?: Record<string, string[]>;
  colors: [string, string];
};

export const defaults: RingSettings = {
  style: "rings",
  textColors: ["", ""],
  pools: [],
  providers: [],
  grouping: "separate",
  calculation: "weighted",
  weights: {},
  colors: ["", ""],
};

const names = new Map([
  ["codex", "Codex"],
  ["claudeAgent", "Claude"],
  ["gemini", "Gemini"],
  ["antigravity", "Antigravity"],
  ["anthropic", "Anthropic"],
  ["ollama", "Ollama"],
  ["openrouter", "OpenRouter"],
]);

function pick<T extends string>(value: unknown, options: readonly T[], fallback: T) {
  return options.includes(value as T) ? (value as T) : fallback;
}

function hexColor(value: unknown) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "";
}

// Widget settings choose how to display usage. Providers, pools and plan weights
// depend on the user's own accounts, so Configure Providers and Pools saves them separately.
export function preferenceSettings(prefs: Record<string, unknown>, saved: RingSettings): RingSettings {
  return {
    ...saved,
    style: pick(prefs.display, ["rings", "nested", "none"] as const, "rings"),
    grouping: pick(prefs.grouping, ["separate", "provider", "all", "pools"] as const, "separate"),
    calculation: pick(prefs.calculation, ["weighted", "sum"] as const, "weighted"),
    colors: [hexColor(prefs.firstRing), hexColor(prefs.secondRing)],
    textColors: [hexColor(prefs.firstPercent), hexColor(prefs.secondPercent)],
  };
}

export function providerKey(row: ProviderRow) {
  return row.driver === "openai" ? "codex" : row.driver || "source:" + row.name;
}

export function providerName(key: string) {
  return names.get(key) ?? key.replace(/^source:/, "");
}

export function selectedRows<T extends ProviderRow>(rows: T[], providers: string[]) {
  if (!providers.length) return rows;
  const keys = new Set(providers);
  return rows.filter((row) => keys.has(providerKey(row)));
}

function groupRows<T extends ProviderRow>(rows: T[], getKey: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = getKey(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

// Use a stable order for identically named accounts even when working rows move up.
export function accountLabels(rows: ProviderRow[]) {
  const labels = new Map<string, string>();
  for (const [name, group] of groupRows(rows, (r) => r.name)) {
    group.sort((a, b) => a.id.localeCompare(b.id));
    group.forEach((row, i) => labels.set(row.id, group.length === 1 ? name : name + " " + (i + 1)));
  }
  return labels;
}

// The percentage used to draw a ring always stays in [0, 100]. Only the
// displayed sum can exceed 100%, with its own denominator for each period.
export type RingWindow = Quota & { totalLeft?: number; breakdown?: string };

function combinedWindows(
  group: ProviderRow[],
  settings: RingSettings,
  labels: Map<string, string>,
  total: number,
): RingWindow[] {
  const periods = new Map<string, { row: ProviderRow; window: Quota }[]>();
  for (const row of group) {
    for (const window of summaryWindows(row.windows)) {
      const key = JSON.stringify([window.kind, period(window)]);
      const bucket = periods.get(key) ?? [];
      bucket.push({ row, window });
      periods.set(key, bucket);
    }
  }
  const sum = settings.calculation === "sum";
  const result: RingWindow[] = [];
  for (const readings of periods.values()) {
    const first = readings[0].window;
    let capacity = 0;
    let left = 0;
    const details = readings.map(({ row, window }) => {
      const weight = sum ? 1 : (settings.weights[row.id] ?? row.multiplier);
      const remaining = remainingPercent(window);
      capacity += weight;
      left += weight * remaining;
      const reset = window.resetsAt ? " · Resets " + new Date(window.resetsAt).toLocaleString() : "";
      return labels.get(row.id) + " · " + Math.round(remaining) + "%" + (sum ? "" : " × " + weight) + reset;
    });
    const description = sum ? "out of " + capacity * 100 + "%" : "weighted by subscription";
    result.push({
      kind: first.kind,
      label: period(first),
      windowDurationMins: first.windowDurationMins,
      usedPercent: 100 - left / capacity,
      totalLeft: sum ? left : undefined,
      breakdown: [description + " · " + readings.length + "/" + total + " accounts reporting", ...details].join("\n"),
    });
  }
  // Don't let the currently active account determine which period is on the outside.
  const order = ["session", "weekly", "monthly", "other"];
  return result
    .sort(
      (a, b) =>
        order.indexOf(a.kind) - order.indexOf(b.kind) || a.label.localeCompare(b.label, "en", { numeric: true }),
    )
    .slice(0, 2);
}

function savedAccounts(settings: RingSettings) {
  return new Set([...Object.keys(settings.weights), ...settings.pools.flatMap((pool) => pool.accounts)]);
}

// Preserve the saved ID in the editor and pools, but open the live ID in
// the overview. Never reassign an exact match or guess between split groups.
export function bindAccounts<T extends ProviderRow>(rows: T[], settings: RingSettings) {
  const saved = savedAccounts(settings);
  const matches = new Map<T, string[]>();
  for (const id of saved) {
    if (rows.some((row) => row.id === id)) continue;
    const refs = settings.accountRefs?.[id] ?? [];
    const candidates = rows.filter(
      (row) => row.legacyId === id || row.references.includes(id) || refs.includes(row.id),
    );
    if (candidates.length !== 1) continue;
    const [row] = candidates;
    matches.set(row, [...(matches.get(row) ?? []), id]);
  }
  return rows.map((row) => {
    const ids = matches.get(row);
    const id = !saved.has(row.id) && ids?.length === 1 ? ids[0] : row.id;
    return { ...row, id, actionId: row.id };
  });
}

export function rememberAccounts(rows: ProviderRow[], settings: RingSettings): RingSettings {
  const accountRefs: Record<string, string[]> = {};
  for (const id of savedAccounts(settings)) {
    const row = rows.find((row) => row.id === id);
    const refs = new Set([...(settings.accountRefs?.[id] ?? []), ...(row?.references ?? [])]);
    refs.delete(id);
    if (refs.size) accountRefs[id] = [...refs];
  }
  return { ...settings, accountRefs };
}

export function ringRows(rows: ProviderRow[], settings: RingSettings) {
  const selected = selectedRows(bindAccounts(rows, settings), settings.providers);
  const labels = accountLabels(selected);
  if (settings.grouping === "separate") {
    return selected.map((row) => ({ ...row, name: labels.get(row.id)! }));
  }
  function combine(group: typeof selected, key: string, title: string, driver: string, total = group.length) {
    const first = group[0];
    return {
      ...first,
      id: "combined/" + settings.grouping + "/" + key,
      driver,
      name: title,
      active: group.some((r) => r.active),
      machine: [...new Set(group.map((r) => r.machine))].join(", "),
      windows: total === 1 ? first.windows : combinedWindows(group, settings, labels, total),
      hint: group.every((r) => r.hint === first.hint) ? first.hint : "No readings",
    };
  }

  if (settings.grouping === "pools") {
    // Resolve saved memberships after deduplication and filtering, before limiting
    // visible rows. Keep each account in at most one pool, including after reconnect.
    const remaining = new Map(selected.map((row) => [row.id, row]));
    const pools = settings.pools.flatMap((pool, index) => {
      const group: typeof selected = [];
      for (const id of pool.accounts) {
        const row = remaining.get(id);
        if (row) group.push(row);
        remaining.delete(id);
      }
      if (!group.length) return [];
      const sameProvider = group.every((row) => providerKey(row) === providerKey(group[0]));
      return [
        combine(group, String(index), pool.name, sameProvider ? group[0].driver : "", new Set(pool.accounts).size),
      ];
    });
    return [...pools, ...Array.from(remaining.values(), (row) => ({ ...row, name: labels.get(row.id)! }))];
  }

  const all = settings.grouping === "all";
  const groups = groupRows(selected, (row) => (all ? "all" : providerKey(row)));
  return Array.from(groups, ([key, group]) => {
    const first = group[0];
    if (group.length === 1) return first;
    return combine(
      group,
      key,
      (all ? "All selected" : providerName(key)) + " ×" + group.length,
      all ? "" : first.driver,
    );
  });
}
