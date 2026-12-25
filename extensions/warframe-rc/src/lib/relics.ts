import type { ItemDrop, RelicRefinement, RelicRewardRow, WarframeItem } from "../types";

export const RELIC_REFINEMENTS: RelicRefinement[] = ["Intact", "Exceptional", "Flawless", "Radiant"];

const REFINEMENT_PATTERN = /\s+(Intact|Exceptional|Flawless|Radiant)$/i;
const REFINEMENT_PRIORITY: Record<RelicRefinement, number> = {
  Intact: 0,
  Exceptional: 1,
  Flawless: 2,
  Radiant: 3,
};

export function isRelicItem(item: WarframeItem): boolean {
  return item.type === "Relic" || item.category === "Relics";
}

export function relicRefinement(name: string): RelicRefinement | undefined {
  const match = name.match(REFINEMENT_PATTERN);
  if (!match) {
    return undefined;
  }

  const value = match[1];
  return RELIC_REFINEMENTS.find((refinement) => refinement.toLowerCase() === value.toLowerCase());
}

export function baseRelicName(name: string): string {
  return name.replace(REFINEMENT_PATTERN, "").trim();
}

/** Matches "Lith A1 Relic" / "Lith A1 Relic (Radiant)" style drop locations. */
const RELIC_DROP_LOCATION_PATTERN = /^(.*? Relic)(?:\s+\((Intact|Exceptional|Flawless|Radiant)\))?$/i;

/**
 * Collapse Intact/Exceptional/Flawless/Radiant entries for the same relic into one location.
 * Prefers the Intact chance/rarity when present.
 */
export function collapseRelicDropLocations(drops: ItemDrop[]): ItemDrop[] {
  const relicEntries = new Map<string, { drop: ItemDrop; isIntact: boolean }>();
  const output: Array<{ kind: "relic"; key: string } | { kind: "other"; drop: ItemDrop }> = [];

  for (const drop of drops) {
    const location = drop.location?.trim() ?? "";
    const match = location.match(RELIC_DROP_LOCATION_PATTERN);
    if (!match) {
      output.push({ kind: "other", drop });
      continue;
    }

    const baseLocation = match[1].trim();
    const refinement = match[2];
    const key = baseLocation.toLowerCase();
    const isIntact = !refinement || refinement.toLowerCase() === "intact";
    const existing = relicEntries.get(key);

    if (!existing) {
      relicEntries.set(key, { drop: { ...drop, location: baseLocation }, isIntact });
      output.push({ kind: "relic", key });
      continue;
    }

    if (isIntact && !existing.isIntact) {
      relicEntries.set(key, { drop: { ...drop, location: baseLocation }, isIntact: true });
    }
  }

  return output.map((entry) => (entry.kind === "other" ? entry.drop : relicEntries.get(entry.key)!.drop));
}

function locationDrops(item: WarframeItem): ItemDrop[] {
  if (item.drops?.length) {
    return item.drops;
  }

  return item.locations ?? [];
}

function mergeRewardRows(variants: WarframeItem[]): RelicRewardRow[] {
  const rows = new Map<string, RelicRewardRow>();

  for (const variant of variants) {
    const refinement = relicRefinement(variant.name);
    if (!refinement) {
      continue;
    }

    for (const reward of variant.rewards ?? []) {
      const itemName = reward.item?.name?.trim();
      if (!itemName) {
        continue;
      }

      const key = reward.item?.uniqueName || itemName;
      const existing = rows.get(key);
      if (existing) {
        existing.chances[refinement] = reward.chance;
        if (!existing.rarity && reward.rarity) {
          existing.rarity = reward.rarity;
        }
        continue;
      }

      rows.set(key, {
        name: itemName,
        uniqueName: reward.item?.uniqueName,
        rarity: reward.rarity,
        chances: { [refinement]: reward.chance },
      });
    }
  }

  return [...rows.values()].sort((a, b) => {
    const aChance = a.chances.Intact ?? a.chances.Exceptional ?? a.chances.Flawless ?? a.chances.Radiant ?? 100;
    const bChance = b.chances.Intact ?? b.chances.Exceptional ?? b.chances.Flawless ?? b.chances.Radiant ?? 100;
    if (aChance !== bChance) {
      return aChance - bChance;
    }
    return a.name.localeCompare(b.name);
  });
}

