import { clean, rupees } from "./format";
import { CartItem, MenuItem, OrderedOption } from "./types";

// Dishes with choices ("Peri Peri or Salted", "100 g or 150 g", dips). Isthara stores the picked choices on the
// cart line as `orderedItemCustomizations`, and every distinct set of choices is its own cart line.

/** `extra` is what the choice adds to the dish's price, including tax. */
export type Choice = { id: string; name: string; extra: number; isDefault: boolean; raw: OrderedOption };

export type ChoiceGroup = {
  id: string;
  name: string;
  required: boolean;
  /** Most choices allowed in this group. */
  max: number;
  choices: Choice[];
};

export function choiceGroups(item: MenuItem): ChoiceGroup[] {
  const tax = 1 + (item.taxPercentPerItem ?? 0) / 100;
  return (item.menuCustomizationList ?? [])
    .map((g, i) => {
      const choices = (g.customizedItemsForMenuList ?? [])
        .filter((c) => c.active !== false && c.uniqueId)
        .map((c) => {
          const extra = c.markupPrice ?? c.price ?? 0;
          return {
            id: c.uniqueId,
            name: clean(c.subTitle) || "Option",
            extra: Math.round(extra * tax * 100) / 100,
            isDefault: Boolean(c.isDefault),
            raw: {
              active: true,
              category: "CUSTOMIZE" as const,
              categoryId: c.uniqueId,
              name: c.subTitle ?? "",
              price: c.price ?? 0,
              markupPrice: extra,
              packagingCharge: c.packingCharge ?? 0,
              type: null,
            },
          };
        });
      const max = g.maxOptionAllowed && g.maxOptionAllowed > 0 ? g.maxOptionAllowed : choices.length;
      return {
        id: g.customizationId ?? `group-${i}`,
        name: clean(g.customizationCategoryName) || "Options",
        required: Boolean(g.required),
        max: Math.max(1, Math.min(max, choices.length)),
        choices,
      };
    })
    .filter((g) => g.choices.length > 0);
}

export function hasChoices(item: MenuItem): boolean {
  return choiceGroups(item).length > 0;
}

/** What each choice group starts at: its default choice, or the first one for a required group. */
export function defaultPicks(groups: ChoiceGroup[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const g of groups) {
    const defaults = g.choices.filter((c) => c.isDefault).slice(0, g.max);
    out[g.id] = (defaults.length ? defaults : g.required ? [g.choices[0]] : []).map((c) => c.id);
  }
  return out;
}

/** Checks picked choice IDs against the dish's groups. Throws a message that names what's wrong. */
export function resolveChoices(item: MenuItem, ids: string[]): OrderedOption[] {
  const groups = choiceGroups(item);
  const wanted = new Set(ids);
  const known = new Set(groups.flatMap((g) => g.choices.map((c) => c.id)));
  const unknown = [...wanted].filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`${clean(item.name)} has no option ${unknown.join(", ")}.`);
  const picked: OrderedOption[] = [];
  for (const g of groups) {
    const inGroup = g.choices.filter((c) => wanted.has(c.id));
    if (g.required && inGroup.length === 0) throw new Error(`Pick ${g.name.toLowerCase()} for ${clean(item.name)}.`);
    if (inGroup.length > g.max)
      throw new Error(`${g.name} allows ${g.max} choice${g.max > 1 ? "s" : ""}, not ${inGroup.length}.`);
    picked.push(...inGroup.map((c) => c.raw));
  }
  return picked;
}

/** The same choices in any order give the same key, so "add again" lands on the same cart line. */
export function choicesKey(options: OrderedOption[] | null | undefined): string {
  return (options ?? [])
    .map((o) => o.categoryId)
    .sort()
    .join("|");
}

export function choicesLabel(options: OrderedOption[] | null | undefined): string {
  return (options ?? []).map((o) => clean(o.name)).join(", ");
}

/** A cart line's own ID. Lines of one dish with different choices share the itemId but not this. */
export function lineId(line: CartItem): string {
  return line.appItemId || line.itemId;
}

export function choiceTitle(c: Choice): string {
  return c.extra > 0 ? `${c.name} (+${rupees(c.extra)})` : c.name;
}
