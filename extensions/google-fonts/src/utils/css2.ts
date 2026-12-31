import type { Axis, Category, Family, StyleKey } from "../types/catalog";
import { isItalic, weightOf } from "./styles";
import { encodeFamily } from "./urls";

/**
 * What the user wants embedded:
 * - `variable`: every axis at its full range, plus italic when the family has it.
 * - `styles`: specific static styles, e.g. `["400", "700i"]`.
 */
export type Selection = { kind: "variable" } | { kind: "styles"; styles: StyleKey[] };

const CSS2 = "https://fonts.googleapis.com/css2";

/** Google's rule: axis tags alphabetical, all lowercase tags before any uppercase (custom) ones. */
function compareAxisTags(a: string, b: string): number {
  const aUpper = a[0] === a[0].toUpperCase();
  const bUpper = b[0] === b[0].toUpperCase();
  if (aUpper !== bUpper) return aUpper ? 1 : -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

const formatRange = (axis: Axis) => (axis.min === axis.max ? String(axis.min) : `${axis.min}..${axis.max}`);

export function css2FamilyParam(family: Family, selection: Selection): string {
  const name = encodeFamily(family.family);
  const hasUpright = family.styles.some((s) => !isItalic(s));
  const hasItalic = family.styles.some(isItalic);

  if (selection.kind === "variable" && family.axes.length > 0) {
    const axes = [...family.axes].sort((a, b) => compareAxisTags(a.tag, b.tag));
    const ranges = axes.map(formatRange).join(",");
    const tags = axes.map((a) => a.tag);
    if (!hasItalic) return `${name}:${tags.join(",")}@${ranges}`;
    const tuples = [hasUpright ? `0,${ranges}` : null, `1,${ranges}`].filter(Boolean);
    return `${name}:ital,${tags.join(",")}@${tuples.join(";")}`;
  }

  const styles = selection.kind === "styles" ? selection.styles : family.styles;
  const unique = [...new Set(styles)];
  if (unique.length === 1 && unique[0] === "400") return name;

  if (!unique.some(isItalic)) {
    const weights = [...new Set(unique.map(weightOf))].sort((a, b) => a - b);
    return `${name}:wght@${weights.join(";")}`;
  }

  const tuples = unique
    .map((s) => [isItalic(s) ? 1 : 0, weightOf(s)] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([ital, wght]) => `${ital},${wght}`);
  return `${name}:ital,wght@${tuples.join(";")}`;
}

export function css2Url(entries: { family: Family; selection: Selection }[]): string {
  const params = entries.map((e) => `family=${css2FamilyParam(e.family, e.selection)}`).join("&");
  return `${CSS2}?${params}&display=swap`;
}

export function linkTag(url: string): string {
  return [
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    `<link href="${url}" rel="stylesheet">`,
  ].join("\n");
}

export function importRule(url: string): string {
  return `@import url('${url}');`;
}

const GENERIC: Record<Category, string> = {
  "Sans Serif": "sans-serif",
  Serif: "serif",
  Display: "sans-serif",
  Handwriting: "cursive",
  Monospace: "monospace",
};

export function fontFamilyDeclaration(family: Family): string {
  return `font-family: "${family.family}", ${GENERIC[family.category]};`;
}

export function defaultSelection(family: Family): Selection {
  return family.axes.length > 0 ? { kind: "variable" } : { kind: "styles", styles: family.styles };
}

/** The style a grid tile is drawn in: 400 upright when the family has it, else its first style. */
export const tileStyle = (family: Family): StyleKey => (family.styles.includes("400") ? "400" : family.styles[0]);