function pickCanonicalVariant(variants: WarframeItem[]): WarframeItem {
  return [...variants].sort((a, b) => {
    const aRefinement = relicRefinement(a.name);
    const bRefinement = relicRefinement(b.name);
    const aPriority = aRefinement ? REFINEMENT_PRIORITY[aRefinement] : 99;
    const bPriority = bRefinement ? REFINEMENT_PRIORITY[bRefinement] : 99;
    return aPriority - bPriority;
  })[0];
}

function collapseRelicGroup(variants: WarframeItem[]): WarframeItem {
  if (variants.length === 1 && !relicRefinement(variants[0].name)) {
    return variants[0];
  }

  const canonical = pickCanonicalVariant(variants);
  const baseName = baseRelicName(canonical.name);
  const drops = locationDrops(canonical);
  const vaulted = variants.some((variant) => variant.vaulted === true)
    ? true
    : variants.every((variant) => variant.vaulted === false)
      ? false
      : canonical.vaulted;

  return {
    ...canonical,
    name: baseName,
    uniqueName: canonical.uniqueName || `relic:${baseName}`,
    drops: drops.length ? drops : undefined,
    locations: canonical.locations,
    vaulted,
    rewards: canonical.rewards,
    relicRewards: mergeRewardRows(variants),
  };
}

/** Collapse Intact/Exceptional/Flawless/Radiant variants of the same relic into one item. */
export function collapseRelicVariants(items: WarframeItem[]): WarframeItem[] {
  const groups = new Map<string, WarframeItem[]>();

  for (const item of items) {
    if (!isRelicItem(item)) {
      continue;
    }

    const key = baseRelicName(item.name).toLowerCase();
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  const collapsed = new Map<string, WarframeItem>();
  for (const [key, group] of groups) {
    collapsed.set(key, collapseRelicGroup(group));
  }

  const result: WarframeItem[] = [];
  const seenRelics = new Set<string>();

  for (const item of items) {
    if (!isRelicItem(item)) {
      result.push(item);
      continue;
    }

    const key = baseRelicName(item.name).toLowerCase();
    if (seenRelics.has(key)) {
      continue;
    }

    seenRelics.add(key);
    const merged = collapsed.get(key);
    if (merged) {
      result.push(merged);
    }
  }

  return result;
}

const REFINEMENT_SHORT: Record<RelicRefinement, string> = {
  Intact: "I",
  Exceptional: "E",
  Flawless: "F",
  Radiant: "R",
};

export function relicRewardsMarkdownTable(rows: RelicRewardRow[]): string {
  const refinements = RELIC_REFINEMENTS.filter((refinement) =>
    rows.some((row) => typeof row.chances[refinement] === "number"),
  );

  const shortHeaders = refinements.map((refinement) => REFINEMENT_SHORT[refinement]);
  const legend = refinements.map((refinement) => `**${REFINEMENT_SHORT[refinement]}** ${refinement}`).join(" · ");
  const header = ["Reward", "Rarity", ...shortHeaders];
  const divider = header.map(() => "---");
  const body = rows.map((row) => [
    escapeTableCell(row.name),
    escapeTableCell(row.rarity ?? "-"),
    ...refinements.map((refinement) =>
      typeof row.chances[refinement] === "number" ? formatPercent(row.chances[refinement]!) : "-",
    ),
  ]);

  return [
    `| ${header.join(" | ")} |`,
    `| ${divider.join(" | ")} |`,
    ...body.map((cells) => `| ${cells.join(" | ")} |`),
    "",
    // Legend after the table so Raycast doesn't clip the last row / bottom edge.
    `_${legend}_`,
  ].join("\n");
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|");
}

export function formatPercent(chance: number): string {
  const value = Number.isInteger(chance) ? String(chance) : chance.toFixed(2).replace(/\.?0+$/, "");
  return `${value}%`;
}
