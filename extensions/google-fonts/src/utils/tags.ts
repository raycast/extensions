import type { Family } from "../types/catalog";

/**
 * A family "has" a tag at this score or above (0–100). fonts.google.com does not publish its cutoff;
 * 70 keeps broad feelings usable ("Calm" matches 396 families at 70, 669 at 50) while barely
 * trimming classification tags, whose scores cluster near 100.
 */
export const TAG_THRESHOLD = 70;

/** Tag groups as the CSV names them (`/Expressive/Calm`), with the labels fonts.google.com shows. */
const GROUP_LABELS: Record<string, string> = {
  Expressive: "Feeling",
  Sans: "Sans Serif",
  Serif: "Serif",
  Slab: "Slab Serif",
  Script: "Script",
  Theme: "Appearance",
  Purpose: "Purpose",
  "Special use": "Special Use",
  Seasonal: "Seasonal",
};

/** Internal quality ratings, not styles. Monospace duplicates the category filter. */
const HIDDEN_GROUPS = new Set(["Quality", "Monospace"]);

export type TagOption = { path: string; label: string; count: number };
export type TagGroup = { label: string; tags: TagOption[] };

export const tagScore = (family: Family, path: string) => family.tags[path] ?? 0;
export const hasTag = (family: Family, path: string) => tagScore(family, path) >= TAG_THRESHOLD;

/** Derived from the catalog itself, so tags Google adds later appear without a new build. */
export function tagGroups(families: Family[]): TagGroup[] {
  const counts = new Map<string, number>();
  for (const f of families) {
    for (const [path, score] of Object.entries(f.tags)) {
      if (score >= TAG_THRESHOLD) counts.set(path, (counts.get(path) ?? 0) + 1);
    }
  }

  const groups = new Map<string, TagOption[]>();
  for (const [path, count] of counts) {
    const [, group, label] = path.split("/");
    if (!group || !label || HIDDEN_GROUPS.has(group)) continue;
    const list = groups.get(group) ?? [];
    list.push({ path, label, count });
    groups.set(group, list);
  }

  const order = Object.keys(GROUP_LABELS);
  const rank = (g: string) => (order.includes(g) ? order.indexOf(g) : order.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([group, tags]) => ({
      label: GROUP_LABELS[group] ?? group,
      tags: tags.sort((a, b) => a.label.localeCompare(b.label)),
    }));
}
