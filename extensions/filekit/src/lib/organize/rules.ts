import { randomUUID } from "node:crypto";
import { validateFilter } from "../filter/filter";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import type { OrganizeRule } from "./types";

export function newRuleId(): string {
  return `rule-${randomUUID()}`;
}

/** Ready-made rules. They are always available and can be copied into your own. */
export const PRESET_RULES: readonly OrganizeRule[] = [
  { id: "preset-by-type", name: "By Type", filter: {}, destination: "{kind}", dateSource: "modified", builtIn: true },
  {
    id: "preset-by-month",
    name: "By Month",
    filter: {},
    destination: "{yyyy}/{yyyy-mm}",
    dateSource: "created",
    builtIn: true,
  },
  {
    id: "preset-by-extension",
    name: "By Extension",
    filter: {},
    destination: "{EXT}",
    dateSource: "modified",
    builtIn: true,
  },
  {
    id: "preset-screenshots",
    name: "Screenshots by Month",
    filter: { kinds: ["Images"], namePattern: "^(Screenshot|Screen Shot|CleanShot)" },
    destination: "Screenshots/{yyyy-mm}",
    dateSource: "created",
    builtIn: true,
  },
  {
    id: "preset-installers",
    name: "Installers",
    filter: { kinds: ["Installers"] },
    destination: "Installers",
    dateSource: "modified",
    builtIn: true,
  },
  {
    id: "preset-archives",
    name: "Archives",
    filter: { kinds: ["Archives"] },
    destination: "Archives",
    dateSource: "modified",
    builtIn: true,
  },
  {
    id: "preset-old",
    name: "Old Files (180+ days)",
    filter: { olderThanDays: 180 },
    destination: "Archive/{yyyy}",
    dateSource: "modified",
    builtIn: true,
  },
];

export function validateRule(value: unknown): OrganizeRule | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !/^rule-[a-f0-9-]{36}$/.test(value.id)) return undefined;
  if (typeof value.name !== "string" || !value.name.trim() || value.name.length > 60) return undefined;
  if (typeof value.destination !== "string" || value.destination.length > 200) return undefined;
  const filter = validateFilter(value.filter ?? {});
  if (!filter.ok) return undefined;
  return {
    id: value.id,
    name: value.name.trim(),
    filter: filter.filter,
    destination: value.destination.trim(),
    dateSource: value.dateSource === "created" ? "created" : "modified",
  };
}

export const rulesSpec: VersionedSpec<OrganizeRule[]> = {
  key: "organize-rules",
  version: 1,
  fallback: () => [],
  validate: (data) =>
    Array.isArray(data)
      ? data
          .map(validateRule)
          .filter((r): r is OrganizeRule => r !== undefined)
          .slice(0, 100)
      : undefined,
};

export function createRuleStore(storage: KeyValueStore) {
  return createVersionedStore(storage, rulesSpec);
}

/** Remembers the last rule used per folder, for Quick Organize. */
export const lastRuleSpec: VersionedSpec<Record<string, string>> = {
  key: "organize-last-rule",
  version: 1,
  fallback: () => ({}),
  validate: (data) => {
    if (!isRecord(data)) return undefined;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(data).slice(0, 200)) if (k.startsWith("/") && typeof v === "string") out[k] = v;
    return out;
  },
};

export function createLastRuleStore(storage: KeyValueStore) {
  return createVersionedStore(storage, lastRuleSpec);
}
